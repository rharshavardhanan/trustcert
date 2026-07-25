"""Demo data seeded with keys that are destroyed immediately after signing.

The previous build stored each demo institution's private key so the server could sign on its
behalf. That made "anyone with database access can forge a VIT Chennai degree" true in the demo as
well as in production.

Here each seeded institution's keypair exists only inside `_seed_institution`. The certificates it
signs verify forever, and no party — including this server — can issue another certificate as that
institution. Their `password_hash` is empty, so portal login is impossible by construction.
"""

from __future__ import annotations

from typing import Any

from . import crypto_engine as crypto
from .storage import repo

_MARKER = "demo_seeded_v2"


def _seed_institution(conn: Any, inst_id: str, name: str, domain: str, certs: list[dict]) -> None:
    private_key, public_pem = crypto.generate_ephemeral_keypair()

    repo.create_institution(
        conn,
        inst_id=inst_id,
        name=name,
        domain=domain,
        public_pem=public_pem,
        password_hash="",  # no login: this account cannot issue again
        verification_token="",
        domain_verified=True,
    )

    for spec in certs:
        fields = {
            "cert_id": spec.get("cert_id") or crypto.generate_cert_id(),
            "recipient_name": spec["recipient_name"],
            "recipient_id": spec["recipient_id"],
            "course": spec["course"],
            "grade": spec["grade"],
            "institution": name,
            "institution_id": inst_id,
            "issued_at": spec["issued_at"],
            "valid_until": spec.get("valid_until", ""),
        }
        payload = crypto.canonical_payload(fields)
        fields["payload_hash"] = crypto.sha256_hex(payload)
        fields["signature"] = crypto.sign_with_ephemeral(payload, private_key)
        repo.store_certificate(conn, fields)

        if spec.get("revoked"):
            revoked_at = spec["revoked_at"]
            nonce = crypto.generate_nonce()
            reason = spec["revoke_reason"]
            rev_payload = crypto.revocation_payload(fields["cert_id"], reason, inst_id, revoked_at, nonce)
            repo.store_revocation(
                conn,
                {
                    "cert_id": fields["cert_id"],
                    "institution_id": inst_id,
                    "reason": reason,
                    "revoked_at": revoked_at,
                    "nonce": nonce,
                    "signature": crypto.sign_with_ephemeral(rev_payload, private_key),
                },
            )

    del private_key  # explicit: nothing above persisted it


def is_seeded(conn: Any) -> bool:
    return repo.get_meta(conn, _MARKER) == "1"


def seed(conn: Any) -> None:
    """Idempotent. Safe to call on every cold start."""
    if is_seeded(conn):
        return

    _seed_institution(
        conn,
        "INST-VIT",
        "VIT Chennai",
        "vit.ac.in",
        [
            {
                "cert_id": "TC-DEMO00000000A1",
                "recipient_name": "Harsha S",
                "recipient_id": "23BRS1364",
                "course": "B.Tech Computer Science and Engineering",
                "grade": "8.7 CGPA",
                "issued_at": "2026-05-18T09:30:00+00:00",
                "valid_until": "",
            },
            {
                # A non-ASCII name in the seed data, so the canonicalization hazard would surface
                # in the demo rather than the first time a real user types an accented name.
                "cert_id": "TC-DEMO00000000A2",
                "recipient_name": "Lakshmi Priyā Venkatarāman",
                "recipient_id": "23BCE1102",
                "course": "B.Tech Computer Science and Engineering",
                "grade": "9.2 CGPA",
                "issued_at": "2026-05-18T09:31:00+00:00",
                "valid_until": "",
            },
            {
                "cert_id": "TC-DEMO00000000A3",
                "recipient_name": "Rohit Menon",
                "recipient_id": "22BRS0918",
                "course": "Summer Research Internship",
                "grade": "Completed",
                "issued_at": "2026-06-02T11:00:00+00:00",
                "valid_until": "",
                "revoked": True,
                "revoked_at": "2026-06-20T08:15:00+00:00",
                "revoke_reason": "Issued against an incorrect programme record",
            },
        ],
    )

    _seed_institution(
        conn,
        "INST-IITM",
        "IIT Madras",
        "iitm.ac.in",
        [
            {
                "cert_id": "TC-DEMO00000000B1",
                "recipient_name": "Ananya Krishnan",
                "recipient_id": "ME21B043",
                "course": "M.Tech Data Science",
                "grade": "9.4 CGPA",
                "issued_at": "2026-04-11T06:45:00+00:00",
                "valid_until": "",
            }
        ],
    )

    _seed_institution(
        conn,
        "INST-INFY",
        "Infosys Ltd",
        "infosys.com",
        [
            {
                "cert_id": "TC-DEMO00000000C1",
                "recipient_name": "Harsha S",
                "recipient_id": "INFY-2026-8841",
                "course": "Certified Full Stack Engineer",
                "grade": "Distinction",
                "issued_at": "2026-06-30T13:20:00+00:00",
                "valid_until": "2029-06-30T00:00:00+00:00",
            }
        ],
    )

    repo.set_meta(conn, _MARKER, "1")
