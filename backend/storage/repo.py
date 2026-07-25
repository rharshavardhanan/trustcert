"""Data access. Every function takes an open connection so callers control transaction scope."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from .. import crypto_engine as crypto
from . import db

_GENESIS = "0" * 64


# --- meta -------------------------------------------------------------------------------------


def get_meta(conn: Any, key: str) -> Optional[str]:
    row = db.query_one(conn, "SELECT value FROM meta WHERE key = ?", (key,))
    return row["value"] if row else None


def set_meta(conn: Any, key: str, value: str) -> None:
    db.execute(
        conn,
        "INSERT INTO meta(key, value) VALUES(?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )


# --- institutions -----------------------------------------------------------------------------


def _inst_public(row: dict) -> dict:
    """Institution shape safe to return over the API. No password hash, no verification token."""
    return {
        "id": row["id"],
        "name": row["name"],
        "domain": row["domain"],
        "public_key": row["public_key"],
        "registered_at": row["registered_at"],
        "domain_verified": bool(row["domain_verified"]),
        "key_backed_up": bool(row["key_backed_up"]),
        "active": bool(row["active"]),
    }


def create_institution(
    conn: Any,
    *,
    inst_id: str,
    name: str,
    domain: str,
    public_pem: str,
    password_hash: str,
    verification_token: str,
    domain_verified: bool,
) -> dict:
    db.execute(
        conn,
        """INSERT INTO institutions
           (id, name, domain, public_key, password_hash, registered_at,
            domain_verified, verification_token, key_backed_up, active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1)""",
        (
            inst_id,
            name,
            domain,
            public_pem,
            password_hash,
            crypto.utc_now_iso(),
            1 if domain_verified else 0,
            verification_token,
        ),
    )
    inst = get_institution(conn, inst_id)
    assert inst is not None
    return inst


def get_institution(conn: Any, inst_id: str) -> Optional[dict]:
    return db.query_one(conn, "SELECT * FROM institutions WHERE id = ?", (inst_id,))


def get_institution_by_domain(conn: Any, domain: str) -> Optional[dict]:
    return db.query_one(conn, "SELECT * FROM institutions WHERE domain = ?", (domain,))


def list_institutions(conn: Any) -> list[dict]:
    rows = db.query_all(
        conn,
        """SELECT i.*, (SELECT COUNT(*) FROM certificates c WHERE c.institution_id = i.id) AS cert_count
           FROM institutions i WHERE i.active = 1 ORDER BY i.registered_at""",
    )
    out = []
    for r in rows:
        d = _inst_public(r)
        d["cert_count"] = int(r["cert_count"])
        out.append(d)
    return out


def mark_domain_verified(conn: Any, inst_id: str) -> None:
    db.execute(conn, "UPDATE institutions SET domain_verified = 1 WHERE id = ?", (inst_id,))


def mark_key_backed_up(conn: Any, inst_id: str) -> None:
    db.execute(conn, "UPDATE institutions SET key_backed_up = 1 WHERE id = ?", (inst_id,))


# --- login throttling -------------------------------------------------------------------------


def record_login_failure(conn: Any, inst_id: str) -> None:
    db.execute(
        conn,
        "INSERT INTO login_attempts (institution_id, attempted_at) VALUES (?, ?)",
        (inst_id, crypto.utc_now_iso()),
    )


def clear_login_failures(conn: Any, inst_id: str) -> None:
    db.execute(conn, "DELETE FROM login_attempts WHERE institution_id = ?", (inst_id,))


def count_recent_login_failures(conn: Any, inst_id: str, window_seconds: int) -> int:
    cutoff = (datetime.now(timezone.utc) - timedelta(seconds=window_seconds)).isoformat()
    # Purge opportunistically so the table cannot grow without bound.
    db.execute(conn, "DELETE FROM login_attempts WHERE attempted_at < ?", (cutoff,))
    row = db.query_one(
        conn,
        "SELECT COUNT(*) AS n FROM login_attempts WHERE institution_id = ? AND attempted_at >= ?",
        (inst_id, cutoff),
    )
    return int(row["n"]) if row else 0


# --- certificates -----------------------------------------------------------------------------


def store_certificate(conn: Any, cert: dict) -> None:
    db.execute(
        conn,
        """INSERT INTO certificates
           (cert_id, institution_id, recipient_name, recipient_id, course, grade,
            issued_at, valid_until, payload_hash, signature)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            cert["cert_id"],
            cert["institution_id"],
            cert["recipient_name"],
            cert["recipient_id"],
            cert["course"],
            cert["grade"],
            cert["issued_at"],
            cert.get("valid_until", ""),
            cert["payload_hash"],
            cert["signature"],
        ),
    )


def get_certificate(conn: Any, cert_id: str) -> Optional[dict]:
    return db.query_one(conn, "SELECT * FROM certificates WHERE cert_id = ?", (cert_id,))


def list_certificates(conn: Any, inst_id: str) -> list[dict]:
    return db.query_all(
        conn,
        "SELECT * FROM certificates WHERE institution_id = ? ORDER BY issued_at DESC",
        (inst_id,),
    )


def first_certificate(conn: Any) -> Optional[dict]:
    return db.query_one(conn, "SELECT * FROM certificates ORDER BY issued_at LIMIT 1")


# --- revocations ------------------------------------------------------------------------------


def get_chain_tip(conn: Any) -> str:
    return get_meta(conn, "revocation_chain_tip") or _GENESIS


def is_revoked(conn: Any, cert_id: str) -> bool:
    return db.query_one(conn, "SELECT 1 AS x FROM revocations WHERE cert_id = ?", (cert_id,)) is not None


def get_revocation(conn: Any, cert_id: str) -> Optional[dict]:
    return db.query_one(conn, "SELECT * FROM revocations WHERE cert_id = ?", (cert_id,))


def store_revocation(conn: Any, entry: dict) -> str:
    """Append to the hash chain. Returns the new tip."""
    prev = get_chain_tip(conn)
    body = {
        "cert_id": entry["cert_id"],
        "institution_id": entry["institution_id"],
        "nonce": entry["nonce"],
        "reason": entry["reason"],
        "revoked_at": entry["revoked_at"],
        "signature": entry["signature"],
    }
    tip = crypto.chain_hash(prev, body)
    db.execute(
        conn,
        """INSERT INTO revocations
           (cert_id, institution_id, reason, revoked_at, nonce, signature, chain_hash)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (
            entry["cert_id"],
            entry["institution_id"],
            entry["reason"],
            entry["revoked_at"],
            entry["nonce"],
            entry["signature"],
            tip,
        ),
    )
    set_meta(conn, "revocation_chain_tip", tip)
    return tip


def list_revocations(conn: Any) -> list[dict]:
    return db.query_all(conn, "SELECT * FROM revocations ORDER BY seq")
