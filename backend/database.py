import json
import os
import sqlite3
from datetime import datetime, timezone
from typing import Optional

from crypto_engine import chain_hash

WHITELISTED_DOMAINS = {
    "vit.ac.in", "iitm.ac.in", "infosys.com", "tcs.com",
    "wipro.com", "zoho.com", "freshworks.com", "srmist.edu.in",
    "annauniv.edu", "nitt.edu"
}

_DB_PATH = os.environ.get(
    "TRUSTCERT_DB_PATH",
    os.path.join(os.path.dirname(__file__), "..", "data", "trustcert.db"),
)

def _conn() -> sqlite3.Connection:
    os.makedirs(os.path.dirname(os.path.abspath(_DB_PATH)), exist_ok=True)
    c = sqlite3.connect(_DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    return c


def _migrate_institutions(c: sqlite3.Connection) -> None:
    rows = c.execute("PRAGMA table_info(institutions)").fetchall()
    cols = {r[1] for r in rows}
    if "active" not in cols:
        c.execute("ALTER TABLE institutions ADD COLUMN active INTEGER NOT NULL DEFAULT 1")
    if "verification_token" not in cols:
        c.execute("ALTER TABLE institutions ADD COLUMN verification_token TEXT")
    if "verification_expires" not in cols:
        c.execute("ALTER TABLE institutions ADD COLUMN verification_expires TEXT")


def _migrate_verifier_orgs(c: sqlite3.Connection) -> None:
    # verifier_orgs may not exist on older DBs; CREATE TABLE handles that.
    rows = c.execute("PRAGMA table_info(verifier_orgs)").fetchall()
    if not rows:
        return
    cols = {r[1] for r in rows}
    if "active" not in cols:
        c.execute(
            "ALTER TABLE verifier_orgs ADD COLUMN active INTEGER NOT NULL DEFAULT 1"
        )


def init_db() -> None:
    with _conn() as c:
        c.executescript("""
            CREATE TABLE IF NOT EXISTS meta (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS institutions (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                domain TEXT NOT NULL,
                public_key TEXT NOT NULL,
                private_key TEXT NOT NULL,
                registered_at TEXT NOT NULL,
                domain_verified INTEGER NOT NULL DEFAULT 0,
                password_hash TEXT NOT NULL DEFAULT ''
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_inst_domain ON institutions(domain);
            CREATE TABLE IF NOT EXISTS certificates (
                cert_id TEXT PRIMARY KEY,
                institution_id TEXT NOT NULL,
                json_data TEXT NOT NULL,
                FOREIGN KEY (institution_id) REFERENCES institutions(id)
            );
            CREATE INDEX IF NOT EXISTS idx_cert_inst ON certificates(institution_id);
            CREATE TABLE IF NOT EXISTS revocations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                cert_id TEXT NOT NULL UNIQUE,
                entry_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS verifier_orgs (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                domain TEXT NOT NULL,
                password_hash TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 1
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_verifier_domain ON verifier_orgs(domain);

            CREATE TABLE IF NOT EXISTS verifier_allowed_issuers (
                verifier_id TEXT NOT NULL,
                issuer_id TEXT NOT NULL,
                added_at TEXT NOT NULL,
                added_by TEXT NOT NULL,
                PRIMARY KEY (verifier_id, issuer_id),
                FOREIGN KEY (verifier_id) REFERENCES verifier_orgs(id),
                FOREIGN KEY (issuer_id) REFERENCES institutions(id)
            );
            CREATE INDEX IF NOT EXISTS idx_verifier_allowed_by_verifier ON verifier_allowed_issuers(verifier_id);

            CREATE TABLE IF NOT EXISTS verification_audit_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                verifier_id TEXT NOT NULL,
                cert_id TEXT NOT NULL,
                decision TEXT NOT NULL,
                created_at TEXT NOT NULL,
                metadata_json TEXT NOT NULL DEFAULT '{}',
                FOREIGN KEY (verifier_id) REFERENCES verifier_orgs(id)
            );
        """)
        _migrate_institutions(c)
        _migrate_verifier_orgs(c)


def _get_meta(c: sqlite3.Connection, key: str) -> Optional[str]:
    row = c.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return row[0] if row else None


def _set_meta(c: sqlite3.Connection, key: str, value: str) -> None:
    c.execute(
        "INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (key, value),
    )


def get_revocation_chain_tip() -> str:
    with _conn() as c:
        v = _get_meta(c, "revocation_chain_tip")
        return v if v else "0" * 64


def set_revocation_chain_tip(tip: str) -> None:
    with _conn() as c:
        _set_meta(c, "revocation_chain_tip", tip)


def is_seeded() -> bool:
    with _conn() as c:
        return _get_meta(c, "demo_seeded") == "1"


def mark_seeded() -> None:
    with _conn() as c:
        _set_meta(c, "demo_seeded", "1")


def register_institution(
    inst_id: str,
    name: str,
    domain: str,
    public_pem: str,
    private_pem: str,
    password_hash: str = "",
    *,
    preverified: bool = True,
) -> dict:
    """For the college-project build, newly registered institutions are immediately verified."""
    registered_at = datetime.now(timezone.utc).isoformat()
    domain_verified = 1 if preverified else 0
    v_token: Optional[str] = None
    v_exp: Optional[str] = None

    with _conn() as c:
        c.execute(
            """INSERT INTO institutions
            (id, name, domain, public_key, private_key, registered_at, domain_verified,
             password_hash, active, verification_token, verification_expires)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)""",
            (
                inst_id,
                name,
                domain,
                public_pem,
                private_pem,
                registered_at,
                domain_verified,
                password_hash,
                v_token,
                v_exp,
            ),
        )
    inst = get_institution(inst_id)
    assert inst
    return inst


def _row_institution(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "domain": row["domain"],
        "public_key": row["public_key"],
        "private_key": row["private_key"],
        "registered_at": row["registered_at"],
        "domain_verified": bool(row["domain_verified"]),
        "password_hash": row["password_hash"] or "",
        "active": bool(row["active"]) if "active" in row.keys() else True,
        "verification_token": (row["verification_token"] or "")
        if "verification_token" in row.keys()
        else "",
        "verification_expires": (row["verification_expires"] or "")
        if "verification_expires" in row.keys()
        else "",
    }


def create_verifier_org(verifier_id: str, name: str, domain: str, password_hash: str) -> dict:
    created_at = datetime.now(timezone.utc).isoformat()
    with _conn() as c:
        c.execute(
            """INSERT INTO verifier_orgs (id, name, domain, password_hash, created_at, active)
            VALUES (?, ?, ?, ?, ?, 1)""",
            (verifier_id, name, domain, password_hash, created_at),
        )
    v = get_verifier_org(verifier_id)
    assert v
    return v


def _row_verifier(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "domain": row["domain"],
        "password_hash": row["password_hash"] or "",
        "created_at": row["created_at"],
        "active": bool(row["active"]) if "active" in row.keys() else True,
    }


def get_verifier_org(verifier_id: str) -> Optional[dict]:
    with _conn() as c:
        row = c.execute(
            "SELECT * FROM verifier_orgs WHERE id = ?",
            (verifier_id,),
        ).fetchone()
        return _row_verifier(row) if row else None


def get_verifier_org_by_domain(domain: str) -> Optional[dict]:
    with _conn() as c:
        row = c.execute(
            "SELECT * FROM verifier_orgs WHERE domain = ?",
            (domain,),
        ).fetchone()
        return _row_verifier(row) if row else None


def list_allowed_issuers(verifier_id: str) -> list[dict]:
    with _conn() as c:
        rows = c.execute(
            """SELECT i.id, i.name, i.domain, i.domain_verified
            FROM verifier_allowed_issuers vai
            JOIN institutions i ON i.id = vai.issuer_id
            WHERE vai.verifier_id = ?
            ORDER BY i.name""",
            (verifier_id,),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "domain": r["domain"],
                "domain_verified": bool(r["domain_verified"]),
            }
            for r in rows
        ]


def is_issuer_allowed(verifier_id: str, issuer_id: str) -> bool:
    with _conn() as c:
        row = c.execute(
            "SELECT 1 FROM verifier_allowed_issuers WHERE verifier_id = ? AND issuer_id = ?",
            (verifier_id, issuer_id),
        ).fetchone()
        return row is not None


def allow_issuer(verifier_id: str, issuer_id: str, added_by: str) -> None:
    with _conn() as c:
        c.execute(
            """INSERT OR REPLACE INTO verifier_allowed_issuers
            (verifier_id, issuer_id, added_at, added_by)
            VALUES (?, ?, ?, ?)""",
            (
                verifier_id,
                issuer_id,
                datetime.now(timezone.utc).isoformat(),
                added_by,
            ),
        )


def disallow_issuer(verifier_id: str, issuer_id: str) -> bool:
    with _conn() as c:
        cur = c.execute(
            "DELETE FROM verifier_allowed_issuers WHERE verifier_id = ? AND issuer_id = ?",
            (verifier_id, issuer_id),
        )
        return cur.rowcount > 0


def add_audit_log(verifier_id: str, cert_id: str, decision: str, metadata: dict) -> None:
    with _conn() as c:
        c.execute(
            """INSERT INTO verification_audit_log
            (verifier_id, cert_id, decision, created_at, metadata_json)
            VALUES (?, ?, ?, ?, ?)""",
            (
                verifier_id,
                cert_id,
                decision,
                datetime.now(timezone.utc).isoformat(),
                json.dumps(metadata or {}),
            ),
        )


def get_institution(inst_id: str) -> Optional[dict]:
    with _conn() as c:
        row = c.execute("SELECT * FROM institutions WHERE id = ?", (inst_id,)).fetchone()
        return _row_institution(row) if row else None


def get_institution_by_domain(domain: str) -> Optional[dict]:
    with _conn() as c:
        row = c.execute("SELECT * FROM institutions WHERE domain = ?", (domain,)).fetchone()
        return _row_institution(row) if row else None


def set_institution_password_hash(inst_id: str, password_hash: str) -> None:
    with _conn() as c:
        c.execute(
            "UPDATE institutions SET password_hash = ? WHERE id = ?",
            (password_hash, inst_id),
        )


def deactivate_institution(inst_id: str) -> bool:
    with _conn() as c:
        cur = c.execute("UPDATE institutions SET active = 0 WHERE id = ?", (inst_id,))
        return cur.rowcount > 0


def delete_certificate_hard(cert_id: str) -> bool:
    with _conn() as c:
        c.execute("DELETE FROM revocations WHERE cert_id = ?", (cert_id,))
        cur = c.execute("DELETE FROM certificates WHERE cert_id = ?", (cert_id,))
        return cur.rowcount > 0


def get_password_hash(inst_id: str) -> str:
    inst = get_institution(inst_id)
    return (inst or {}).get("password_hash") or ""


def store_certificate(cert: dict) -> None:
    with _conn() as c:
        c.execute(
            "INSERT INTO certificates (cert_id, institution_id, json_data) VALUES (?, ?, ?)",
            (cert["cert_id"], cert["institution_id"], json.dumps(cert)),
        )


def get_certificate(cert_id: str) -> Optional[dict]:
    with _conn() as c:
        row = c.execute(
            "SELECT json_data FROM certificates WHERE cert_id = ?", (cert_id,)
        ).fetchone()
        if not row:
            return None
        return json.loads(row["json_data"])


def get_all_certificates(institution_id: str) -> list[dict]:
    with _conn() as c:
        rows = c.execute(
            "SELECT json_data FROM certificates WHERE institution_id = ? ORDER BY json_extract(json_data, '$.issued_at')",
            (institution_id,),
        ).fetchall()
        return [json.loads(r["json_data"]) for r in rows]


def revoke_certificate(entry: dict) -> None:
    cert_id = entry["cert_id"]
    with _conn() as c:
        prev = _get_meta(c, "revocation_chain_tip") or "0" * 64
        chained = chain_hash(prev, entry)
        entry["chain_hash"] = chained
        c.execute(
            "INSERT INTO revocations (cert_id, entry_json) VALUES (?, ?)",
            (cert_id, json.dumps(entry)),
        )
        _set_meta(c, "revocation_chain_tip", chained)


def is_revoked(cert_id: str) -> bool:
    with _conn() as c:
        row = c.execute("SELECT 1 FROM revocations WHERE cert_id = ?", (cert_id,)).fetchone()
        return row is not None


def get_revocation_log() -> list[dict]:
    with _conn() as c:
        rows = c.execute("SELECT entry_json FROM revocations ORDER BY id").fetchall()
        return [json.loads(r["entry_json"]) for r in rows]


def _cert_count(c: sqlite3.Connection, inst_id: str) -> int:
    row = c.execute(
        "SELECT COUNT(*) AS n FROM certificates WHERE institution_id = ?",
        (inst_id,),
    ).fetchone()
    return int(row["n"]) if row else 0


def list_all_institutions() -> list[dict]:
    with _conn() as c:
        rows = c.execute(
            "SELECT * FROM institutions WHERE active = 1 ORDER BY registered_at"
        ).fetchall()
        out = []
        for row in rows:
            d = _row_institution(row)
            d["cert_count"] = _cert_count(c, d["id"])
            out.append(
                {
                    k: v
                    for k, v in d.items()
                    if k
                    not in (
                        "private_key",
                        "password_hash",
                        "verification_token",
                        "verification_expires",
                    )
                }
            )
        return out


def get_first_certificate_any() -> Optional[dict]:
    with _conn() as c:
        row = c.execute("SELECT json_data FROM certificates LIMIT 1").fetchone()
        return json.loads(row["json_data"]) if row else None


