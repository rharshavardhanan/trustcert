"""Security behaviour of the API surface.

Each test here corresponds to a defect found in the pre-rewrite code or to an invariant that
browser-side signing depends on.
"""

import base64
import importlib
import os
import sys

import pytest

PASSWORD = "a-sufficiently-long-portal-password"


def register(client, signer, name="Test University", domain="test-university.edu"):
    kp = signer("keygen", {})
    r = client.post(
        "/api/institutions/register",
        json={
            "name": name,
            "domain": domain,
            "portal_password": PASSWORD,
            "public_key_spki": kp["spki_b64"],
        },
    )
    assert r.status_code == 201, r.text
    return kp, r.json()


def login(client, inst_id, password=PASSWORD):
    r = client.post("/api/auth/login", json={"institution_id": inst_id, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def onboard(client, signer, name="Test University", domain="test-university.edu"):
    """Register, log in, and clear the key-backup gate. Returns (jwk, inst_id, token)."""
    kp, reg = register(client, signer, name, domain)
    token = login(client, reg["institution_id"])
    client.post("/api/portal/key-backup-confirmed", headers=auth(token))
    return kp["jwk"], reg["institution_id"], token


def issue(client, signer, jwk, token, **overrides):
    body = {
        "recipient_name": "Alice Example",
        "recipient_id": "A-001",
        "course": "Advanced Testing",
        "grade": "A",
        "valid_until": "",
        **overrides,
    }
    prep = client.post("/api/portal/certificates/prepare", json=body, headers=auth(token))
    assert prep.status_code == 200, prep.text
    fields = prep.json()["fields"]
    signed = signer("sign-cert", {"jwk": jwk, "fields": fields})
    return client.post(
        "/api/portal/certificates",
        json={**body, "cert_id": fields["cert_id"], "issued_at": fields["issued_at"],
              "signature": signed["signature"]},
        headers=auth(token),
    )


# --- the core invariant -------------------------------------------------------------------------


def test_certificate_with_valid_browser_signature_is_stored(client, signer):
    jwk, _, token = onboard(client, signer)
    r = issue(client, signer, jwk, token)
    assert r.status_code == 201, r.text

    v = client.get(f"/api/verify/{r.json()['cert_id']}").json()
    assert v["valid"] is True
    assert v["status"] == "VERIFIED"
    assert v["signature_valid"] and v["hash_matches"]


def test_certificate_with_forged_signature_is_rejected(client, signer):
    """The invariant: without this the server would store anything a client sent."""
    jwk, _, token = onboard(client, signer)
    body = {"recipient_name": "Mallory", "recipient_id": "M-1", "course": "Forgery",
            "grade": "A+", "valid_until": ""}
    prep = client.post("/api/portal/certificates/prepare", json=body, headers=auth(token)).json()

    forged = base64.b64encode(b"\x01" * 64).decode()
    r = client.post(
        "/api/portal/certificates",
        json={**body, "cert_id": prep["fields"]["cert_id"],
              "issued_at": prep["fields"]["issued_at"], "signature": forged},
        headers=auth(token),
    )
    assert r.status_code == 400
    assert "signature" in r.json()["detail"].lower()
    assert client.get(f"/api/verify/{prep['fields']['cert_id']}").json()["status"] == "NOT_FOUND"


def test_signature_from_a_different_institutions_key_is_rejected(client, signer):
    """A valid signature is not enough — it must be from *this* institution's key."""
    _, _, token = onboard(client, signer, "Real Uni", "real-uni.edu")
    attacker_kp = signer("keygen", {})

    body = {"recipient_name": "Eve", "recipient_id": "E-1", "course": "Impersonation",
            "grade": "A", "valid_until": ""}
    prep = client.post("/api/portal/certificates/prepare", json=body, headers=auth(token)).json()
    signed = signer("sign-cert", {"jwk": attacker_kp["jwk"], "fields": prep["fields"]})

    r = client.post(
        "/api/portal/certificates",
        json={**body, "cert_id": prep["fields"]["cert_id"],
              "issued_at": prep["fields"]["issued_at"], "signature": signed["signature"]},
        headers=auth(token),
    )
    assert r.status_code == 400


def test_mutating_a_field_after_signing_is_rejected(client, signer):
    jwk, _, token = onboard(client, signer)
    body = {"recipient_name": "Bob", "recipient_id": "B-1", "course": "Physics",
            "grade": "C", "valid_until": ""}
    prep = client.post("/api/portal/certificates/prepare", json=body, headers=auth(token)).json()
    signed = signer("sign-cert", {"jwk": jwk, "fields": prep["fields"]})

    r = client.post(
        "/api/portal/certificates",
        json={**body, "grade": "A+",  # upgraded after signing
              "cert_id": prep["fields"]["cert_id"],
              "issued_at": prep["fields"]["issued_at"], "signature": signed["signature"]},
        headers=auth(token),
    )
    assert r.status_code == 400


def test_backdated_issued_at_is_rejected(client, signer):
    """issued_at is inside the signed payload, so it must be bounded to server time."""
    jwk, _, token = onboard(client, signer)
    body = {"recipient_name": "Old", "recipient_id": "O-1", "course": "History",
            "grade": "A", "valid_until": ""}
    prep = client.post("/api/portal/certificates/prepare", json=body, headers=auth(token)).json()

    fields = {**prep["fields"], "issued_at": "2019-01-01T00:00:00+00:00"}
    signed = signer("sign-cert", {"jwk": jwk, "fields": fields})
    r = client.post(
        "/api/portal/certificates",
        json={**body, "cert_id": fields["cert_id"], "issued_at": fields["issued_at"],
              "signature": signed["signature"]},
        headers=auth(token),
    )
    assert r.status_code == 400
    assert "issued_at" in r.json()["detail"]


def test_non_ascii_recipient_name_survives_the_full_round_trip(client, signer):
    """The canonicalization hazard, exercised through the real HTTP path."""
    jwk, _, token = onboard(client, signer)
    name = "Lakshmi Priyā Venkatarāman 🎓"
    r = issue(client, signer, jwk, token, recipient_name=name)
    assert r.status_code == 201, r.text

    v = client.get(f"/api/verify/{r.json()['cert_id']}").json()
    assert v["valid"] is True
    assert v["recipient_name"] == name


# --- authorisation ------------------------------------------------------------------------------


def test_certificate_listing_requires_authentication(client):
    """Previously unauthenticated, leaking every recipient's name, roll number and grade."""
    assert client.get("/api/portal/certificates").status_code == 401


def test_certificate_listing_is_scoped_to_the_token_holder(client, signer):
    jwk_a, _, token_a = onboard(client, signer, "Uni A", "uni-a.edu")
    jwk_b, _, token_b = onboard(client, signer, "Uni B", "uni-b.edu")
    issue(client, signer, jwk_a, token_a, recipient_name="Alice at A")
    issue(client, signer, jwk_b, token_b, recipient_name="Bob at B")

    names_a = {c["recipient_name"] for c in client.get(
        "/api/portal/certificates", headers=auth(token_a)).json()["certificates"]}
    assert names_a == {"Alice at A"}


@pytest.mark.parametrize("bad", ["", "garbage", "a.b.c"])
def test_malformed_tokens_are_rejected(client, bad):
    assert client.get("/api/portal/certificates", headers=auth(bad)).status_code == 401


def test_token_signed_with_another_secret_is_rejected(client, signer):
    import jwt as pyjwt

    _, inst_id, _ = onboard(client, signer)
    forged = pyjwt.encode(
        {"sub": inst_id, "exp": 4102444800, "scope": "portal"}, "attacker-secret", algorithm="HS256"
    )
    assert client.get("/api/portal/certificates", headers=auth(forged)).status_code == 401


def test_alg_none_token_is_rejected(client, signer):
    """Classic JWT bypass: an unsigned token claiming to be valid."""
    import json

    _, inst_id, _ = onboard(client, signer)
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()
    token = f"{b({'alg': 'none', 'typ': 'JWT'})}.{b({'sub': inst_id, 'exp': 4102444800})}."
    assert client.get("/api/portal/certificates", headers=auth(token)).status_code == 401


# --- gates before issuing -------------------------------------------------------------------------


def test_cannot_issue_before_confirming_key_backup(client, signer):
    kp, reg = register(client, signer, "Nobackup U", "nobackup.edu")
    token = login(client, reg["institution_id"])
    r = client.post(
        "/api/portal/certificates/prepare",
        json={"recipient_name": "X", "recipient_id": "1", "course": "C", "grade": "A",
              "valid_until": ""},
        headers=auth(token),
    )
    assert r.status_code == 403
    assert "backup" in r.json()["detail"].lower()


def test_cannot_issue_before_domain_is_verified(client, signer, monkeypatch):
    """Registration must not self-certify domain ownership."""
    from backend import config as cfg

    monkeypatch.setattr(cfg, "SKIP_DOMAIN_VERIFICATION", False)
    kp, reg = register(client, signer, "Unverified U", "unverified.edu")
    assert reg["domain_verified"] is False
    assert reg["verification"]["value"].startswith("trustcert-verify=")

    token = login(client, reg["institution_id"])
    client.post("/api/portal/key-backup-confirmed", headers=auth(token))
    r = client.post(
        "/api/portal/certificates/prepare",
        json={"recipient_name": "X", "recipient_id": "1", "course": "C", "grade": "A",
              "valid_until": ""},
        headers=auth(token),
    )
    assert r.status_code == 403
    assert "domain" in r.json()["detail"].lower()


def test_duplicate_domain_registration_is_rejected(client, signer):
    register(client, signer, "First", "shared-domain.edu")
    kp = signer("keygen", {})
    r = client.post(
        "/api/institutions/register",
        json={"name": "Second", "domain": "shared-domain.edu", "portal_password": PASSWORD,
              "public_key_spki": kp["spki_b64"]},
    )
    assert r.status_code == 409


@pytest.mark.parametrize(
    "key,expected",
    [
        ("", 422),                                          # too short for the field constraint
        ("not-base64!!", 422),
        ("!" * 40, 400),                                    # long enough to reach the key parser
        (base64.b64encode(b"junk" * 20).decode(), 400),     # valid base64, not an SPKI structure
    ],
)
def test_malformed_public_key_is_rejected_at_registration(client, key, expected):
    r = client.post(
        "/api/institutions/register",
        json={"name": "Bad Key U", "domain": "badkey.edu", "portal_password": PASSWORD,
              "public_key_spki": key},
    )
    assert r.status_code == expected, r.text


def test_short_portal_password_is_rejected(client, signer):
    kp = signer("keygen", {})
    r = client.post(
        "/api/institutions/register",
        json={"name": "Weak", "domain": "weak.edu", "portal_password": "short",
              "public_key_spki": kp["spki_b64"]},
    )
    assert r.status_code == 422


# --- revocation -----------------------------------------------------------------------------------


def revoke(client, signer, jwk, token, inst_id, cert_id, reason="Issued in error"):
    from datetime import datetime, timezone

    fields = {
        "cert_id": cert_id,
        "institution_id": inst_id,
        "nonce": "a" * 32,
        "reason": reason,
        "revoked_at": datetime.now(timezone.utc).isoformat(),
    }
    signed = signer("sign-revocation", {"jwk": jwk, "fields": fields})
    return client.post(
        "/api/portal/revocations",
        json={"cert_id": cert_id, "reason": reason, "revoked_at": fields["revoked_at"],
              "nonce": fields["nonce"], "signature": signed["signature"]},
        headers=auth(token),
    )


def test_signed_revocation_succeeds_and_shows_in_verification(client, signer):
    jwk, inst_id, token = onboard(client, signer)
    cert_id = issue(client, signer, jwk, token).json()["cert_id"]

    assert revoke(client, signer, jwk, token, inst_id, cert_id).status_code == 200
    v = client.get(f"/api/verify/{cert_id}").json()
    assert v["valid"] is False
    assert v["status"] == "REVOKED"


def test_revocation_requires_a_valid_signature(client, signer):
    """A stolen session token alone must not be enough to invalidate a credential."""
    jwk, inst_id, token = onboard(client, signer)
    cert_id = issue(client, signer, jwk, token).json()["cert_id"]

    from datetime import datetime, timezone

    r = client.post(
        "/api/portal/revocations",
        json={"cert_id": cert_id, "reason": "Malicious", "nonce": "b" * 32,
              "revoked_at": datetime.now(timezone.utc).isoformat(),
              "signature": base64.b64encode(b"\x02" * 64).decode()},
        headers=auth(token),
    )
    assert r.status_code == 400
    assert client.get(f"/api/verify/{cert_id}").json()["valid"] is True


def test_cannot_revoke_another_institutions_certificate(client, signer):
    jwk_a, inst_a, token_a = onboard(client, signer, "Uni A", "uni-a.edu")
    jwk_b, inst_b, token_b = onboard(client, signer, "Uni B", "uni-b.edu")
    cert_id = issue(client, signer, jwk_a, token_a).json()["cert_id"]

    r = revoke(client, signer, jwk_b, token_b, inst_b, cert_id)
    assert r.status_code == 403
    assert client.get(f"/api/verify/{cert_id}").json()["valid"] is True


def test_double_revocation_is_rejected(client, signer):
    jwk, inst_id, token = onboard(client, signer)
    cert_id = issue(client, signer, jwk, token).json()["cert_id"]
    assert revoke(client, signer, jwk, token, inst_id, cert_id).status_code == 200
    assert revoke(client, signer, jwk, token, inst_id, cert_id).status_code == 409


def test_revocation_log_is_hash_chained(client, signer):
    jwk, inst_id, token = onboard(client, signer)
    ids = [issue(client, signer, jwk, token, recipient_id=f"R-{i}").json()["cert_id"] for i in range(3)]
    for cid in ids:
        assert revoke(client, signer, jwk, token, inst_id, cid).status_code == 200

    log = client.get("/api/revocation-log").json()
    assert len(log["entries"]) >= 3
    assert log["chain_tip"] == log["entries"][-1]["chain_hash"]
    assert len({e["chain_hash"] for e in log["entries"]}) == len(log["entries"])


# --- login throttling ------------------------------------------------------------------------------


def test_repeated_failed_logins_are_throttled(client, signer):
    _, inst_id, _ = onboard(client, signer)
    codes = [
        client.post("/api/auth/login", json={"institution_id": inst_id, "password": "wrong"}).status_code
        for _ in range(12)
    ]
    assert 429 in codes, "brute-force attempts were never throttled"
    # Throttling must hold even once the correct password is supplied.
    assert client.post(
        "/api/auth/login", json={"institution_id": inst_id, "password": PASSWORD}
    ).status_code == 429


def test_successful_login_clears_the_failure_counter(client, signer):
    _, inst_id, _ = onboard(client, signer)
    for _ in range(3):
        client.post("/api/auth/login", json={"institution_id": inst_id, "password": "wrong"})
    assert client.post(
        "/api/auth/login", json={"institution_id": inst_id, "password": PASSWORD}
    ).status_code == 200


def test_login_for_unknown_institution_is_rejected(client):
    r = client.post("/api/auth/login", json={"institution_id": "INST-NOPE", "password": "whatever"})
    assert r.status_code == 401


# --- seeded demo data ------------------------------------------------------------------------------


def test_seeded_institutions_expose_no_private_key(client):
    for inst in client.get("/api/institutions").json():
        assert "private_key" not in inst
        assert "password_hash" not in inst
        assert "verification_token" not in inst


def test_seeded_demo_accounts_cannot_be_logged_into(client):
    """Their keys were discarded at seed time, so no one can issue as them."""
    for pw in ["trustcert-demo", "password", "demo"]:
        r = client.post("/api/auth/login", json={"institution_id": "INST-VIT", "password": pw})
        assert r.status_code in (401, 429), f"{pw!r} was accepted"


def test_seeded_certificates_verify(client):
    samples = client.get("/api/demo/samples").json()
    assert client.get(f"/api/verify/{samples['valid']}").json()["valid"] is True

    revoked = client.get(f"/api/verify/{samples['revoked']}").json()
    assert revoked["status"] == "REVOKED"


def test_seeded_non_ascii_certificate_verifies(client):
    """Guards the unicode hazard in the seeded data itself."""
    v = client.get("/api/verify/TC-DEMO00000000A2").json()
    assert v["valid"] is True
    assert v["recipient_name"] == "Lakshmi Priyā Venkatarāman"


def test_unknown_certificate_reports_not_found(client):
    assert client.get("/api/verify/TC-DOESNOTEXIST01").json()["status"] == "NOT_FOUND"


# --- configuration ---------------------------------------------------------------------------------


def test_production_refuses_to_start_without_a_jwt_secret(monkeypatch):
    """The old build shipped a hardcoded default; anyone reading the repo could forge tokens."""
    monkeypatch.setenv("TRUSTCERT_ENV", "production")
    monkeypatch.delenv("TRUSTCERT_JWT_SECRET", raising=False)
    for mod in list(sys.modules):
        if mod.startswith("backend"):
            del sys.modules[mod]

    with pytest.raises(Exception, match="TRUSTCERT_JWT_SECRET"):
        importlib.import_module("backend.config")


def test_production_rejects_a_short_jwt_secret(monkeypatch):
    monkeypatch.setenv("TRUSTCERT_ENV", "production")
    monkeypatch.setenv("TRUSTCERT_JWT_SECRET", "tooshort")
    for mod in list(sys.modules):
        if mod.startswith("backend"):
            del sys.modules[mod]

    with pytest.raises(Exception, match="at least 32 characters"):
        importlib.import_module("backend.config")


def test_domain_verification_cannot_be_skipped_in_production(monkeypatch):
    monkeypatch.setenv("TRUSTCERT_ENV", "production")
    monkeypatch.setenv("TRUSTCERT_JWT_SECRET", "x" * 40)
    monkeypatch.setenv("TRUSTCERT_SKIP_DOMAIN_VERIFICATION", "1")
    for mod in list(sys.modules):
        if mod.startswith("backend"):
            del sys.modules[mod]

    cfg = importlib.import_module("backend.config")
    assert cfg.SKIP_DOMAIN_VERIFICATION is False
