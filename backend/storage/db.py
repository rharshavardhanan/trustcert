"""Thin database adapter: SQLite locally, Postgres when DATABASE_URL is set.

Vercel functions run on a read-only filesystem, so SQLite cannot persist there — a certificate
issued on one request would vanish on the next cold start. Postgres is required in production and
SQLite is kept for local development so the app runs with no external services.

Queries are written once with `?` placeholders and translated for Postgres. Anything engine-specific
(identity columns, upserts) is confined to this module.
"""

from __future__ import annotations

import re
import sqlite3
import threading
from contextlib import contextmanager
from typing import Any, Iterator, Optional, Sequence

from .. import config

_IS_POSTGRES = bool(config.DATABASE_URL)

if _IS_POSTGRES:
    import psycopg
    from psycopg.rows import dict_row
    from psycopg_pool import ConnectionPool

    # Serverless invocations are short-lived and concurrency per instance is low; a small pool
    # avoids exhausting Neon's connection limit across many warm instances.
    _pool = ConnectionPool(
        config.DATABASE_URL,
        min_size=0,
        max_size=int(__import__("os").environ.get("TRUSTCERT_PG_POOL_MAX", "4")),
        kwargs={"row_factory": dict_row},
        open=False,
    )
    _pool_lock = threading.Lock()
    _pool_opened = False


def _ensure_pool() -> None:
    global _pool_opened
    if _pool_opened:
        return
    with _pool_lock:
        if not _pool_opened:
            _pool.open()
            _pool_opened = True


_QMARK = re.compile(r"\?")


def _translate(sql: str) -> str:
    """`?` -> `%s` for Postgres. Literal `?` never appears inside our SQL strings."""
    return _QMARK.sub("%s", sql) if _IS_POSTGRES else sql


@contextmanager
def connect() -> Iterator[Any]:
    """Yield a connection with an open transaction, committing on clean exit."""
    if _IS_POSTGRES:
        _ensure_pool()
        with _pool.connection() as conn:
            yield conn
        return

    import os

    os.makedirs(os.path.dirname(os.path.abspath(config.SQLITE_PATH)), exist_ok=True)
    conn = sqlite3.connect(config.SQLITE_PATH, check_same_thread=False, timeout=15)
    conn.row_factory = sqlite3.Row
    # WAL keeps concurrent reads from blocking behind a write; FKs are off by default in SQLite.
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _rows_to_dicts(cur: Any, rows: Sequence[Any]) -> list[dict]:
    if _IS_POSTGRES:
        return [dict(r) for r in rows]
    return [dict(r) for r in rows]


def query_all(conn: Any, sql: str, params: Sequence[Any] = ()) -> list[dict]:
    cur = conn.execute(_translate(sql), tuple(params))
    return _rows_to_dicts(cur, cur.fetchall())


def query_one(conn: Any, sql: str, params: Sequence[Any] = ()) -> Optional[dict]:
    rows = query_all(conn, sql, params)
    return rows[0] if rows else None


def execute(conn: Any, sql: str, params: Sequence[Any] = ()) -> int:
    cur = conn.execute(_translate(sql), tuple(params))
    return cur.rowcount


def executescript(conn: Any, statements: Sequence[str]) -> None:
    for stmt in statements:
        s = stmt.strip()
        if s:
            conn.execute(_translate(s))


def is_postgres() -> bool:
    return _IS_POSTGRES


def bool_col(value: Any) -> bool:
    """SQLite stores booleans as 0/1, Postgres as native bool."""
    return bool(value)
