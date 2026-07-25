"""Vercel entrypoint.

Vercel's Python runtime only auto-discovers an ASGI `app` in `src/`, `app/`, or `api/` — never
`backend/`. This shim is the entire reason `api/` exists; the application lives in `backend/`.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.main import app  # noqa: E402

__all__ = ["app"]
