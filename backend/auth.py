"""Portal session tokens and password hashing.

The JWT authenticates a *portal session* — it proves the operator can log in to an institution's
dashboard. It does not authorise issuing on its own: the certificate must also carry a signature
from the institution's browser-held private key, which this server cannot produce.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from . import config

# bcrypt truncates silently at 72 bytes. Pre-hashing to a fixed-width digest means long
# passphrases keep their full entropy instead of being cut off mid-string.
_BCRYPT_MAX_BYTES = 72

# A real hash for a password nobody has, used to keep the failure path's timing similar to the
# success path. Without it, "unknown institution" returns much faster than "wrong password" and
# leaks which institution IDs exist.
_DUMMY_HASH = bcrypt.hashpw(b"timing-equalizer", bcrypt.gensalt(rounds=12)).decode()


def _prepare(password: str) -> bytes:
    raw = password.encode("utf-8")
    if len(raw) > _BCRYPT_MAX_BYTES:
        return hashlib.sha256(raw).hexdigest().encode("ascii")
    return raw


def hash_password(password: str) -> str:
    return bcrypt.hashpw(_prepare(password), bcrypt.gensalt(rounds=12)).decode()


def verify_password(password: str, password_hash: str) -> bool:
    """Always performs a bcrypt comparison, including when the hash is missing."""
    candidate = password_hash or _DUMMY_HASH
    try:
        ok = bcrypt.checkpw(_prepare(password), candidate.encode())
    except ValueError:
        return False
    return ok and bool(password_hash)


def create_access_token(institution_id: str) -> tuple[str, int]:
    """Returns (token, expires_in_seconds)."""
    expires_in = config.JWT_EXPIRE_HOURS * 3600
    now = datetime.now(timezone.utc)
    token = jwt.encode(
        {
            "sub": institution_id,
            "iat": now,
            "exp": now + timedelta(seconds=expires_in),
            "scope": "portal",
        },
        config.JWT_SECRET,
        algorithm=config.JWT_ALG,
    )
    return token, expires_in


def decode_token(token: str) -> str:
    """Returns the institution id, or raises a PyJWT exception."""
    payload = jwt.decode(
        token,
        config.JWT_SECRET,
        algorithms=[config.JWT_ALG],
        options={"require": ["exp", "sub"]},
    )
    sub = payload.get("sub")
    if not sub or not isinstance(sub, str):
        raise jwt.InvalidTokenError("token is missing a subject")
    if payload.get("scope") != "portal":
        raise jwt.InvalidTokenError("token is not a portal session token")
    return sub
