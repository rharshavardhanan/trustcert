"""Signing primitives shared with the browser.

The private key lives in the user's browser and never reaches this process. Everything here is
either verification, or signing with an ephemeral key that is discarded immediately (demo seeding).

Two details must stay in lockstep with `frontend/src/lib/crypto.ts` or signatures verify as
"tampered" on data that is perfectly intact:

1. Curve is P-256. WebCrypto cannot do secp256k1, which the pre-rewrite backend used.
2. `canonical_payload` must produce the same bytes as the browser's canonicalizer. See the
   comment on that function.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
import secrets
from datetime import datetime, timezone

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import (
    decode_dss_signature,
    encode_dss_signature,
)

CURVE = ec.SECP256R1()

# P-256 field elements are 32 bytes, so a raw r||s signature is exactly 64.
_COORD_BYTES = 32
_RAW_SIG_BYTES = _COORD_BYTES * 2

# Fields covered by the signature, in the order the browser builds them. Anything outside this set
# (qr_base64, revocation state) is server-side presentation and deliberately unsigned.
SIGNED_FIELDS = (
    "cert_id",
    "recipient_name",
    "recipient_id",
    "course",
    "grade",
    "institution",
    "institution_id",
    "issued_at",
    "valid_until",
)


def canonical_payload(fields: dict) -> str:
    """Serialize the signed fields identically to the browser.

    `ensure_ascii=False` is load-bearing. Python defaults it to True and would escape a recipient
    named "José" to "Jos\\u00e9", while JS `JSON.stringify` emits the literal character. The
    signature would then be computed over different bytes on each side and every certificate with
    a non-ASCII name would verify as tampered.
    """
    ordered = {k: fields.get(k, "") or "" for k in SIGNED_FIELDS}
    return json.dumps(ordered, separators=(",", ":"), sort_keys=True, ensure_ascii=False)


def sha256_hex(payload: str) -> str:
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def spki_b64_to_pem(spki_b64: str) -> str:
    """Convert the browser's exported SPKI DER into the PEM we store and display.

    Raises ValueError if the bytes are not a well-formed P-256 public key, so a malformed
    registration is rejected at the edge instead of failing later during verification.
    """
    try:
        der = base64.b64decode(spki_b64, validate=True)
    except (binascii.Error, ValueError) as e:
        raise ValueError("public key is not valid base64") from e

    try:
        key = serialization.load_der_public_key(der)
    except Exception as e:
        raise ValueError("public key is not a valid SPKI structure") from e

    if not isinstance(key, ec.EllipticCurvePublicKey):
        raise ValueError("public key is not an elliptic-curve key")
    if not isinstance(key.curve, ec.SECP256R1):
        raise ValueError(f"public key must use P-256, got {key.curve.name}")

    return key.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode()


def _raw_to_der(raw: bytes) -> bytes:
    """WebCrypto emits fixed-width r||s; `cryptography` speaks DER."""
    if len(raw) != _RAW_SIG_BYTES:
        raise ValueError(f"signature must be {_RAW_SIG_BYTES} bytes, got {len(raw)}")
    r = int.from_bytes(raw[:_COORD_BYTES], "big")
    s = int.from_bytes(raw[_COORD_BYTES:], "big")
    return encode_dss_signature(r, s)


def _der_to_raw(der: bytes) -> bytes:
    r, s = decode_dss_signature(der)
    return r.to_bytes(_COORD_BYTES, "big") + s.to_bytes(_COORD_BYTES, "big")


def verify_signature(payload_str: str, signature_b64: str, public_pem: str) -> bool:
    """Verify a browser-produced signature. Never raises — callers branch on the bool.

    Only raw r||s is accepted. DER signatures are rejected even though they are cryptographically
    equivalent, so there is exactly one valid wire representation.
    """
    try:
        raw = base64.b64decode(signature_b64, validate=True)
        der = _raw_to_der(raw)
        public_key = serialization.load_pem_public_key(public_pem.encode())
        if not isinstance(public_key, ec.EllipticCurvePublicKey):
            return False
        public_key.verify(der, payload_str.encode("utf-8"), ec.ECDSA(hashes.SHA256()))
        return True
    except (InvalidSignature, ValueError, TypeError, binascii.Error):
        return False


def generate_ephemeral_keypair() -> tuple[ec.EllipticCurvePrivateKey, str]:
    """A keypair for demo seeding only.

    The caller signs with the private key and drops it. It is never persisted, so the seeded
    institutions can be verified by anyone and impersonated by no one — including this server.
    """
    private_key = ec.generate_private_key(CURVE)
    public_pem = (
        private_key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode()
    )
    return private_key, public_pem


def sign_with_ephemeral(payload_str: str, private_key: ec.EllipticCurvePrivateKey) -> str:
    """Produce the same raw r||s base64 the browser sends, so seeded rows are indistinguishable."""
    der = private_key.sign(payload_str.encode("utf-8"), ec.ECDSA(hashes.SHA256()))
    return base64.b64encode(_der_to_raw(der)).decode()


def generate_cert_id() -> str:
    return "TC-" + secrets.token_hex(8).upper()


def generate_nonce() -> str:
    return secrets.token_hex(16)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def revocation_payload(cert_id: str, reason: str, institution_id: str, revoked_at: str, nonce: str) -> str:
    """Canonical bytes the browser signs to authorise a revocation.

    Revocation is signed too. Otherwise anyone holding a portal session token could invalidate
    certificates without the institution's key, which would undercut the whole point of moving
    signing into the browser.
    """
    return json.dumps(
        {
            "cert_id": cert_id,
            "institution_id": institution_id,
            "nonce": nonce,
            "reason": reason,
            "revoked_at": revoked_at,
        },
        separators=(",", ":"),
        sort_keys=True,
        ensure_ascii=False,
    )


def chain_hash(previous_hash: str, entry: dict) -> str:
    """Tamper-evident ordering for the revocation log."""
    body = json.dumps(entry, separators=(",", ":"), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256((previous_hash + body).encode("utf-8")).hexdigest()
