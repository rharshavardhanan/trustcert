# TrustCert rebuild — design

Date: 2026-07-25

## Goal

Restructure the repo to two main folders (`backend/`, `frontend/`), deploy on Vercel,
overhaul the UI, move certificate signing into the browser, and ship a 45s explainer video.

## 1. Repository layout

```
backend/            FastAPI package, storage-agnostic
frontend/           Vite + React app
frontend/video/     Remotion source (renders to frontend/public/explainer.mp4)
api/index.py        3-line Vercel entrypoint shim -> `from backend.main import app`
vercel.json
```

`api/index.py` exists because Vercel's Python runtime only auto-discovers ASGI entrypoints in
`src/`, `app/`, or `api/` — never `backend/`. It contains an import and nothing else.

## 2. Trust model change: browser-held keys

**Before:** the server generated and stored each institution's ECDSA private key in plaintext and
signed on their behalf. A database dump was a total forgery compromise.

**After:** the private key is generated in the browser via WebCrypto and never transmitted. The
server stores only the public key. The `private_key` column is removed from the schema entirely.

### Consequences accepted

- **Curve migrates secp256k1 → P-256.** WebCrypto supports only P-256/384/521. All existing
  signatures become unverifiable. Acceptable: the database holds demo data only.
- **Key loss is unrecoverable.** A cleared browser permanently ends an institution's ability to
  issue or revoke. Mitigated by forced encrypted backup (§5), not eliminated.

### The invariant

The server MUST verify a submitted signature against the stored public key **before** writing the
certificate, and reject on failure. Without this check, browser-side signing is decorative — a
client could submit any payload with any signature.

### Interop hazards

Both of these fail silently, producing "tampered" on data that is actually intact:

1. **Signature encoding.** WebCrypto emits raw `r‖s` (64 bytes for P-256). Python `cryptography`
   speaks DER. The backend converts with `decode_dss_signature`/`encode_dss_signature`. Raw `r‖s`
   is the wire format everywhere; DER is never accepted, to keep one representation canonical.
2. **Canonical JSON.** Python `json.dumps` defaults to `ensure_ascii=True` and escapes non-ASCII as
   `\uXXXX`; JS `JSON.stringify` emits the literal character. A recipient named `José` would sign
   correctly and fail verification. Both sides pin: sorted keys, `(",", ":")` separators,
   `ensure_ascii=False`, UTF-8 encoding. A non-ASCII name is a required test case.

### Demo data with zero custody

Seeding generates a keypair, signs the sample certificates, then **discards the private key**;
only the public key is stored. Demo certificates verify forever, and no party — including the
server — can issue more as those institutions. This avoids leaving one privileged backdoor account
as an exception to the trust model.

## 3. Storage

One thin adapter, selected at runtime:

- `DATABASE_URL` set → Postgres via `psycopg` (Vercel/Neon)
- unset → SQLite on local disk

Queries are written with `?` placeholders and translated to `%s` for Postgres. `json_extract` is
avoided by promoting certificate fields to real columns, so ordering and filtering work on both
engines.

## 4. Security fixes

Each corresponds to a defect found in the audit of the current code:

| Defect | Fix |
|---|---|
| `/institutions/{id}/certificates` unauthenticated — leaks every recipient's name, roll number, grade | Require bearer token; scope to the token's own institution |
| JWT secret silently defaults to `dev-only-change-me-for-production` | Fail-fast at startup when unset outside local dev |
| Registration sets `preverified=True` — anyone can register `harvard.edu` | Wire up the existing, previously-unused `domain_dns.py` TXT challenge |
| `/auth/login` unthrottled | Per-institution attempt limiter with backoff |
| "Simulate revoked" button hardcodes the demo password and destroys real data | Removed; tamper/revoke demos are rendered client-side against fixtures |
| Login timing distinguishes unknown vs wrong password | Constant-time path — always run a bcrypt comparison |
| CORS defaults to `*` | Explicit allowlist; `*` only in local dev |

## 5. Key backup (forced)

After keygen the portal blocks issuing until the user downloads an encrypted key file and confirms
it is saved. Format: PBKDF2-SHA256 (high iteration count) → AES-GCM, JSON envelope carrying salt,
IV, and institution id. Import restores issuing on a new device.

## 6. Screen consolidation

| Now | After |
|---|---|
| `/verify`, `/mobile`, `/scan` | `/verify` — one adaptive surface; drag-and-drop primary, camera folds in on mobile |
| `/portal`, `/onboarding` | `/portal` — keygen is step one of issuing |
| `/` | `/` — landing with embedded explainer |

Old paths 301-redirect so existing demo scripts keep working.

## 7. Video

45s, consumer-level, no jargon (no "ECDSA", no "SHA-256"). Answers "how do I know this certificate
is real?". Remotion; narration via Kokoro-82M (Apache 2.0, CPU, offline — no API key, no credits,
no external service). Renders to `frontend/public/` and is embedded on the landing page.

## 8. Verification plan

- Node WebCrypto signs a payload → Python verifies. This is the real browser path, not a Python
  round-trip that would mask both interop hazards.
- Non-ASCII recipient name as an explicit case.
- Tamper case: mutate one field post-signature, assert rejection.
- Wrong-key case: sign with institution A's key, submit as B, assert rejection.
- Auth: assert the certificate-listing endpoint 401s without a token and cannot read across
  institutions with one.
