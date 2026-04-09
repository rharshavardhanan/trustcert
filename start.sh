#!/bin/bash
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/backend"

if [ -x "$ROOT/.venv/bin/python" ]; then
  PY="$ROOT/.venv/bin/python"
elif command -v python3.12 &>/dev/null; then
  PY=python3.12
elif command -v python3.11 &>/dev/null; then
  PY=python3.11
else
  PY=python3
fi

echo ""
echo "  TrustCert — backend (Python: $($PY -V 2>&1))"
echo "  API + docs:       http://localhost:8000  http://localhost:8000/docs"
echo ""
echo "  Start the React UI in another terminal:"
echo "    cd $ROOT/web && npm install && npm run dev"
echo "  Then open:         http://localhost:5173"
echo ""
echo "  Legacy static HTML (issue/revoke need JWT — use the React app instead):"
echo "    $ROOT/frontend/…"
echo ""
"$PY" -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
