# TrustCert — Complete Project Overview

> A digital certificate issuance and verification platform using ECDSA cryptography, built with FastAPI + React.

---

## Table of Contents

1. [What is TrustCert?](#1-what-is-trustcert)
2. [Project Structure](#2-project-structure)
3. [Backend — File by File](#3-backend--file-by-file)
   - [main.py — API Server](#31-mainpy--api-server)
   - [crypto_engine.py — All Cryptography](#32-crypto_enginepy--all-cryptography)
   - [auth.py — JWT & Password Auth](#33-authpy--jwt--password-auth)
   - [database.py — SQLite Persistence](#34-databasepy--sqlite-persistence)
   - [domain_dns.py — DNS Verification](#35-domain_dnspy--dns-verification)
   - [pdf_generator.py — Certificate PDFs](#36-pdf_generatorpy--certificate-pdfs)
   - [qr_generator.py — QR Codes](#37-qr_generatorpy--qr-codes)
4. [Frontend — File by File](#4-frontend--file-by-file)
   - [App.tsx — Routes](#41-apptsx--routes)
   - [api.ts — API Client](#42-apits--api-client)
   - [types.ts — TypeScript Interfaces](#43-typests--typescript-interfaces)
   - [Layout.tsx — Navigation](#44-layouttsx--navigation)
   - [LandingPage.tsx — Home](#45-landingpagetsx--home)
   - [OnboardingPage.tsx — Registration](#46-onboardingpagetsx--registration)
   - [InstitutionPage.tsx — Issuer Portal](#47-institutionpagetsx--issuer-portal)
   - [VerifyPage.tsx — Public Verification](#48-verifypagetsx--public-verification)
   - [MobileWebappPage.tsx — Mobile UI](#49-mobilewebapppagetsx--mobile-ui)
   - [ScanPage.tsx — QR Scanner](#410-scanpagetsx--qr-scanner)
5. [Cryptographic Deep Dive](#5-cryptographic-deep-dive)
   - [Certificate Issuance Flow](#51-certificate-issuance-flow)
   - [Verification Flow](#52-verification-flow)
   - [Revocation Chain](#53-revocation-chain)
   - [Algorithm Summary Table](#54-algorithm-summary-table)
6. [Database Schema](#6-database-schema)
7. [API Routes Reference](#7-api-routes-reference)
8. [Environment Variables](#8-environment-variables)
9. [Build & Deployment](#9-build--deployment)
10. [Demo Data & Test Workflows](#10-demo-data--test-workflows)
11. [Security Analysis](#11-security-analysis)
12. [File Summary Table](#12-file-summary-table)

---

## 1. What is TrustCert?

TrustCert is a full-stack web application that lets **institutions** (universities, companies) issue tamper-proof digital certificates, and lets **anyone** verify those certificates publicly.

**Key ideas:**
- Every certificate is **cryptographically signed** with the institution's ECDSA private key.
- Any change to the certificate data (name, grade, etc.) breaks the SHA-256 hash and ECDSA signature, making tampering detectable.
- Certificates can be **revoked** by the issuing institution, and revocations are stored in a chained audit log.
- Verification can happen via the web UI, QR code scan, or PDF upload.

**Technology Stack:**

| Layer | Technology |
|-------|-----------|
| Backend API | FastAPI (Python 3.12) |
| Database | SQLite |
| Cryptography | ECDSA SECP256K1, SHA-256, bcrypt, PyJWT |
| Frontend | React 18 + TypeScript + Vite |
| PDF Generation | ReportLab |
| QR Code | qrcode library |
| Containerization | Docker + Docker Compose |

---

## 2. Project Structure

```
trustcert/
├── backend/
│   ├── main.py             # FastAPI app, all HTTP routes, startup logic
│   ├── auth.py             # JWT token creation/verification + bcrypt password hashing
│   ├── crypto_engine.py    # ECDSA key generation, signing, verification, SHA-256
│   ├── database.py         # SQLite schema creation + all DB query functions
│   ├── domain_dns.py       # Optional DNS TXT record verification
│   ├── pdf_generator.py    # Certificate PDF rendering (2 templates)
│   └── qr_generator.py     # QR code image generation
│
├── web/                    # React frontend (Vite)
│   ├── src/
│   │   ├── App.tsx         # Route definitions
│   │   ├── api.ts          # Centralised fetch wrapper + token storage
│   │   ├── types.ts        # TypeScript interfaces shared across pages
│   │   ├── main.tsx        # React entry point + service worker registration
│   │   ├── components/
│   │   │   └── Layout.tsx  # Shared navigation header
│   │   └── pages/
│   │       ├── LandingPage.tsx       # Home / network stats
│   │       ├── OnboardingPage.tsx    # Institution registration + first login
│   │       ├── InstitutionPage.tsx   # Issue, revoke, view certificates
│   │       ├── VerifyPage.tsx        # Public verification (manual / PDF / demo)
│   │       ├── MobileWebappPage.tsx  # Mobile-optimised verification
│   │       └── ScanPage.tsx          # Real-time camera QR scanner
│   ├── vite.config.ts      # Vite + PWA plugin config
│   └── package.json        # npm dependencies
│
├── docker/
│   ├── Dockerfile.api      # Python API container
│   ├── Dockerfile.web      # Nginx + static React build
│   └── nginx.conf          # SPA routing + gzip config
│
├── data/                   # SQLite database file at runtime
├── docker-compose.yml      # Orchestrates api + web containers
├── requirements.txt        # Python dependencies
└── start.sh                # Convenience script to launch backend
```

---

## 3. Backend — File by File

### 3.1 `main.py` — API Server

**Purpose:** Entry point for the FastAPI application. Defines all HTTP routes, request/response models, authentication middleware, and startup logic.

#### Middleware & App Setup

```python
app = FastAPI(title="TrustCert API", version="2.1.0")

# CORS — configured via TRUSTCERT_CORS_ORIGINS env variable
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

bearer_scheme = HTTPBearer(auto_error=True)
```

- **CORS** is configurable — in dev `*` (all origins), in prod locked to specific domains.
- `HTTPBearer` is used for JWT Bearer token extraction on protected routes.

#### Authentication Dependency

```python
def get_bearer_institution(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> str:
    try:
        return authn.decode_token(credentials.credentials)
    except PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
```

This is a FastAPI **dependency** — injected into any route that requires authentication. It decodes the JWT from the `Authorization: Bearer <token>` header and returns the institution's ID.

#### Pydantic Request Models

| Model | Fields | Used by |
|-------|--------|---------|
| `LoginRequest` | institution_id, password | POST /auth/login |
| `InstitutionRegisterRequest` | name, domain, portal_password (min 8) | POST /institutions/register |
| `CertificateIssueRequest` | institution_id, recipient_name, recipient_id, course, grade, valid_until (optional) | POST /certificates/issue |
| `RevokeRequest` | institution_id, cert_id, reason | POST /revoke |

#### Helper Functions

**`normalize_domain(raw: str) -> str`**
- Strips `https://`, `http://`, lowercases, removes trailing slashes/dots.
- Example: `"https://VIT.ac.in/"` → `"vit.ac.in"`
- Used during registration to prevent duplicate domains.

**`_seed_demo() -> None`**
- Runs once at first startup if the database is not seeded.
- Creates 3 demo institutions (VIT Chennai, Infosys Ltd, IIT Madras) using their domains and ECDSA keypairs.
- Issues 1 demo certificate from VIT.
- Default demo password: `trustcert-demo` (configurable via env).

#### Startup Event

```python
@app.on_event("startup")
def startup() -> None:
    db.init_db()           # Create tables (idempotent)
    if not db.is_seeded():
        _seed_demo()       # Seed only once
```

#### All API Routes

| Method | Path | Auth Required | Description |
|--------|------|:---:|-------------|
| GET | `/` | No | Health check — returns `{"status": "ok"}` |
| POST | `/auth/login` | No | Validate password → return JWT |
| GET | `/institutions` | No | List all active institutions with cert counts |
| POST | `/institutions/register` | No | Register new institution (generates ECDSA keypair) |
| GET | `/institutions/{inst_id}` | No | Get institution details (no private key) |
| POST | `/certificates/issue` | **Yes** | Issue and sign a certificate |
| GET | `/certificates/{cert_id}` | No | Fetch full certificate JSON |
| GET | `/certificates/{cert_id}/qr` | No | Return QR code as PNG image |
| GET | `/certificates/{cert_id}/pdf` | No | Return certificate as PDF |
| GET | `/certificate-templates` | No | List available PDF templates |
| GET | `/institutions/{inst_id}/certificates` | No | List all certificates for an institution |
| GET | `/verify/{cert_id}` | No | Full cryptographic verification |
| POST | `/revoke` | **Yes** | Revoke a certificate (issuer only) |
| GET | `/revocation-log` | No | List all revocation entries |
| GET | `/demo/first-cert-id` | No | Get first demo cert ID for testing |

---

### 3.2 `crypto_engine.py` — All Cryptography

**Purpose:** All cryptographic operations in one module. Handles key generation, signing, verification, hashing, HMAC, and revocation chain building.

#### `generate_keypair() -> tuple[str, str]`

Generates a new ECDSA keypair using the **SECP256K1** curve (the same curve Bitcoin uses).

```python
private_key = generate_private_key(SECP256K1(), default_backend())

private_pem = private_key.private_bytes(
    encoding=Encoding.PEM,
    format=PrivateFormat.PKCS8,         # PKCS#8 container format
    encryption_algorithm=NoEncryption() # Stored unencrypted in DB
).decode()

public_pem = private_key.public_key().public_bytes(
    encoding=Encoding.PEM,
    format=PublicFormat.SubjectPublicKeyInfo
).decode()
```

- **Returns:** `(private_pem, public_pem)` — both as PEM-encoded strings.
- **SECP256K1** provides 256-bit security equivalent. Its use is battle-tested in blockchain and PKI systems.
- The private key is stored server-side only and **never exposed** in API responses.

#### `build_canonical_payload(cert_fields: dict) -> str`

Creates a **deterministic** JSON string from certificate fields in a fixed order.

```python
ordered = {
    "cert_id":        cert_fields["cert_id"],
    "recipient_name": cert_fields["recipient_name"],
    "recipient_id":   cert_fields["recipient_id"],
    "course":         cert_fields["course"],
    "grade":          cert_fields["grade"],
    "institution":    cert_fields["institution"],
    "institution_id": cert_fields["institution_id"],
    "issued_at":      cert_fields["issued_at"],
    "valid_until":    cert_fields.get("valid_until"),
}
return json.dumps(ordered, separators=(",", ":"), sort_keys=True)
```

- **Why this matters:** SHA-256 and ECDSA both produce different outputs for different inputs, even if just whitespace changes. Using `sort_keys=True` and compact `separators` guarantees the same string is produced each time for the same data, so verification always succeeds.

#### `sha256_payload(payload: str) -> str`

```python
return hashlib.sha256(payload.encode()).hexdigest()
```

- Computes SHA-256 of the canonical JSON string.
- Returns a 64-character hex string (the payload hash stored on the certificate).
- At verification time, this hash is **recomputed** and compared to the stored hash — any difference means tampering.

#### `sign_certificate(payload_str: str, private_pem: str) -> str`

```python
private_key = load_pem_private_key(private_pem.encode(), password=None)
sig_bytes = private_key.sign(payload_str.encode(), ECDSA(hashes.SHA256()))
return base64.b64encode(sig_bytes).decode()
```

- Loads the institution's PEM private key.
- Signs the canonical payload with **ECDSA + SHA-256**.
- Returns the signature as a Base64 string (stored on the certificate).

#### `verify_signature(payload_str: str, signature_b64: str, public_pem: str) -> bool`

```python
public_key = load_pem_public_key(public_pem.encode())
sig_bytes = base64.b64decode(signature_b64)
try:
    public_key.verify(sig_bytes, payload_str.encode(), ECDSA(hashes.SHA256()))
    return True
except (InvalidSignature, Exception):
    return False
```

- Decodes the Base64 signature.
- Uses the institution's **public key** to verify the signature against the canonical payload.
- Returns `True` only if the signature is valid. Any tampering or wrong key returns `False`.

#### `compute_hmac(data: str, secret: str) -> str`

```python
return hmac.new(secret.encode(), data.encode(), hashlib.sha256).hexdigest()
```

- HMAC-SHA256 for additional data integrity checks.
- Used internally when extra message authentication is needed.

#### `verify_hmac(data: str, token: str, secret: str) -> bool`

```python
return hmac.compare_digest(compute_hmac(data, secret), token)
```

- Uses **constant-time comparison** (`compare_digest`) to prevent **timing attacks** — an attacker cannot learn anything by measuring how fast the comparison runs.

#### `generate_cert_id() -> str`

```python
return "TC-" + secrets.token_hex(8).upper()
# Example: TC-A1B2C3D4E5F6G7H8
```

- Uses `secrets.token_hex` which is **cryptographically secure** random (not `random.randint`).
- The TC prefix makes cert IDs easy to identify.

#### `generate_nonce() -> str`

```python
return secrets.token_hex(16)
```

- 32-character hex nonce. Added to revocation entries to prevent replay attacks.

#### `utc_now_iso() -> str`

- Returns current UTC timestamp in ISO 8601 format.
- Example: `"2026-04-07T15:30:45.123456+00:00"`

#### `build_revocation_entry(cert_id, reason, institution_id, private_pem) -> dict`

```python
entry = {
    "cert_id":        cert_id,
    "reason":         reason,
    "institution_id": institution_id,
    "revoked_at":     utc_now_iso(),
    "nonce":          generate_nonce(),
}
entry_str = json.dumps(entry, separators=(",", ":"), sort_keys=True)
entry["signature"] = sign_certificate(entry_str, private_pem)
return entry
```

- Creates a signed revocation record. The institution's private key proves they authorized the revocation.

#### `chain_hash(previous_hash: str, current_entry: dict) -> str`

```python
entry_str = json.dumps(current_entry, separators=(",", ":"), sort_keys=True)
combined = previous_hash + entry_str
return hashlib.sha256(combined.encode()).hexdigest()
```

- Creates a **chained hash** for the revocation audit log.
- Each revocation's hash depends on the previous one → you cannot remove or reorder revocations without breaking the chain.

---

### 3.3 `auth.py` — JWT & Password Auth

**Purpose:** Manages institution authentication — password hashing and JWT bearer tokens.

#### Constants

```python
JWT_SECRET      = os.environ.get("TRUSTCERT_JWT_SECRET", "dev-only-change-me-for-production")
JWT_ALG         = "HS256"   # HMAC-SHA256
JWT_EXPIRE_DAYS = int(os.environ.get("TRUSTCERT_JWT_EXPIRE_DAYS", "7"))
```

#### `hash_password(password: str) -> str`

```python
return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
```

- **bcrypt** automatically generates a random salt and incorporates it into the hash string.
- The same password hashed twice produces different results (because the salt is random) but `verify_password` still works.
- bcrypt is intentionally slow, making brute-force attacks impractical.

#### `verify_password(password: str, password_hash: str) -> bool`

```python
if not password_hash:
    return False
try:
    return bcrypt.checkpw(password.encode(), password_hash.encode())
except Exception:
    return False
```

- Safe against malformed hashes (try-except).
- Returns `False` if no password hash is stored.

#### `create_access_token(subject_id: str) -> str`

```python
payload = {
    "sub": subject_id,                                    # Institution ID
    "exp": datetime.utcnow() + timedelta(days=JWT_EXPIRE_DAYS)
}
return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)
```

- Creates a **JWT** (JSON Web Token) signed with HMAC-SHA256.
- The `sub` (subject) claim stores the institution ID.
- Token expires in 7 days by default.

#### `decode_token(token: str) -> str`

```python
payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
sub = payload.get("sub")
if not sub:
    raise jwt.InvalidTokenError("Missing sub claim")
return sub
```

- Decodes and validates the JWT signature.
- Raises `InvalidTokenError` if expired, malformed, or missing `sub`.
- Called by the `get_bearer_institution` dependency on every protected request.

---

### 3.4 `database.py` — SQLite Persistence

**Purpose:** All database operations. Creates the schema on startup and provides typed functions for every read/write operation.

#### Database Location

```python
_DB_PATH = os.environ.get(
    "TRUSTCERT_DB_PATH",
    os.path.join(os.path.dirname(__file__), "..", "data", "trustcert.db"),
)
```

#### `init_db() -> None`

- Creates all tables if they do not exist (idempotent — safe to call every startup).
- Calls migration functions to add columns to existing tables without breaking existing data.

#### `_migrate_institutions(conn)` and `_migrate_verifier_orgs(conn)`

- Adds columns (`active`, `verification_token`, `verification_expires`) to tables if they are missing.
- Handles upgrades from older schema versions gracefully.

#### Institution Functions

| Function | Description |
|----------|-------------|
| `register_institution(...)` | Inserts new institution with keypair + password hash |
| `get_institution(inst_id)` | Returns institution dict (strips private_key, password_hash) |
| `get_institution_by_domain(domain)` | Finds institution by normalized domain |
| `list_all_institutions()` | Returns all active institutions with cert_count |
| `is_seeded()` | Checks meta table for `demo_seeded` key |

#### Certificate Functions

| Function | Description |
|----------|-------------|
| `store_certificate(cert)` | Inserts full cert JSON |
| `get_certificate(cert_id)` | Returns cert JSON parsed to dict, or None |
| `get_all_certificates(institution_id)` | All certs for one institution, sorted by date |
| `get_first_certificate_any()` | First cert ever — used for demo |

#### Revocation Functions

| Function | Description |
|----------|-------------|
| `revoke_certificate(entry)` | Inserts signed revocation entry + updates chain tip |
| `is_revoked(cert_id)` | Quick boolean check |
| `get_revocation_log()` | All revocations in order |
| `get_revocation_chain_tip()` | Latest chain hash from meta table |

#### Verifier Organization Functions

| Function | Description |
|----------|-------------|
| `create_verifier_org(...)` | Creates a verifier org |
| `get_verifier_org(verifier_id)` | Fetch verifier by ID |
| `list_allowed_issuers(verifier_id)` | Issuer whitelist for this verifier |
| `is_issuer_allowed(verifier_id, issuer_id)` | Policy check |
| `allow_issuer(...)` / `disallow_issuer(...)` | Manage whitelist |
| `add_audit_log(...)` | Record verification attempt |

---

### 3.5 `domain_dns.py` — DNS Verification

**Purpose:** Verify that a registering institution actually controls the domain they claim (optional in the college build).

#### `domain_has_verification_txt(domain: str, token: str) -> bool`

```python
hosts = (_txt_hosts(domain))  # ["_trustcert.vit.ac.in", "vit.ac.in"]
for host in hosts:
    try:
        records = dns.resolver.resolve(host, "TXT", lifetime=10)
        for r in records:
            txt_value = r.to_text().strip('"')
            if f"trustcert-verify={token}" in txt_value:
                return True
    except (NXDOMAIN, NoAnswer, NoNameservers):
        continue
return False
```

- Checks DNS TXT records at `_trustcert.{domain}` and `{domain}` apex.
- Looks for a token in the format `trustcert-verify=<token>`.
- **Note:** In the current college project build, all institutions are registered with `preverified=True` so this check is bypassed. It exists to show how domain verification would work in production.

---

### 3.6 `pdf_generator.py` — Certificate PDFs

**Purpose:** Generate printable certificate PDFs using ReportLab, with two distinct visual templates.

#### `list_templates() -> list[dict]`

Returns metadata about available templates: `"classic"` and `"compact"`.

#### `generate_certificate_pdf(cert: dict, template_id: str = "classic") -> BytesIO`

Routes to the appropriate template function. Raises `ValueError` for unknown template IDs.

#### `_pdf_classic(cert: dict) -> BytesIO`

Generates a formal diploma-style PDF on A4:

- **Colors:** warm paper background `#faf8f4`, gold border `#c4a35a`, dark header `#0c0c0f`, blue accent `#4d4dff`
- **Layout:**
  - Header band with "TRUSTCERT" branding
  - "CERTIFICATE OF ACHIEVEMENT" title
  - Recipient name in 22pt bold
  - Course and grade in 12pt
  - Institution name, cert ID, dates
  - Decorative seal circle
  - **Embedded QR code** (42mm, right side)
  - SHA-256 hash in 7pt Courier at the bottom (wrapped at 96 chars/line)

#### `_pdf_compact(cert: dict) -> BytesIO`

Generates a minimal technical-focused PDF:

- Black/white minimal design
- Left-aligned certificate details
- SHA-256 hash in code font, prominent
- No QR code (hash is the focus)

---

### 3.7 `qr_generator.py` — QR Codes

**Purpose:** Generate QR codes that embed the full certificate verification payload.

#### `build_qr_payload(cert: dict) -> str`

```python
payload = {
    "cert_id":        cert["cert_id"],
    "recipient_name": cert["recipient_name"],
    "recipient_id":   cert["recipient_id"],
    "course":         cert["course"],
    "grade":          cert["grade"],
    "institution":    cert["institution"],
    "institution_id": cert["institution_id"],
    "issued_at":      cert["issued_at"],
    "valid_until":    cert.get("valid_until"),
    "payload_hash":   cert["payload_hash"],
    "signature":      cert["signature"],
    "verify_url":     f"{TRUSTCERT_PUBLIC_API_URL}/verify/{cert['cert_id']}",
}
return json.dumps(payload, separators=(",", ":"))
```

- The QR code contains everything needed to verify the certificate, including the full ECDSA signature and SHA-256 hash.

#### `generate_qr_image(cert: dict) -> BytesIO`

```python
qr = qrcode.QRCode(
    error_correction=qrcode.constants.ERROR_CORRECT_H,  # 30% recovery
    box_size=8,
    border=3,
)
qr.add_data(build_qr_payload(cert))
qr.make(fit=True)  # Auto-choose version (size) to fit the data
img = qr.make_image(fill_color="#0a0a0a", back_color="#ffffff")
```

- **Error correction level H** means up to 30% of the QR code can be obscured/damaged and it will still scan correctly.
- Returns a PNG image as a `BytesIO` stream.

#### `generate_qr_base64(cert: dict) -> str`

- Generates the QR image and encodes it as a Base64 string.
- This Base64 string is stored in the `json_data` of each certificate record and sent to the frontend for display.

---

## 4. Frontend — File by File

### 4.1 `App.tsx` — Routes

Defines all frontend routes using React Router:

| Path | Component | Purpose |
|------|-----------|---------|
| `/` | LandingPage | Home + network stats |
| `/onboarding` | OnboardingPage | Register new institution |
| `/portal` | InstitutionPage | Issuer dashboard |
| `/verify` | VerifyPage | Public verification |
| `/mobile` | MobileWebappPage | Mobile-optimised UI |
| `/institution` | → `/portal` | Legacy redirect |
| `/scan` | → `/mobile` | Legacy redirect |
| `/verifier` | → `/verify` | Legacy redirect |

All routes are wrapped by the `Layout` component (provides the navigation header).

---

### 4.2 `api.ts` — API Client

**Purpose:** Centralised API access — manages the base URL, Bearer token storage, and fetch wrapping.

#### Base URL Logic

```typescript
export const API_BASE =
  typeof raw === "string" && raw.trim().length > 0
    ? raw.trim().replace(/\/$/, "")   // Use VITE_API_URL if set
    : import.meta.env.DEV
      ? "/api"                         // Dev: Vite proxies /api → localhost:8000
      : "";                            // Prod: same origin
```

#### Token Management

Tokens are stored in **`sessionStorage`** (not `localStorage`) — they are cleared when the browser tab is closed:

```typescript
export const getStoredToken = (): string | null =>
  sessionStorage.getItem("trustcert_token");

export const setStoredToken = (token: string | null): void => {
  if (token) sessionStorage.setItem("trustcert_token", token);
  else sessionStorage.removeItem("trustcert_token");
};
```

#### `syncInstitutionIdFromToken() -> void`

- Recovers the institution ID from the JWT `sub` claim without making a network call.
- Manually decodes the Base64URL-encoded JWT payload (middle segment).
- Called on page load to restore the institution context from a previous session.

#### `apiFetch(path, opts?) -> Promise<Response>`

```typescript
export async function apiFetch(
  path: string,
  opts?: RequestInit & { auth?: boolean }
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts?.auth) {
    const token = getStoredToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }
  if (opts?.body) headers["Content-Type"] = "application/json";
  return fetch(`${API_BASE}${path}`, { ...opts, headers });
}
```

- When `auth: true` is passed, the Bearer token is automatically added.
- All components use this function instead of calling `fetch()` directly.

---

### 4.3 `types.ts` — TypeScript Interfaces

Three main types shared across all pages:

**`InstitutionSummary`** — used in landing page and portal:
```typescript
type InstitutionSummary = {
  id: string;
  name: string;
  domain: string;
  domain_verified: boolean;
  cert_count: number;
}
```

**`Certificate`** — full certificate object:
```typescript
type Certificate = {
  cert_id: string;
  recipient_name: string;
  recipient_id: string;
  course: string;
  grade: string;
  institution: string;
  institution_id: string;
  issued_at: string;
  valid_until?: string;
  payload_hash: string;   // SHA-256 hex (64 chars)
  signature: string;      // ECDSA Base64
  qr_base64: string;      // PNG as Base64
}
```

**`VerifyResult`** — what the verification endpoint returns:
```typescript
type VerifyResult = {
  valid: boolean;
  status: string;           // "VERIFIED" | "TAMPERED" | "REVOKED" | "NOT_FOUND" | ...
  message: string;
  // Present on success:
  cert_id?: string;
  recipient_name?: string;
  course?: string;
  grade?: string;
  institution?: string;
  domain_verified?: boolean;
  payload_hash?: string;
  recomputed_hash?: string;
  hash_matches?: boolean;
  signature_valid?: boolean;
  public_key_used?: string;
  // ...other fields
}
```

---

### 4.4 `Layout.tsx` — Navigation

- Renders the top navigation bar on all pages.
- Links: TrustCert (home), Register issuer, Issuer portal, Verify, Mobile webapp.
- Toggle button to hide the header (preference stored in `localStorage`).
- Responsive hamburger menu for small screens.

---

### 4.5 `LandingPage.tsx` — Home

- Hero section with headline and CTA buttons.
- **Network Status sidebar:** fetches `GET /institutions` and shows live counts of:
  - Total issuers onboarded
  - Verified issuers
  - Total certificates issued
- Feature grid explaining the three main workflows (onboarding, portal, verification).

---

### 4.6 `OnboardingPage.tsx` — Registration

Two-step form:

**Step 1 — Create Issuer:**
- Fields: institution name, domain, password (min 8 chars).
- `POST /institutions/register` → backend generates ECDSA keypair + registers.
- Shows the newly created institution ID.
- Pre-fills Step 2 login form.

**Step 2 — Sign In:**
- Fields: institution ID, password.
- `POST /auth/login` → receives JWT.
- Stores JWT and institution ID in `sessionStorage`.

---

### 4.7 `InstitutionPage.tsx` — Issuer Portal

The main dashboard for institutions. ~430 lines.

**Layout:** Two-column — sidebar (account info) + main area.

**Sidebar:** Shows login form if not authenticated, or issuer name + sign-out button if logged in.

**Issue Certificate Form:**
- Recipient name, recipient ID, certificate title/course, grade/score, optional valid-until date.
- `POST /certificates/issue` with JWT Bearer token.
- On success: clears form, refreshes certificate list, shows success toast.

**Certificate Grid:** Shows all issued certificates as cards with:
- Recipient name, course, grade
- Certificate ID and issue date
- SHA-256 payload hash (full, monospace)
- Buttons: View QR code, Download Classic PDF, Download Compact PDF, Revoke

**QR Modal:** Shows the QR code image in a popup — scannable to verify.

**Revoke Flow:** Confirmation dialog → reason prompt → `POST /revoke` with Bearer token.

---

### 4.8 `VerifyPage.tsx` — Public Verification

~480 lines. Supports multiple input methods for verification.

**Input Methods:**

1. **Manual entry:** Type/paste a certificate ID.

2. **File upload (PDF or image):**
   - For images: decodes QR using the `jsQR` library.
   - For PDFs: renders pages to canvas at multiple scales using `pdfjs-dist`, then decodes QR. Falls back to regex text search for the `TC-XXXXXXXXXXXXXXXX` pattern.

3. **Demo buttons:** Quick-access to verify the demo cert, simulate tampering, or simulate revocation.

**Verification Result Display:**

- **VERIFIED (green):** Full details table — recipient, course, grade, institution, dates, cert ID. Two info cards showing:
  - Cryptographic checks (hash match ✓, signature ✓, not revoked ✓)
  - Hash comparison (stored vs. recomputed, byte-for-byte)
  - Institution public key
- **TAMPERED (red):** Which checks failed, hash comparison showing mismatch.
- **REVOKED (red):** Revocation message.
- **NOT_FOUND (red):** Certificate not in database.

---

### 4.9 `MobileWebappPage.tsx` — Mobile UI

Mobile-optimised verification with two tabs:

**Scan QR tab:** Delegates to `ScanPage` component.

**Upload tab:** File picker for image/PDF → extracts cert ID → verifies → shows compact result card.

---

### 4.10 `ScanPage.tsx` — QR Scanner

Real-time camera-based QR scanning. ~245 lines.

**Camera Setup:**
```typescript
const stream = await navigator.mediaDevices.getUserMedia({
  video: {
    facingMode: "environment",  // Rear camera on mobile
    width: { ideal: 640 },
    height: { ideal: 640 },
  },
});
```

**Scan Loop:**
- Uses `requestAnimationFrame` to continuously process video frames.
- Each frame is drawn to a hidden canvas, then `ImageData` is extracted.
- `jsQR` decodes the image data — if a QR is found, scanning stops and verification begins.

**QR Payload Parsing:**
- Tries to parse the QR content as JSON (looking for `cert_id` field).
- Falls back to using the raw string as a cert ID if JSON parsing fails.

**Manual Entry Fallback:** Text input in case camera is unavailable.

**Result Card:** Shows status, message, and if valid — all certificate details in a field grid.

---

## 5. Cryptographic Deep Dive

### 5.1 Certificate Issuance Flow

```
Institution submits form:
  { recipient_name, recipient_id, course, grade, valid_until }
           │
           ▼
[1] Generate cert_id
    cert_id = "TC-" + secrets.token_hex(8).upper()
    Example: TC-A1B2C3D4E5F6G7H8
           │
           ▼
[2] Build canonical payload (fixed field order, compact JSON)
    payload = {
      "cert_id":        "TC-A1B2C3D4E5F6G7H8",
      "recipient_name": "Jane Smith",
      "recipient_id":   "2023001",
      "course":         "B.Tech Computer Science",
      "grade":          "8.9 CGPA",
      "institution":    "VIT Chennai",
      "institution_id": "INST-VIT",
      "issued_at":      "2026-04-07T10:30:45.123456+00:00",
      "valid_until":    "2029-12-31T00:00:00+00:00"
    }
    payload_str = '{"cert_id":"TC-...","course":"B.Tech...", ...}'
           │
           ▼
[3] Compute SHA-256 hash
    payload_hash = SHA256(payload_str)
    = "a3f9c2b7e1d408471c9a2b3e4f506172839405b6c7d8e9f0a1b2c3d4e5f60718"
           │
           ▼
[4] Sign with ECDSA private key
    signature_bytes = ECDSA_sign(payload_str, institution_private_key)
    signature = base64_encode(signature_bytes)
    = "MEYCIQDxZa9B..."
           │
           ▼
[5] Generate QR code with full payload
    qr_payload = { cert_id, all fields, payload_hash, signature, verify_url }
    qr_base64 = PNG_to_base64(QRCode(qr_payload, error_correction=H))
           │
           ▼
[6] Store in database
    INSERT INTO certificates (cert_id, institution_id, json_data)
    json_data contains all fields including payload_hash, signature, qr_base64
           │
           ▼
Return to frontend: cert_id, payload_hash, signature, qr_base64
```

---

### 5.2 Verification Flow

```
User requests: GET /verify/TC-A1B2C3D4E5F6G7H8
           │
           ▼
[1] Fetch certificate from database
    cert = DB.get_certificate("TC-A1B2C3D4E5F6G7H8")
    if not cert → return { valid: false, status: "NOT_FOUND" }
           │
           ▼
[2] Check revocation list
    if DB.is_revoked("TC-A1B2C3D4E5F6G7H8"):
        → return { valid: false, status: "REVOKED" }
           │
           ▼
[3] Verify issuer is still active
    issuer = DB.get_institution(cert["institution_id"])
    if not issuer or not issuer["active"]:
        → return { valid: false, status: "ISSUER_SUSPENDED" }
           │
           ▼
[4] Recompute SHA-256 hash
    rebuilt_payload = build_canonical_payload(cert)   ← same function as issuance
    recomputed_hash = SHA256(rebuilt_payload)
    hash_matches = (recomputed_hash == cert["payload_hash"])
    if not hash_matches:
        → return { valid: false, status: "TAMPERED", hash_matches: false }
           │
           ▼
[5] Verify ECDSA signature
    sig_valid = ECDSA_verify(rebuilt_payload, cert["signature"], issuer["public_key"])
    if not sig_valid:
        → return { valid: false, status: "TAMPERED", signature_valid: false }
           │
           ▼
[6] All checks passed
    → return {
        valid: true,
        status: "VERIFIED",
        hash_matches: true,
        signature_valid: true,
        payload_hash: cert["payload_hash"],
        recomputed_hash: recomputed_hash,
        public_key_used: issuer["public_key"],
        ... all certificate fields ...
      }
```

**What each check catches:**

| Check | What it detects |
|-------|----------------|
| Exists in DB | Certificate was never issued by this system |
| Not revoked | Issuer has explicitly invalidated it |
| Issuer active | Issuing institution account has been suspended |
| Hash matches | Any change to any field (name, grade, course, etc.) |
| Signature valid | Certificate was not issued by the claimed institution |

---

### 5.3 Revocation Chain

Each revocation entry is individually **signed** by the institution and **chained** to all previous revocations:

```
Revocation Entry:
{
  "cert_id":        "TC-A1B2C3D4E5F6G7H8",
  "reason":         "Student record corrected",
  "institution_id": "INST-VIT",
  "revoked_at":     "2026-04-07T15:45:30.123456+00:00",
  "nonce":          "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4"   ← prevents replay
}

entry_str = json.dumps(entry, separators=(",", ":"), sort_keys=True)
entry["signature"] = ECDSA_sign(entry_str, institution_private_key)

chain_tip = DB.get_revocation_chain_tip()   ← hash of all previous revocations
entry["chain_hash"] = SHA256(chain_tip + json.dumps(entry))

DB.store_revocation(entry)
DB.update_chain_tip(entry["chain_hash"])
```

**Why chaining matters:** If someone deletes a revocation record from the database, the chain hash of all subsequent entries becomes invalid. The chain can be verified independently to prove no records were removed.

---

### 5.4 Algorithm Summary Table

| Purpose | Algorithm | Why |
|---------|-----------|-----|
| Key generation | ECDSA SECP256K1 | 256-bit security, compact keys, Bitcoin-proven |
| Digital signature | ECDSA with SHA-256 | Asymmetric — verify with public key only |
| Integrity hash | SHA-256 | Collision-resistant, detects any data change |
| Password hashing | bcrypt | Salted, memory-hard, resistant to brute force |
| Session tokens | JWT HS256 | Stateless auth, signed with server secret |
| QR error correction | Reed-Solomon Level H | 30% damage recovery |
| Revocation audit | SHA-256 chaining | Append-only, tamper-evident log |
| HMAC | HMAC-SHA256 | Message authentication with constant-time compare |
| Random generation | `secrets.token_hex` | Cryptographically secure random (not `random`) |

---

## 6. Database Schema

### `meta` — System key-value store

```sql
CREATE TABLE meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
-- Entries: ("demo_seeded", "1"), ("revocation_chain_tip", "<sha256 hex>")
```

### `institutions` — Issuer registry

```sql
CREATE TABLE institutions (
    id                   TEXT PRIMARY KEY,    -- e.g. INST-VIT
    name                 TEXT NOT NULL,       -- VIT Chennai
    domain               TEXT NOT NULL,       -- vit.ac.in
    public_key           TEXT NOT NULL,       -- PEM ECDSA public key
    private_key          TEXT NOT NULL,       -- PEM ECDSA private key (NEVER sent to frontend)
    registered_at        TEXT NOT NULL,       -- ISO 8601 timestamp
    domain_verified      INTEGER DEFAULT 0,   -- 0=no, 1=yes
    password_hash        TEXT DEFAULT '',     -- bcrypt hash
    active               INTEGER DEFAULT 1,   -- 0=suspended, 1=active
    verification_token   TEXT,               -- DNS verification token (optional)
    verification_expires TEXT               -- Expiry of above token
);
CREATE UNIQUE INDEX idx_inst_domain ON institutions(domain);
```

### `certificates` — Issued credentials

```sql
CREATE TABLE certificates (
    cert_id        TEXT PRIMARY KEY,   -- TC-XXXXXXXXXXXXXXXX
    institution_id TEXT NOT NULL,      -- FK → institutions(id)
    json_data      TEXT NOT NULL       -- Full certificate JSON (see below)
);
CREATE INDEX idx_cert_inst ON certificates(institution_id);
```

The `json_data` field stores the entire certificate as JSON:

```json
{
  "cert_id":        "TC-A1B2C3D4E5F6G7H8",
  "recipient_name": "Jane Smith",
  "recipient_id":   "2023001",
  "course":         "B.Tech Computer Science",
  "grade":          "8.9 CGPA",
  "institution":    "VIT Chennai",
  "institution_id": "INST-VIT",
  "issued_at":      "2026-04-07T10:30:45.123456+00:00",
  "valid_until":    "2029-12-31T00:00:00+00:00",
  "payload_hash":   "a3f9c2b7...(64 hex chars)",
  "signature":      "MEYCIQDxZa9B...(base64 ECDSA signature)",
  "qr_base64":      "iVBORw0KGgoAAAA...(base64 PNG)"
}
```

### `revocations` — Revoked certificates

```sql
CREATE TABLE revocations (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    cert_id    TEXT NOT NULL UNIQUE,   -- TC-... (unique: can only revoke once)
    entry_json TEXT NOT NULL           -- Signed + chained revocation entry
);
```

### `verifier_orgs` — Third-party verifier organizations

```sql
CREATE TABLE verifier_orgs (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    domain        TEXT NOT NULL,
    password_hash TEXT DEFAULT '',
    created_at    TEXT NOT NULL,
    active        INTEGER DEFAULT 1
);
```

### `verifier_allowed_issuers` — Verifier issuer whitelist

```sql
CREATE TABLE verifier_allowed_issuers (
    verifier_id TEXT NOT NULL,   -- FK → verifier_orgs(id)
    issuer_id   TEXT NOT NULL,   -- FK → institutions(id)
    added_at    TEXT NOT NULL,
    added_by    TEXT NOT NULL,
    PRIMARY KEY (verifier_id, issuer_id)
);
```

### `verification_audit_log` — Verification attempts

```sql
CREATE TABLE verification_audit_log (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    verifier_id   TEXT NOT NULL,
    cert_id       TEXT NOT NULL,
    decision      TEXT NOT NULL,      -- "ALLOWED_VERIFIED", "NOT_ALLOWED", etc.
    created_at    TEXT NOT NULL,
    metadata_json TEXT DEFAULT '{}'
);
```

---

## 7. API Routes Reference

### Public Routes (No Auth)

**`GET /`**
- Health check.
- Response: `{"status": "ok", "version": "2.1.0"}`

**`POST /auth/login`**
- Body: `{"institution_id": "INST-VIT", "password": "trustcert-demo"}`
- Response: `{"access_token": "eyJ...", "token_type": "bearer"}`
- Error: 401 if credentials invalid.

**`GET /institutions`**
- Returns list of all active institutions with cert counts.
- Response: `[{"id": "INST-VIT", "name": "VIT Chennai", "domain": "vit.ac.in", "domain_verified": true, "cert_count": 3}]`

**`POST /institutions/register`**
- Body: `{"name": "My College", "domain": "mycollege.edu", "portal_password": "securepass123"}`
- Generates ECDSA keypair, creates institution.
- Response: `{"institution_id": "INST-...", "name": "...", "domain": "...", ...}`

**`GET /institutions/{inst_id}`**
- Response: institution details (no private key, no password hash).

**`GET /verify/{cert_id}`**
- Full cryptographic verification.
- Response: `VerifyResult` (see types above).

**`GET /certificates/{cert_id}`**
- Returns full certificate JSON.

**`GET /certificates/{cert_id}/qr`**
- Returns PNG image (Content-Type: image/png).

**`GET /certificates/{cert_id}/pdf?template=classic`**
- Returns PDF file (Content-Type: application/pdf).

**`GET /revocation-log`**
- Returns all revocation entries.

**`GET /demo/first-cert-id`**
- Returns `{"cert_id": "TC-..."}` for the first seeded demo certificate.

### Protected Routes (Bearer Token Required)

**`POST /certificates/issue`**
- Header: `Authorization: Bearer <jwt>`
- Body: `{"institution_id": "INST-VIT", "recipient_name": "Jane Smith", "recipient_id": "2023001", "course": "B.Tech CS", "grade": "8.9 CGPA", "valid_until": "2029-12-31"}`
- Response: Full certificate JSON with `payload_hash`, `signature`, `qr_base64`.

**`POST /revoke`**
- Header: `Authorization: Bearer <jwt>`
- Body: `{"institution_id": "INST-VIT", "cert_id": "TC-...", "reason": "..."}`
- Response: `{"revoked": true, "cert_id": "TC-..."}`

---

## 8. Environment Variables

### Backend

| Variable | Default | Purpose |
|----------|---------|---------|
| `TRUSTCERT_DB_PATH` | `../data/trustcert.db` | SQLite file path |
| `TRUSTCERT_CORS_ORIGINS` | `*` | Comma-separated allowed origins |
| `TRUSTCERT_PUBLIC_API_URL` | `http://localhost:8000` | Public URL embedded in QR codes |
| `TRUSTCERT_JWT_SECRET` | `dev-only-change-me-for-production` | JWT signing secret |
| `TRUSTCERT_JWT_EXPIRE_DAYS` | `7` | JWT expiry in days |
| `TRUSTCERT_DEMO_PASSWORD` | `trustcert-demo` | Password for seeded demo institutions |
| `TRUSTCERT_ADMIN_KEY` | (unset) | Admin API key (disables admin API if unset) |

### Frontend

| Variable | Default | Purpose |
|----------|---------|---------|
| `VITE_API_URL` | (auto) | Backend URL for the web UI |
| `VITE_DEMO_PASSWORD` | `trustcert-demo` | Hint shown on portal login |

---

## 9. Build & Deployment

### Local Development

```bash
# Backend
cd trustcert
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
./start.sh
# API docs: http://localhost:8000/docs

# Frontend (separate terminal)
cd web
npm install
npm run dev
# UI: http://localhost:5173
```

The Vite dev server proxies `/api` → `http://127.0.0.1:8000`, so the frontend and backend can run on different ports without CORS issues.

### Docker Deployment

```bash
docker compose up --build
# API: http://localhost:8000
# Web: http://localhost:8080
```

**`Dockerfile.api`:**
- Base image: `python:3.12-slim`
- Installs `requirements.txt`
- Runs: `uvicorn main:app --host 0.0.0.0 --port 8000`

**`Dockerfile.web`:**
- Build stage (`node:20-alpine`): `npm ci && npm run build` → outputs `dist/`
- Runtime stage (`nginx:alpine`): serves `dist/` as static files on port 80.

**`nginx.conf`:**
- SPA routing: `try_files $uri $uri/ /index.html` — sends all unmatched paths to React for client-side routing.
- gzip compression enabled for CSS, JS, JSON, SVG.

---

## 10. Demo Data & Test Workflows

### Seeded Demo Institutions

On first startup, three institutions are automatically created:

| ID | Name | Domain | Password |
|----|------|--------|----------|
| INST-VIT | VIT Chennai | vit.ac.in | trustcert-demo |
| INST-INFY | Infosys Ltd | infosys.com | trustcert-demo |
| INST-IITM | IIT Madras | iitm.ac.in | trustcert-demo |

One demo certificate is issued from VIT — its ID is available at `GET /demo/first-cert-id`.

### Test Workflow 1: Issue and Verify

1. Go to `/onboarding` → register a new institution.
2. Go to `/portal` → sign in.
3. Fill the issue form → click "Sign & Issue".
4. Note the certificate ID from the certificate card.
5. Go to `/verify` → paste the cert ID → click Verify.
6. Expected: green "VERIFIED" result with all cryptographic checks passing.

### Test Workflow 2: Revoke a Certificate

1. From `/portal`, click "Revoke" on any certificate.
2. Enter a reason → confirm.
3. Go to `/verify` → verify the same cert ID.
4. Expected: red "REVOKED" status.

### Test Workflow 3: QR Scan

1. Issue a certificate in `/portal`.
2. Click "View QR" → a QR code modal appears.
3. Go to `/mobile` → "Scan QR" tab.
4. Point the camera at the QR code.
5. Expected: auto-verifies and shows "VERIFIED".

### Test Workflow 4: PDF Upload Verification

1. Issue a certificate → click "Diploma PDF" to download.
2. Go to `/mobile` → "Upload" tab.
3. Upload the PDF.
4. Expected: cert ID is extracted from the embedded QR, verified, and displayed.

### Test Workflow 5: Tampering Detection

1. Go to `/verify` → click "Simulate tampered" demo button.
2. Expected: red "TAMPERED" result showing which checks failed (hash mismatch, signature invalid).

---

## 11. Security Analysis

### Strengths

- **ECDSA SECP256K1:** Asymmetric cryptography — only the private key (held by the server) can create valid signatures. Anyone with the public key can verify.
- **SHA-256 integrity:** Any single-character change to recipient name, grade, course, or any other field produces a completely different hash → tampering is immediately detected.
- **bcrypt passwords:** Salted and slow — brute force is impractical.
- **Constant-time HMAC comparison:** Prevents timing-based side-channel attacks.
- **Revocation chain:** Tamper-evident log — you cannot silently unrevoke a certificate.
- **Cryptographically secure random:** `secrets.token_hex` (not `random`) for cert IDs and nonces.
- **JWT expiry:** Tokens expire in 7 days — stolen tokens have limited lifetime.
- **Session storage for tokens:** Tokens clear on tab close — reduces exposure on shared computers.

### Limitations (College Project Context)

- **No TLS enforcement:** HTTPS must be added via a reverse proxy (Nginx/Caddy) for production.
- **No rate limiting:** Public endpoints can be hit without throttling.
- **Private keys in database:** In a production PKI, private keys would be stored in an HSM or key vault — not the same database as the rest of the data.
- **No key rotation mechanism:** Once a keypair is generated, it cannot be rotated.
- **DNS domain verification bypassed:** `preverified=True` during registration skips the DNS check.
- **Single-server SQLite:** No replication, no backup strategy, limited concurrency.
- **Admin API protection:** Protected only by a single env-var key, not RBAC.

---

## 12. File Summary Table

| File | Lines | Purpose |
|------|------:|---------|
| `backend/main.py` | 419 | FastAPI app — all HTTP routes + startup |
| `backend/auth.py` | 40 | JWT creation/decode + bcrypt password hashing |
| `backend/crypto_engine.py` | 117 | ECDSA keypair, sign, verify, SHA-256, HMAC, cert IDs |
| `backend/database.py` | 450 | SQLite schema + every DB read/write function |
| `backend/domain_dns.py` | 39 | DNS TXT record verification for domain ownership |
| `backend/pdf_generator.py` | 220 | ReportLab PDF rendering — classic + compact templates |
| `backend/qr_generator.py` | 52 | QR code image generation + base64 encoding |
| `web/src/App.tsx` | 24 | React Router route definitions |
| `web/src/api.ts` | 65 | API base URL, token storage, fetch wrapper |
| `web/src/types.ts` | 43 | TypeScript interfaces for Certificate, VerifyResult, etc. |
| `web/src/main.tsx` | 16 | React entry point + PWA service worker |
| `web/src/components/Layout.tsx` | 80 | Navigation header + hide toggle |
| `web/src/pages/LandingPage.tsx` | 102 | Home page + live network stats |
| `web/src/pages/OnboardingPage.tsx` | 222 | Institution registration + first login |
| `web/src/pages/InstitutionPage.tsx` | 430 | Issuer dashboard — issue, revoke, view certs |
| `web/src/pages/VerifyPage.tsx` | 480 | Public verification — manual, PDF, demo |
| `web/src/pages/MobileWebappPage.tsx` | 298 | Mobile-optimised verification UI |
| `web/src/pages/ScanPage.tsx` | 245 | Real-time camera QR scanner |
| `docker/Dockerfile.api` | 12 | Python API container definition |
| `docker/Dockerfile.web` | 14 | Nginx + React build container |
| `docker/nginx.conf` | 13 | SPA routing + gzip config |

---

*Generated for examiner presentation — TrustCert v2.1.0*
