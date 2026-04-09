import hashlib
import hmac
import json
import base64
import secrets
from datetime import datetime, timezone
from cryptography.hazmat.primitives.asymmetric.ec import (
    ECDSA, generate_private_key, SECP256K1, EllipticCurvePrivateKey
)
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.backends import default_backend
from cryptography.exceptions import InvalidSignature


def generate_keypair() -> tuple[str, str]:
    private_key = generate_private_key(SECP256K1(), default_backend())
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption()
    ).decode()
    public_pem = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()
    return private_pem, public_pem


def build_canonical_payload(cert_fields: dict) -> str:
    ordered = {
        "cert_id":       cert_fields["cert_id"],
        "recipient_name": cert_fields["recipient_name"],
        "recipient_id":  cert_fields["recipient_id"],
        "course":        cert_fields["course"],
        "grade":         cert_fields["grade"],
        "institution":   cert_fields["institution"],
        "institution_id": cert_fields["institution_id"],
        "issued_at":     cert_fields["issued_at"],
        "valid_until":   cert_fields.get("valid_until", ""),
    }
    return json.dumps(ordered, separators=(",", ":"), sort_keys=True)


def sha256_payload(payload: str) -> str:
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def sign_certificate(payload_str: str, private_pem: str) -> str:
    private_key = serialization.load_pem_private_key(
        private_pem.encode(), password=None, backend=default_backend()
    )
    signature_bytes = private_key.sign(
        payload_str.encode("utf-8"),
        ECDSA(hashes.SHA256())
    )
    return base64.b64encode(signature_bytes).decode()


def verify_signature(payload_str: str, signature_b64: str, public_pem: str) -> bool:
    try:
        public_key = serialization.load_pem_public_key(
            public_pem.encode(), backend=default_backend()
        )
        signature_bytes = base64.b64decode(signature_b64)
        public_key.verify(
            signature_bytes,
            payload_str.encode("utf-8"),
            ECDSA(hashes.SHA256())
        )
        return True
    except (InvalidSignature, Exception):
        return False


def compute_hmac(data: str, secret: str) -> str:
    return hmac.new(
        secret.encode("utf-8"),
        data.encode("utf-8"),
        hashlib.sha256
    ).hexdigest()


def verify_hmac(data: str, token: str, secret: str) -> bool:
    expected = compute_hmac(data, secret)
    return hmac.compare_digest(expected, token)


def generate_cert_id() -> str:
    return "TC-" + secrets.token_hex(8).upper()


def generate_nonce() -> str:
    return secrets.token_hex(16)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def build_revocation_entry(cert_id: str, reason: str, institution_id: str, private_pem: str) -> dict:
    entry = {
        "cert_id": cert_id,
        "reason": reason,
        "institution_id": institution_id,
        "revoked_at": utc_now_iso(),
        "nonce": generate_nonce()
    }
    payload = json.dumps(entry, separators=(",", ":"), sort_keys=True)
    entry["signature"] = sign_certificate(payload, private_pem)
    return entry


def chain_hash(previous_hash: str, current_entry: dict) -> str:
    combined = previous_hash + json.dumps(current_entry, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(combined.encode()).hexdigest()
