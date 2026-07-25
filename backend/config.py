"""Environment configuration with fail-fast production checks."""

from __future__ import annotations

import os
import secrets

_DEV_JWT_FALLBACK_MARKER = "insecure-local-dev-secret"


class ConfigError(RuntimeError):
    """Raised at import time when production is misconfigured in a way that is unsafe."""


def _is_vercel() -> bool:
    return bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))


# Anything deployed is production unless explicitly told otherwise. Defaulting the *other* way
# would mean a forgotten env var silently downgrades a live deployment to dev behaviour.
ENV = os.environ.get("TRUSTCERT_ENV", "production" if _is_vercel() else "development").lower()
IS_PRODUCTION = ENV == "production"


def _require_secret(name: str) -> str:
    """Read a secret, refusing to fall back to a hardcoded value in production.

    The previous build defaulted the JWT secret to a string committed to the repo. Anyone who read
    the source could mint a token for any institution and issue certificates in their name.
    """
    value = os.environ.get(name, "").strip()
    if value:
        if IS_PRODUCTION and len(value) < 32:
            raise ConfigError(
                f"{name} must be at least 32 characters in production (got {len(value)}). "
                f"Generate one with: python -c 'import secrets; print(secrets.token_urlsafe(48))'"
            )
        return value

    if IS_PRODUCTION:
        raise ConfigError(
            f"{name} is not set. Refusing to start in production with a default secret. "
            f"Set it in your Vercel project's environment variables."
        )

    # Dev: random per process. Restarting invalidates sessions, which is correct — a stable
    # default here is exactly the footgun that would eventually be shipped.
    return f"{_DEV_JWT_FALLBACK_MARKER}-{secrets.token_urlsafe(32)}"


JWT_SECRET = _require_secret("TRUSTCERT_JWT_SECRET")
JWT_ALG = "HS256"
JWT_EXPIRE_HOURS = int(os.environ.get("TRUSTCERT_JWT_EXPIRE_HOURS", "12"))

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
SQLITE_PATH = os.environ.get(
    "TRUSTCERT_DB_PATH",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "trustcert.db"),
)

PUBLIC_APP_URL = os.environ.get("TRUSTCERT_PUBLIC_APP_URL", "http://localhost:5173").rstrip("/")

_raw_cors = os.environ.get("TRUSTCERT_CORS_ORIGINS", "").strip()
if _raw_cors:
    CORS_ORIGINS = [o.strip().rstrip("/") for o in _raw_cors.split(",") if o.strip()]
elif IS_PRODUCTION:
    # Same-origin on Vercel (the SPA and the function share a domain), so no cross-origin
    # allowance is needed. An explicit empty list beats a wildcard.
    CORS_ORIGINS = [PUBLIC_APP_URL] if PUBLIC_APP_URL.startswith("https://") else []
else:
    CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]

# Skip the DNS TXT ownership challenge. Intended for local demos, and hard-blocked in production
# so it can never be the reason someone registers a domain they do not own.
SKIP_DOMAIN_VERIFICATION = (
    os.environ.get("TRUSTCERT_SKIP_DOMAIN_VERIFICATION", "").lower() in ("1", "true", "yes")
    and not IS_PRODUCTION
)

SEED_DEMO_DATA = os.environ.get("TRUSTCERT_SEED_DEMO", "1").lower() in ("1", "true", "yes")

LOGIN_MAX_ATTEMPTS = int(os.environ.get("TRUSTCERT_LOGIN_MAX_ATTEMPTS", "8"))
LOGIN_WINDOW_SECONDS = int(os.environ.get("TRUSTCERT_LOGIN_WINDOW_SECONDS", "300"))


def summary() -> dict:
    """Non-secret config echo for the health endpoint."""
    return {
        "env": ENV,
        "storage": "postgres" if DATABASE_URL else "sqlite",
        "domain_verification": "skipped" if SKIP_DOMAIN_VERIFICATION else "dns-txt",
        "cors_origins": CORS_ORIGINS,
    }
