import os
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))


@pytest.fixture(scope="session")
def signer():
    """Signs payloads using Node's WebCrypto — the same implementation the browser uses.

    Deliberately not a Python signing helper: a Python-to-Python round trip would agree with itself
    about both signature encoding and unicode escaping, hiding the two failure modes this suite
    exists to catch.
    """
    script = REPO_ROOT / "backend" / "tests" / "webcrypto_signer.mjs"

    def _run(command: str, payload: dict) -> dict:
        import json

        proc = subprocess.run(
            ["node", str(script), command],
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            timeout=30,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"node signer failed: {proc.stderr}")
        return json.loads(proc.stdout)

    return _run


@pytest.fixture()
def client(monkeypatch):
    """A TestClient backed by a throwaway SQLite file, with demo seeding on."""
    tmpdir = tempfile.mkdtemp(prefix="trustcert-test-")
    db_path = os.path.join(tmpdir, "test.db")

    monkeypatch.setenv("TRUSTCERT_DB_PATH", db_path)
    monkeypatch.setenv("TRUSTCERT_ENV", "development")
    monkeypatch.setenv("TRUSTCERT_JWT_SECRET", "test-secret-that-is-long-enough-for-tests-1234")
    monkeypatch.setenv("TRUSTCERT_SKIP_DOMAIN_VERIFICATION", "1")
    monkeypatch.delenv("DATABASE_URL", raising=False)

    for mod in list(sys.modules):
        if mod.startswith("backend"):
            del sys.modules[mod]

    from fastapi.testclient import TestClient

    from backend.main import app

    with TestClient(app) as c:
        yield c
