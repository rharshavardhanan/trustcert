# TrustCert

Check whether a certificate was really issued by the institution named on it.

An institution generates a signing key **in their browser** and signs each certificate there. The
server only ever sees the public half, so a full database dump cannot forge a single certificate.
A verifier drops in a PDF or image, the certificate code is read on their own device, and the
signature is checked against the institution's stored public key.

Three outcomes, and only three: **Real**, **Altered**, **Withdrawn**.

## Layout

There are two real folders. Everything else at the root is a config file or a one-line shim.

```
backend/            FastAPI application, storage-agnostic
├── storage/        thin adapter: Postgres when DATABASE_URL is set, SQLite otherwise
└── tests/          pytest suite, including a Node-WebCrypto → Python interop test

frontend/           Vite + React app (this is what gets deployed)
├── src/            the site
└── video/          Remotion source for the landing-page explainer — its own npm package

api/index.py        three lines: `from backend.main import app`
```

**Why `api/` exists.** Vercel's Python runtime only converts files into functions when they sit in
a folder named exactly `api/` — the path is fixed and cannot be renamed or nested. That one file is
an import and nothing else; the application lives in `backend/`.

**Why `frontend/video/` is a separate npm package.** Remotion pulls in a ~200 MB native compositor
binary. As a frontend dependency, Vercel would install it on every deploy and never use it, because
the explainer is rendered locally and committed as an `.mp4`.

### Other root files

| File | What it is |
|---|---|
| `vercel.json` | build, function and rewrite configuration |
| `requirements.txt` · `pytest.ini` | Python dependencies and test config |
| `ARCHITECTURE.md` | why the trust model, storage and security decisions are what they are |
| `PRODUCT.md` · `DESIGN.md` | product truth, and the visual system with its tokens |

## Running locally

Two processes. The backend on `:8000`, the frontend on `:5173` proxying `/api` to it — the same
paths production uses, so nothing is URL-rewritten between environments.

```bash
# backend
python -m venv .venv && .venv/bin/pip install -r requirements.txt
TRUSTCERT_SKIP_DOMAIN_VERIFICATION=1 .venv/bin/python -m uvicorn backend.main:app --reload

# frontend
npm --prefix frontend install
npm --prefix frontend run dev
```

`TRUSTCERT_SKIP_DOMAIN_VERIFICATION=1` bypasses the DNS TXT ownership challenge so you can register
an institution without controlling a domain. It is hard-blocked in production and cannot be turned
on there.

Demo certificates are seeded on first start (`TC-DEMO...`). Their institutions have **no password**
and their private keys were discarded at seed time — the demo data verifies forever and nobody,
including the server, can issue more in those institutions' names.

### Tests

```bash
.venv/bin/python -m pytest        # 66 tests
```

The interop test signs with **Node's WebCrypto** and verifies in Python, rather than round-tripping
through Python. That is the only way it catches the two failure modes that otherwise report
"tampered" on intact data: raw `r‖s` vs DER signature encoding, and `ensure_ascii` escaping a
non-ASCII recipient name.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `TRUSTCERT_JWT_SECRET` | **in production** | Startup fails without it, and rejects anything under 32 chars. Dev generates a random per-process value. |
| `DATABASE_URL` | no | Postgres when set, SQLite on local disk when not. |
| `TRUSTCERT_PUBLIC_APP_URL` | no | Used for QR links and the CORS allowlist. |
| `TRUSTCERT_CORS_ORIGINS` | no | Comma-separated. Defaults to same-origin in production; never `*`. |
| `TRUSTCERT_SKIP_DOMAIN_VERIFICATION` | no | Local only, ignored in production. |
| `TRUSTCERT_SEED_DEMO` | no | `1` by default. |

## Deploying to Vercel

`vercel.json` already wires this up: `frontend/` builds to `frontend/dist` and is served static,
`/api/*` rewrites to the Python function, and everything else falls back to the SPA.

1. Import the repository into Vercel. Leave framework detection off — the config sets the install,
   build and output paths explicitly.
2. Set `TRUSTCERT_JWT_SECRET`. Generate one with:
   ```bash
   python -c 'import secrets; print(secrets.token_urlsafe(48))'
   ```
   The deployment will refuse to boot without it. That is deliberate: the previous build shipped a
   hardcoded fallback secret, which let anyone who read the source mint a token for any institution.
3. Set `DATABASE_URL` to a Postgres connection string. Vercel's filesystem is ephemeral, so the
   SQLite fallback would silently lose every certificate issued between deploys.
4. Set `TRUSTCERT_PUBLIC_APP_URL` to the deployed origin so QR codes point at the right host.

## The explainer video

45 seconds, on the landing page. Built with Remotion; narrated by **Kokoro-82M**, which is
Apache-2.0 and runs on CPU through ONNX — no API key, no per-render cost, and the script never
leaves the machine.

```bash
cd frontend/video
npm install
npm run build        # render ../public/explainer.mp4 and the poster frame
npm run studio       # interactive preview
npm run narrate      # re-synthesise narration after editing script.ts
                     # (first run downloads ~90MB of weights, then caches)
```

The generated narration WAVs are committed, so a fresh clone can re-render the video without
downloading the model. You only need `narrate` if you change the script.

`script.ts` is the single source of truth. `narrate` writes one WAV per line and records how long
each actually came out into `narration.json`; the composition derives every scene boundary from
those measured durations. Reword a line, re-run `narrate`, re-render — the pictures re-cut
themselves against the new timing, because there is no second list of timings to forget to update.

The rendered `.mp4` and poster are committed. Vercel only builds the frontend and never runs a
render.
