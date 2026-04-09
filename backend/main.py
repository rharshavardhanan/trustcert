import os
import re
import sys
from typing import Optional

sys.path.insert(0, os.path.dirname(__file__))

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import PyJWTError
from pydantic import BaseModel, field_validator

import auth as authn
import crypto_engine as crypto
import database as db
from pdf_generator import generate_certificate_pdf, list_templates
from qr_generator import generate_qr_base64, generate_qr_image

_cors = os.environ.get("TRUSTCERT_CORS_ORIGINS", "*").strip()
_allow_origins = [o.strip() for o in _cors.split(",") if o.strip()]

app = FastAPI(title="TrustCert API", version="2.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow_origins if _allow_origins else ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

bearer_scheme = HTTPBearer(auto_error=True)


def get_bearer_institution(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> str:
    try:
        return authn.decode_token(credentials.credentials)
    except PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def normalize_domain(raw: str) -> str:
    d = raw.strip().lower()
    d = re.sub(r"^https?://", "", d)
    d = d.split("/")[0].strip(".")
    return d


class LoginRequest(BaseModel):
    institution_id: str
    password: str


class InstitutionRegisterRequest(BaseModel):
    name: str
    domain: str
    portal_password: str

    @field_validator("portal_password")
    @classmethod
    def password_len(cls, v: str) -> str:
        if len(v) < 8:
            raise ValueError("portal_password must be at least 8 characters")
        return v


class CertificateIssueRequest(BaseModel):
    institution_id: str
    recipient_name: str
    recipient_id: str
    course: str
    grade: str
    valid_until: Optional[str] = ""


class RevokeRequest(BaseModel):
    institution_id: str
    cert_id: str
    reason: str


def _seed_demo() -> None:
    demo_pw = authn.hash_password(os.environ.get("TRUSTCERT_DEMO_PASSWORD", "trustcert-demo"))

    vit_priv, vit_pub = crypto.generate_keypair()
    db.register_institution(
        "INST-VIT", "VIT Chennai", "vit.ac.in", vit_pub, vit_priv, password_hash=demo_pw, preverified=True
    )

    infosys_priv, infosys_pub = crypto.generate_keypair()
    db.register_institution(
        "INST-INFY", "Infosys Ltd", "infosys.com", infosys_pub, infosys_priv, password_hash=demo_pw, preverified=True
    )

    iit_priv, iit_pub = crypto.generate_keypair()
    db.register_institution(
        "INST-IITM", "IIT Madras", "iitm.ac.in", iit_pub, iit_priv, password_hash=demo_pw, preverified=True
    )

    cert_fields = {
        "cert_id": crypto.generate_cert_id(),
        "recipient_name": "Harsha S",
        "recipient_id": "23BRS1364",
        "course": "B.Tech Computer Science",
        "grade": "8.7 CGPA",
        "institution": "VIT Chennai",
        "institution_id": "INST-VIT",
        "issued_at": crypto.utc_now_iso(),
        "valid_until": "2029-12-31T00:00:00+00:00",
    }
    payload_str = crypto.build_canonical_payload(cert_fields)
    cert_fields["payload_hash"] = crypto.sha256_payload(payload_str)
    cert_fields["signature"] = crypto.sign_certificate(payload_str, vit_priv)
    cert_fields["qr_base64"] = generate_qr_base64(cert_fields)
    db.store_certificate(cert_fields)
    db.mark_seeded()


@app.on_event("startup")
def startup() -> None:
    db.init_db()
    if not db.is_seeded():
        _seed_demo()


@app.get("/")
def root():
    return {"status": "TrustCert API running", "version": "2.1.0"}


@app.post("/auth/login")
def login(req: LoginRequest):
    inst = db.get_institution(req.institution_id)
    if not inst or not inst.get("active", True):
        raise HTTPException(status_code=401, detail="Invalid institution ID or password")
    if not authn.verify_password(req.password, inst.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid institution ID or password")
    token = authn.create_access_token(req.institution_id)
    return {
        "access_token": token,
        "token_type": "bearer",
        "institution_id": req.institution_id,
    }


@app.get("/institutions")
def list_institutions():
    return db.list_all_institutions()


@app.post("/institutions/register")
def register_institution(req: InstitutionRegisterRequest):
    domain = normalize_domain(req.domain)
    if not domain:
        raise HTTPException(status_code=400, detail="Invalid domain")
    existing = db.get_institution_by_domain(domain)
    if existing:
        raise HTTPException(status_code=400, detail="Domain already registered")

    inst_id = "INST-" + req.name[:4].upper().replace(" ", "") + crypto.generate_nonce()[:4].upper()
    private_pem, public_pem = crypto.generate_keypair()
    pw_hash = authn.hash_password(req.portal_password)
    inst = db.register_institution(
        inst_id, req.name, domain, public_pem, private_pem, password_hash=pw_hash, preverified=True
    )
    return {
        "institution_id": inst_id,
        "name": inst["name"],
        "domain": inst["domain"],
        "domain_verified": inst["domain_verified"],
        "public_key": public_pem,
        "registered_at": inst["registered_at"],
    }


@app.get("/institutions/{inst_id}")
def get_institution(inst_id: str):
    inst = db.get_institution(inst_id)
    if not inst or not inst.get("active", True):
        raise HTTPException(status_code=404, detail="Institution not found")
    return {
        k: v
        for k, v in inst.items()
        if k not in ("private_key", "password_hash", "verification_token", "verification_expires")
    }


@app.post("/certificates/issue")
def issue_certificate(
    req: CertificateIssueRequest,
    token_inst_id: str = Depends(get_bearer_institution),
):
    if req.institution_id != token_inst_id:
        raise HTTPException(
            status_code=403,
            detail="Token institution does not match institution_id in body",
        )
    inst = db.get_institution(req.institution_id)
    if not inst or not inst.get("active", True):
        raise HTTPException(status_code=404, detail="Institution not found")
    if not inst["domain_verified"]:
        raise HTTPException(status_code=403, detail="Institution domain not verified")

    cert_fields = {
        "cert_id": crypto.generate_cert_id(),
        "recipient_name": req.recipient_name,
        "recipient_id": req.recipient_id,
        "course": req.course,
        "grade": req.grade,
        "institution": inst["name"],
        "institution_id": req.institution_id,
        "issued_at": crypto.utc_now_iso(),
        "valid_until": req.valid_until or "",
    }

    payload_str = crypto.build_canonical_payload(cert_fields)
    cert_fields["payload_hash"] = crypto.sha256_payload(payload_str)
    cert_fields["signature"] = crypto.sign_certificate(payload_str, inst["private_key"])
    cert_fields["qr_base64"] = generate_qr_base64(cert_fields)

    db.store_certificate(cert_fields)

    return cert_fields


@app.get("/certificates/{cert_id}")
def get_certificate(cert_id: str):
    cert = db.get_certificate(cert_id)
    if not cert:
        raise HTTPException(status_code=404, detail="Certificate not found")
    return cert


@app.get("/certificates/{cert_id}/qr")
def get_qr_image(cert_id: str):
    cert = db.get_certificate(cert_id)
    if not cert:
        raise HTTPException(status_code=404, detail="Certificate not found")
    buf = generate_qr_image(cert)
    return StreamingResponse(buf, media_type="image/png")


@app.get("/certificate-templates")
def get_certificate_templates():
    """Built-in demo PDF layouts (no file upload — templates are defined in code)."""
    return {"templates": list_templates()}


@app.get("/certificates/{cert_id}/pdf")
def get_certificate_pdf(cert_id: str, template: str = "classic"):
    cert = db.get_certificate(cert_id)
    if not cert:
        raise HTTPException(status_code=404, detail="Certificate not found")
    try:
        buf = generate_certificate_pdf(cert, template_id=template)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{cert_id}.pdf"'},
    )


@app.get("/institutions/{inst_id}/certificates")
def list_certificates(inst_id: str):
    inst = db.get_institution(inst_id)
    if not inst or not inst.get("active", True):
        raise HTTPException(status_code=404, detail="Institution not found")
    certs = db.get_all_certificates(inst_id)
    return {"institution": inst["name"], "certificates": certs}


@app.get("/verify/{cert_id}")
def verify_certificate(cert_id: str):
    cert = db.get_certificate(cert_id)
    if not cert:
        return {
            "valid": False,
            "status": "NOT_FOUND",
            "message": "Certificate ID not found in TrustCert registry",
            "cert_id": cert_id,
        }

    revoked = db.is_revoked(cert_id)
    if revoked:
        return {
            "valid": False,
            "status": "REVOKED",
            "message": "This certificate has been revoked by the issuing institution",
            "cert_id": cert_id,
            "institution": cert["institution"],
            "recipient_name": cert["recipient_name"],
        }

    inst = db.get_institution(cert["institution_id"])
    if not inst:
        return {
            "valid": False,
            "status": "ISSUER_NOT_FOUND",
            "message": "Issuing institution not found",
            "cert_id": cert_id,
        }
    if not inst.get("active", True):
        return {
            "valid": False,
            "status": "ISSUER_SUSPENDED",
            "message": "Issuing institution is not active in the TrustCert registry",
            "cert_id": cert_id,
        }

    cert_fields = {
        "cert_id": cert["cert_id"],
        "recipient_name": cert["recipient_name"],
        "recipient_id": cert["recipient_id"],
        "course": cert["course"],
        "grade": cert["grade"],
        "institution": cert["institution"],
        "institution_id": cert["institution_id"],
        "issued_at": cert["issued_at"],
        "valid_until": cert.get("valid_until", ""),
    }
    payload_str = crypto.build_canonical_payload(cert_fields)
    recomputed_hash = crypto.sha256_payload(payload_str)
    hash_matches = recomputed_hash == cert["payload_hash"]
    sig_valid = crypto.verify_signature(payload_str, cert["signature"], inst["public_key"])

    if not hash_matches or not sig_valid:
        return {
            "valid": False,
            "status": "TAMPERED",
            "message": "Signature verification failed — certificate data has been tampered with",
            "cert_id": cert_id,
            "hash_matches": hash_matches,
            "signature_valid": sig_valid,
            "payload_hash": cert.get("payload_hash"),
            "recomputed_hash": recomputed_hash,
            "issued_at": cert.get("issued_at"),
        }

    return {
        "valid": True,
        "status": "VERIFIED",
        "message": "Certificate is cryptographically verified and authentic",
        "cert_id": cert["cert_id"],
        "recipient_name": cert["recipient_name"],
        "recipient_id": cert["recipient_id"],
        "course": cert["course"],
        "grade": cert["grade"],
        "institution": cert["institution"],
        "institution_domain": inst["domain"],
        "domain_verified": inst["domain_verified"],
        "issued_at": cert["issued_at"],
        "valid_until": cert.get("valid_until", ""),
        "payload_hash": cert["payload_hash"],
        "recomputed_hash": recomputed_hash,
        "hash_matches": hash_matches,
        "signature_valid": sig_valid,
        "public_key_used": inst["public_key"],
    }


@app.post("/revoke")
def revoke_certificate(
    req: RevokeRequest,
    token_inst_id: str = Depends(get_bearer_institution),
):
    if req.institution_id != token_inst_id:
        raise HTTPException(
            status_code=403,
            detail="Token institution does not match institution_id in body",
        )
    inst = db.get_institution(req.institution_id)
    if not inst or not inst.get("active", True):
        raise HTTPException(status_code=404, detail="Institution not found")

    cert = db.get_certificate(req.cert_id)
    if not cert:
        raise HTTPException(status_code=404, detail="Certificate not found")

    if cert["institution_id"] != req.institution_id:
        raise HTTPException(status_code=403, detail="You can only revoke your own certificates")

    if db.is_revoked(req.cert_id):
        raise HTTPException(status_code=400, detail="Certificate already revoked")

    entry = crypto.build_revocation_entry(
        req.cert_id, req.reason, req.institution_id, inst["private_key"]
    )
    db.revoke_certificate(entry)

    return {
        "revoked": True,
        "cert_id": req.cert_id,
        "reason": req.reason,
        "chain_hash": entry["chain_hash"],
        "revoked_at": entry["revoked_at"],
    }


@app.get("/revocation-log")
def get_revocation_log():
    return {
        "chain_tip": db.get_revocation_chain_tip(),
        "entries": db.get_revocation_log(),
    }


@app.get("/demo/first-cert-id")
def get_first_cert_id():
    cert = db.get_first_certificate_any()
    if not cert:
        raise HTTPException(status_code=404, detail="No certificates")
    return {"cert_id": cert["cert_id"], "cert": cert}
