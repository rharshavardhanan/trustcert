"""Python <-> browser signing agreement.

These are regression tests for two silent-failure modes. Both produce a valid signature that
verifies as "tampered", and neither shows up in a Python-only round trip:

  1. WebCrypto emits raw r||s; `cryptography` speaks DER.
  2. Python's json.dumps escapes non-ASCII by default; JS JSON.stringify does not.
"""

import base64

import pytest
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature

from backend import crypto_engine as crypto

BASE_FIELDS = {
    "cert_id": "TC-0123456789ABCDEF",
    "recipient_name": "Harsha S",
    "recipient_id": "23BRS1364",
    "course": "B.Tech Computer Science",
    "grade": "8.7 CGPA",
    "institution": "VIT Chennai",
    "institution_id": "INST-VIT",
    "issued_at": "2026-07-25T10:00:00+00:00",
    "valid_until": "",
}

NAMES = pytest.mark.parametrize(
    "name,label",
    [
        ("Harsha S", "ascii"),
        ("José Ibáñez-Müller", "latin-1 supplement"),
        ("லோகேஷ் சிவராஜன்", "tamil"),
        ("张伟", "han"),
        ('A"B\\C', "json metacharacters"),
        ("Priya 🎓 Sharma", "astral plane emoji"),
        ("  collapsed   spaces  ", "whitespace"),
    ],
)


@pytest.fixture(scope="module")
def keypair(signer):
    return signer("keygen", {})


@NAMES
def test_canonical_payload_matches_browser(signer, keypair, name, label):
    fields = {**BASE_FIELDS, "recipient_name": name}
    js = signer("sign-cert", {"jwk": keypair["jwk"], "fields": fields})
    assert crypto.canonical_payload(fields) == js["payload"], (
        f"canonical payload diverged for {label}"
    )


@NAMES
def test_browser_signature_verifies(signer, keypair, name, label):
    fields = {**BASE_FIELDS, "recipient_name": name}
    js = signer("sign-cert", {"jwk": keypair["jwk"], "fields": fields})
    pem = crypto.spki_b64_to_pem(keypair["spki_b64"])
    assert crypto.verify_signature(crypto.canonical_payload(fields), js["signature"], pem), (
        f"browser signature failed to verify for {label}"
    )


def test_ensure_ascii_would_have_broken_non_ascii_names():
    """Pins the specific bug: Python's default json.dumps disagrees with JS on non-ASCII."""
    import json

    fields = {**BASE_FIELDS, "recipient_name": "José"}
    ours = crypto.canonical_payload(fields)
    with_default_escaping = json.dumps(
        {k: fields.get(k, "") for k in crypto.SIGNED_FIELDS}, separators=(",", ":"), sort_keys=True
    )
    assert ours != with_default_escaping
    assert "José" in ours
    assert "Jos\\u00e9" in with_default_escaping


@pytest.mark.parametrize("field", ["recipient_name", "grade", "course", "cert_id", "issued_at"])
def test_mutating_any_signed_field_breaks_verification(signer, keypair, field):
    js = signer("sign-cert", {"jwk": keypair["jwk"], "fields": BASE_FIELDS})
    pem = crypto.spki_b64_to_pem(keypair["spki_b64"])
    tampered = {**BASE_FIELDS, field: BASE_FIELDS[field] + "X"}
    assert not crypto.verify_signature(crypto.canonical_payload(tampered), js["signature"], pem)


def test_signature_from_another_key_is_rejected(signer, keypair):
    other = signer("keygen", {})
    js = signer("sign-cert", {"jwk": keypair["jwk"], "fields": BASE_FIELDS})
    pem_other = crypto.spki_b64_to_pem(other["spki_b64"])
    assert not crypto.verify_signature(crypto.canonical_payload(BASE_FIELDS), js["signature"], pem_other)


def test_der_encoded_signature_is_rejected(signer, keypair):
    """Raw r||s is the only accepted wire format, so there is one canonical representation."""
    js = signer("sign-cert", {"jwk": keypair["jwk"], "fields": BASE_FIELDS})
    raw = base64.b64decode(js["signature"])
    der = encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big"))
    pem = crypto.spki_b64_to_pem(keypair["spki_b64"])
    assert not crypto.verify_signature(
        crypto.canonical_payload(BASE_FIELDS), base64.b64encode(der).decode(), pem
    )


def test_signature_is_always_64_bytes(signer, keypair):
    js = signer("sign-cert", {"jwk": keypair["jwk"], "fields": BASE_FIELDS})
    assert len(base64.b64decode(js["signature"])) == 64


@pytest.mark.parametrize(
    "bad", ["", "not-base64!!", "AAAA", base64.b64encode(b"\x00" * 63).decode()]
)
def test_malformed_signatures_return_false_not_raise(keypair, bad):
    pem = crypto.spki_b64_to_pem(keypair["spki_b64"])
    assert crypto.verify_signature("anything", bad, pem) is False


def test_rejects_non_p256_public_key():
    """secp256k1 was the old curve; WebCrypto cannot produce it, so it must not be accepted."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    k = ec.generate_private_key(ec.SECP256K1())
    spki = k.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    with pytest.raises(ValueError, match="P-256"):
        crypto.spki_b64_to_pem(base64.b64encode(spki).decode())


def test_rejects_rsa_public_key():
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    k = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    spki = k.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    with pytest.raises(ValueError, match="elliptic-curve"):
        crypto.spki_b64_to_pem(base64.b64encode(spki).decode())
