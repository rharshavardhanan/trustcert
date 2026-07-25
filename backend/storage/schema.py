"""Schema DDL.

Booleans are INTEGER 0/1 on both engines so no type translation is needed. The only genuine
divergence is the identity column, isolated in `_autoinc_pk`.

There is deliberately no `private_key` column. Institution private keys are generated in the
browser and never transmitted, so the server has nothing to leak.
"""

from __future__ import annotations

from typing import Any

from . import db


def _autoinc_pk() -> str:
    return "BIGSERIAL PRIMARY KEY" if db.is_postgres() else "INTEGER PRIMARY KEY AUTOINCREMENT"


def statements() -> list[str]:
    return [
        """
        CREATE TABLE IF NOT EXISTS meta (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS institutions (
            id                  TEXT PRIMARY KEY,
            name                TEXT NOT NULL,
            domain              TEXT NOT NULL,
            public_key          TEXT NOT NULL,
            password_hash       TEXT NOT NULL DEFAULT '',
            registered_at       TEXT NOT NULL,
            domain_verified     INTEGER NOT NULL DEFAULT 0,
            verification_token  TEXT NOT NULL DEFAULT '',
            key_backed_up       INTEGER NOT NULL DEFAULT 0,
            active              INTEGER NOT NULL DEFAULT 1
        )
        """,
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_inst_domain ON institutions(domain)",
        """
        CREATE TABLE IF NOT EXISTS certificates (
            cert_id         TEXT PRIMARY KEY,
            institution_id  TEXT NOT NULL REFERENCES institutions(id),
            recipient_name  TEXT NOT NULL,
            recipient_id    TEXT NOT NULL,
            course          TEXT NOT NULL,
            grade           TEXT NOT NULL,
            issued_at       TEXT NOT NULL,
            valid_until     TEXT NOT NULL DEFAULT '',
            payload_hash    TEXT NOT NULL,
            signature       TEXT NOT NULL
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_cert_inst ON certificates(institution_id, issued_at)",
        f"""
        CREATE TABLE IF NOT EXISTS revocations (
            seq             {_autoinc_pk()},
            cert_id         TEXT NOT NULL UNIQUE,
            institution_id  TEXT NOT NULL,
            reason          TEXT NOT NULL,
            revoked_at      TEXT NOT NULL,
            nonce           TEXT NOT NULL,
            signature       TEXT NOT NULL,
            chain_hash      TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS login_attempts (
            institution_id  TEXT NOT NULL,
            attempted_at    TEXT NOT NULL
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_login_attempts ON login_attempts(institution_id, attempted_at)",
    ]


def init(conn: Any) -> None:
    db.executescript(conn, statements())
