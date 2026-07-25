"""TrustCert API.

Routes are declared under `/api` because on Vercel the SPA and this function share one domain and
`vercel.json` rewrites `/api/*` here. The same prefix is used locally via the Vite dev proxy, so
paths are identical in both environments.

The load-bearing rule in this file is in `issue_certificate`: a certificate is stored only after
its signature verifies against the institution's registered public key. The server cannot produce
that signature — it holds no private keys — so this check is what makes browser-side signing real
rather than decorative.
"""

from __future__ import annotations

import logging
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import PyJWTError
from pydantic import BaseModel, Field, field_validator

from . import auth as authn
from . import config
from . import crypto_engine as crypto
from . import domain_dns, seed
from .pdf_generator import generate_certificate_pdf, list_templates
from .qr_generator import generate_qr_base64, generate_qr_image, verify_url
from .storage import db, repo, schema

logger = logging.getLogger("trustcert")

# How far a client-claimed issue timestamp may drift from server time. The timestamp is inside the
# signed payload, so without a bound an institution could backdate or postdate a credential.
ISSUED_AT_TOLERANCE = timedelta(minutes=10)

MAX_TEXT = 200


@asynccontextmanager
async def lifespan(_: FastAPI):
    with db.connect() as conn:
        schema.init(conn)
        if config.SEED_DEMO_DATA:
            seed.seed(conn)
    yield


app = FastAPI(title="TrustCert API", version="3.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)

api = APIRouter(prefix="/api")

# auto_error=False so a missing header and a bad token both surface as 401. FastAPI's default
# raises 403 for a missing header, which reads as "authenticated but forbidden" and misleads
# clients into not retrying with credentials.
bearer = HTTPBearer(auto_error=False)


# --- auth dependency --------------------------------------------------------------------------


def current_institution_id(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
) -> str:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired session",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None or not credentials.credentials:
        raise unauthorized
    try:
        return authn.decode_token(credentials.credentials)
    except PyJWTError:
        raise unauthorized


def require_active_institution(inst_id: str, conn) -> dict:
    inst = repo.get_institution(conn, inst_id)
    if not inst or not inst["active"]:
        raise HTTPException(status_code=404, detail="Institution not found")
    return inst


# --- models -----------------------------------------------------------------------------------


def _clean(v: str) -> str:
    return " ".join((v or "").split())


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=MAX_TEXT)
    domain: str = Field(min_length=3, max_length=253)
    portal_password: str = Field(min_length=12, max_length=512)
    public_key_spki: str = Field(min_length=32, max_length=2000)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = _clean(v)
        if not cleaned:
            raise ValueError("name cannot be blank")
        return cleaned


class LoginRequest(BaseModel):
    institution_id: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=512)


class PrepareRequest(BaseModel):
    recipient_name: str = Field(min_length=1, max_length=MAX_TEXT)
    recipient_id: str = Field(min_length=1, max_length=64)
    course: str = Field(min_length=1, max_length=MAX_TEXT)
    grade: str = Field(min_length=1, max_length=64)
    valid_until: str = Field(default="", max_length=64)

    @field_validator("recipient_name", "course", "grade", "recipient_id")
    @classmethod
    def clean_field(cls, v: str) -> str:
        cleaned = _clean(v)
        if not cleaned:
            raise ValueError("field cannot be blank")
        return cleaned


class IssueRequest(PrepareRequest):
    cert_id: str = Field(min_length=8, max_length=64)
    issued_at: str = Field(min_length=10, max_length=64)
    signature: str = Field(min_length=32, max_length=256)


class RevokeRequest(BaseModel):
    cert_id: str = Field(min_length=8, max_length=64)
    reason: str = Field(min_length=3, max_length=MAX_TEXT)
    revoked_at: str = Field(min_length=10, max_length=64)
    nonce: str = Field(min_length=8, max_length=64)
    signature: str = Field(min_length=32, max_length=256)


# --- health -----------------------------------------------------------------------------------


@api.get("/health")
def health():
    return {"status": "ok", "version": app.version, **config.summary()}


# --- registration and domain ownership ----------------------------------------------------------


@api.post("/institutions/register", status_code=201)
def register_institution(req: RegisterRequest):
    domain = domain_dns.normalize_domain(req.domain)
    if not domain:
        raise HTTPException(status_code=400, detail="That does not look like a valid domain")

    # Reject the key before creating anything, so a malformed key can't leave a half-registered row.
    try:
        public_pem = crypto.spki_b64_to_pem(req.public_key_spki)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid public key: {e}") from e

    with db.connect() as conn:
        if repo.get_institution_by_domain(conn, domain):
            raise HTTPException(status_code=409, detail="That domain is already registered")

        slug = "".join(ch for ch in req.name.upper() if ch.isalnum())[:4] or "ORG"
        inst_id = f"INST-{slug}{secrets.token_hex(3).upper()}"
        token = secrets.token_urlsafe(24)

        inst = repo.create_institution(
            conn,
            inst_id=inst_id,
            name=req.name,
            domain=domain,
            public_pem=public_pem,
            password_hash=authn.hash_password(req.portal_password),
            verification_token=token,
            # Previously this was unconditionally True, which let anyone register a domain they did
            # not control and issue credentials in its name.
            domain_verified=config.SKIP_DOMAIN_VERIFICATION,
        )

    return {
        "institution_id": inst_id,
        "name": inst["name"],
        "domain": domain,
        "domain_verified": bool(inst["domain_verified"]),
        "verification": {
            "record_type": "TXT",
            "host": f"_trustcert.{domain}",
            "value": f"{domain_dns.TXT_PREFIX}{token}",
            "note": "Add this DNS record, then call the verify-domain endpoint. "
            "Certificates cannot be issued until the domain is verified.",
        },
    }


@api.post("/institutions/{inst_id}/verify-domain")
def verify_domain(inst_id: str, token_inst: str = Depends(current_institution_id)):
    if inst_id != token_inst:
        raise HTTPException(status_code=403, detail="Session does not match this institution")

    with db.connect() as conn:
        inst = require_active_institution(inst_id, conn)
        if inst["domain_verified"]:
            return {"domain_verified": True, "message": "Domain already verified"}

        if not domain_dns.domain_has_verification_txt(inst["domain"], inst["verification_token"]):
            raise HTTPException(
                status_code=400,
                detail=f"No matching TXT record found on _trustcert.{inst['domain']} or "
                f"{inst['domain']}. DNS changes can take a few minutes to propagate.",
            )

        repo.mark_domain_verified(conn, inst_id)

    return {"domain_verified": True, "message": "Domain ownership confirmed"}


# --- session ------------------------------------------------------------------------------------


@api.post("/auth/login")
def login(req: LoginRequest, request: Request):
    # Raising inside the connection block would roll the transaction back — including the very
    # row that records this failed attempt. The rate limiter would then never count anything.
    # Each outcome therefore commits in its own block before any exception is raised.
    with db.connect() as conn:
        inst = repo.get_institution(conn, req.institution_id)
        throttled = (
            repo.count_recent_login_failures(conn, req.institution_id, config.LOGIN_WINDOW_SECONDS)
            >= config.LOGIN_MAX_ATTEMPTS
        )

        # Runs a bcrypt comparison even when the institution does not exist, so response time does
        # not reveal which institution IDs are registered.
        stored_hash = inst["password_hash"] if inst else ""
        credentials_ok = authn.verify_password(req.password, stored_hash) and bool(
            inst and inst["active"]
        )

        if not throttled and credentials_ok:
            repo.clear_login_failures(conn, req.institution_id)
            payload = _portal_state(conn, inst)

    if throttled:
        raise HTTPException(
            status_code=429,
            detail="Too many failed sign-in attempts. Try again in a few minutes.",
            headers={"Retry-After": str(config.LOGIN_WINDOW_SECONDS)},
        )

    if not credentials_ok:
        with db.connect() as conn:
            repo.record_login_failure(conn, req.institution_id)
        logger.info(
            "failed login for %s from %s",
            req.institution_id,
            request.client.host if request.client else "unknown",
        )
        raise HTTPException(status_code=401, detail="Invalid institution ID or password")

    token, expires_in = authn.create_access_token(req.institution_id)
    return {"access_token": token, "token_type": "bearer", "expires_in": expires_in, **payload}


def _portal_state(conn, inst: dict) -> dict:
    return {
        "institution": {
            "id": inst["id"],
            "name": inst["name"],
            "domain": inst["domain"],
            "domain_verified": bool(inst["domain_verified"]),
            "key_backed_up": bool(inst["key_backed_up"]),
            "public_key": inst["public_key"],
        }
    }


@api.get("/auth/session")
def session(inst_id: str = Depends(current_institution_id)):
    with db.connect() as conn:
        inst = require_active_institution(inst_id, conn)
        return _portal_state(conn, inst)


@api.post("/portal/key-backup-confirmed")
def confirm_key_backup(inst_id: str = Depends(current_institution_id)):
    with db.connect() as conn:
        require_active_institution(inst_id, conn)
        repo.mark_key_backed_up(conn, inst_id)
    return {"key_backed_up": True}


# --- issuing ------------------------------------------------------------------------------------


def _assert_can_issue(inst: dict) -> None:
    if not inst["domain_verified"]:
        raise HTTPException(
            status_code=403,
            detail="Domain ownership is not verified. Add the DNS TXT record and verify first.",
        )
    if not inst["key_backed_up"]:
        raise HTTPException(
            status_code=403,
            detail="Download and confirm your encrypted key backup before issuing. "
            "Losing this key permanently ends your ability to issue or revoke.",
        )


@api.post("/portal/certificates/prepare")
def prepare_certificate(req: PrepareRequest, inst_id: str = Depends(current_institution_id)):
    """Return the exact bytes the browser must sign.

    The server allocates `cert_id` and `issued_at` rather than accepting the client's, so an
    institution cannot choose a colliding id or backdate a credential. Nothing is persisted here;
    the certificate only exists once the signed version arrives at `issue_certificate`.
    """
    with db.connect() as conn:
        inst = require_active_institution(inst_id, conn)
        _assert_can_issue(inst)

    fields = {
        "cert_id": crypto.generate_cert_id(),
        "recipient_name": req.recipient_name,
        "recipient_id": req.recipient_id,
        "course": req.course,
        "grade": req.grade,
        "institution": inst["name"],
        "institution_id": inst["id"],
        "issued_at": crypto.utc_now_iso(),
        "valid_until": req.valid_until or "",
    }
    return {
        "fields": fields,
        "canonical_payload": crypto.canonical_payload(fields),
        "payload_hash": crypto.sha256_hex(crypto.canonical_payload(fields)),
    }


@api.post("/portal/certificates", status_code=201)
def issue_certificate(req: IssueRequest, inst_id: str = Depends(current_institution_id)):
    with db.connect() as conn:
        inst = require_active_institution(inst_id, conn)
        _assert_can_issue(inst)

        try:
            issued_at = datetime.fromisoformat(req.issued_at)
        except ValueError:
            raise HTTPException(status_code=400, detail="issued_at is not a valid ISO-8601 timestamp")
        if issued_at.tzinfo is None:
            raise HTTPException(status_code=400, detail="issued_at must include a timezone offset")
        if abs(datetime.now(timezone.utc) - issued_at) > ISSUED_AT_TOLERANCE:
            raise HTTPException(
                status_code=400,
                detail="issued_at is too far from server time; request a fresh prepare",
            )

        if repo.get_certificate(conn, req.cert_id):
            raise HTTPException(status_code=409, detail="That certificate ID already exists")

        # Rebuild the signed bytes from the submitted fields. The client's own canonical string is
        # never trusted — if the two disagree, the signature simply will not verify.
        fields = {
            "cert_id": req.cert_id,
            "recipient_name": req.recipient_name,
            "recipient_id": req.recipient_id,
            "course": req.course,
            "grade": req.grade,
            "institution": inst["name"],
            "institution_id": inst["id"],
            "issued_at": req.issued_at,
            "valid_until": req.valid_until or "",
        }
        payload = crypto.canonical_payload(fields)

        # The invariant. Nothing is written unless the institution's key actually signed this.
        if not crypto.verify_signature(payload, req.signature, inst["public_key"]):
            raise HTTPException(
                status_code=400,
                detail="Signature does not match the certificate contents and this "
                "institution's registered public key",
            )

        fields["payload_hash"] = crypto.sha256_hex(payload)
        fields["signature"] = req.signature
        repo.store_certificate(conn, fields)

    return {**fields, "qr_base64": generate_qr_base64(req.cert_id), "verify_url": verify_url(req.cert_id)}


@api.post("/portal/revocations")
def revoke(req: RevokeRequest, inst_id: str = Depends(current_institution_id)):
    """Revocation is signed by the institution's key, not merely authorised by a session token.

    A stolen portal session alone must not be enough to invalidate someone's credential.
    """
    with db.connect() as conn:
        inst = require_active_institution(inst_id, conn)

        cert = repo.get_certificate(conn, req.cert_id)
        if not cert:
            raise HTTPException(status_code=404, detail="Certificate not found")
        if cert["institution_id"] != inst_id:
            raise HTTPException(status_code=403, detail="You can only revoke your own certificates")
        if repo.is_revoked(conn, req.cert_id):
            raise HTTPException(status_code=409, detail="Certificate is already revoked")

        payload = crypto.revocation_payload(req.cert_id, req.reason, inst_id, req.revoked_at, req.nonce)
        if not crypto.verify_signature(payload, req.signature, inst["public_key"]):
            raise HTTPException(
                status_code=400, detail="Revocation signature does not verify against your public key"
            )

        tip = repo.store_revocation(
            conn,
            {
                "cert_id": req.cert_id,
                "institution_id": inst_id,
                "reason": req.reason,
                "revoked_at": req.revoked_at,
                "nonce": req.nonce,
                "signature": req.signature,
            },
        )

    return {"revoked": True, "cert_id": req.cert_id, "chain_hash": tip}


@api.get("/portal/certificates")
def list_own_certificates(inst_id: str = Depends(current_institution_id)):
    """Scoped to the token's own institution.

    The previous build exposed this unauthenticated at `/institutions/{id}/certificates`, letting
    anyone dump every recipient's name, roll number, course and grade for any institution.
    """
    with db.connect() as conn:
        inst = require_active_institution(inst_id, conn)
        certs = repo.list_certificates(conn, inst_id)
        revoked = {r["cert_id"] for r in repo.list_revocations(conn)}

    return {
        "institution": inst["name"],
        "certificates": [
            {**c, "revoked": c["cert_id"] in revoked, "verify_url": verify_url(c["cert_id"])}
            for c in certs
        ],
    }


# --- public verification --------------------------------------------------------------------------


@api.get("/verify/{cert_id}")
def verify_certificate(cert_id: str):
    with db.connect() as conn:
        cert = repo.get_certificate(conn, cert_id)
        if not cert:
            return {
                "valid": False,
                "status": "NOT_FOUND",
                "message": "No certificate with this ID exists in the TrustCert registry.",
                "cert_id": cert_id,
            }

        inst = repo.get_institution(conn, cert["institution_id"])
        revocation = repo.get_revocation(conn, cert_id)

    if not inst:
        return {
            "valid": False,
            "status": "ISSUER_NOT_FOUND",
            "message": "The issuing institution is no longer in the registry.",
            "cert_id": cert_id,
        }

    fields = {k: cert[k] for k in crypto.SIGNED_FIELDS if k != "institution"}
    fields["institution"] = inst["name"]
    payload = crypto.canonical_payload(fields)
    recomputed = crypto.sha256_hex(payload)
    hash_matches = recomputed == cert["payload_hash"]
    signature_valid = crypto.verify_signature(payload, cert["signature"], inst["public_key"])

    # Integrity is reported before revocation: a tampered certificate is a different and more
    # serious finding than a validly-issued one that was later withdrawn.
    if not (hash_matches and signature_valid):
        return {
            "valid": False,
            "status": "TAMPERED",
            "message": "This certificate's contents do not match what the institution signed.",
            "cert_id": cert_id,
            "institution": inst["name"],
            "hash_matches": hash_matches,
            "signature_valid": signature_valid,
            "stored_hash": cert["payload_hash"],
            "recomputed_hash": recomputed,
        }

    if revocation:
        return {
            "valid": False,
            "status": "REVOKED",
            "message": "This certificate was genuinely issued, then withdrawn by the institution.",
            "cert_id": cert_id,
            "institution": inst["name"],
            "recipient_name": cert["recipient_name"],
            "course": cert["course"],
            "revoked_at": revocation["revoked_at"],
            "revocation_reason": revocation["reason"],
            "chain_hash": revocation["chain_hash"],
        }

    expired = False
    if cert["valid_until"]:
        try:
            expired = datetime.fromisoformat(cert["valid_until"]) < datetime.now(timezone.utc)
        except ValueError:
            expired = False

    return {
        "valid": not expired,
        "status": "EXPIRED" if expired else "VERIFIED",
        "message": (
            "This certificate is authentic, but its validity period has ended."
            if expired
            else "This certificate is authentic and currently valid."
        ),
        "cert_id": cert["cert_id"],
        "recipient_name": cert["recipient_name"],
        "recipient_id": cert["recipient_id"],
        "course": cert["course"],
        "grade": cert["grade"],
        "institution": inst["name"],
        "institution_domain": inst["domain"],
        "domain_verified": bool(inst["domain_verified"]),
        "issued_at": cert["issued_at"],
        "valid_until": cert["valid_until"],
        "payload_hash": cert["payload_hash"],
        "recomputed_hash": recomputed,
        "hash_matches": hash_matches,
        "signature_valid": signature_valid,
        "public_key": inst["public_key"],
    }


@api.get("/institutions")
def list_institutions():
    with db.connect() as conn:
        return repo.list_institutions(conn)


@api.get("/certificates/{cert_id}/qr")
def certificate_qr(cert_id: str):
    with db.connect() as conn:
        if not repo.get_certificate(conn, cert_id):
            raise HTTPException(status_code=404, detail="Certificate not found")
    return StreamingResponse(
        generate_qr_image(cert_id),
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


@api.get("/certificates/{cert_id}/pdf")
def certificate_pdf(cert_id: str, template: str = "formal"):
    with db.connect() as conn:
        cert = repo.get_certificate(conn, cert_id)
        if not cert:
            raise HTTPException(status_code=404, detail="Certificate not found")
        inst = repo.get_institution(conn, cert["institution_id"])

    payload = {**cert, "institution": inst["name"] if inst else ""}
    try:
        buf = generate_certificate_pdf(payload, template_id=template)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{cert_id}.pdf"'},
    )


@api.get("/certificate-templates")
def certificate_templates():
    return {"templates": list_templates()}


@api.get("/revocation-log")
def revocation_log():
    with db.connect() as conn:
        return {"chain_tip": repo.get_chain_tip(conn), "entries": repo.list_revocations(conn)}


@api.get("/demo/samples")
def demo_samples():
    """Certificate IDs the landing and verify pages use for their worked examples."""
    with db.connect() as conn:
        certs = repo.list_certificates(conn, "INST-VIT")
        revoked = {r["cert_id"] for r in repo.list_revocations(conn)}
    valid = next((c["cert_id"] for c in certs if c["cert_id"] not in revoked), None)
    revoked_id = next((c["cert_id"] for c in certs if c["cert_id"] in revoked), None)
    return {"valid": valid, "revoked": revoked_id}


app.include_router(api)


@app.get("/")
def root():
    return {"service": "TrustCert API", "docs": "/docs", "health": "/api/health"}
