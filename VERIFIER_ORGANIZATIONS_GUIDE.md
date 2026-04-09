# Verifier Organizations Guide

## What Are Verifier Organizations?

**Verifier Organizations** are new entities in TrustCert that act as **employers, academic institutions, or credential reviewers** who need to verify certificates from specific trusted issuers only.

### The Problem They Solve

**Before Verifier Orgs:**
- Anyone could verify any certificate from any issuer
- No way for an organization to enforce a whitelist of trusted issuers
- No centralized control over which institutions are accepted

**With Verifier Orgs:**
- A company/institution can create a verifier account
- They control which issuers they trust (whitelist)
- When verifying, they only accept certs from whitelisted issuers
- If an issuer isn't whitelisted, the cert shows as `NOT_ALLOWED`

---

## Key Concepts

### 1. **Verifier ID** 
A unique identifier for a verifier organization (e.g., `VER-ACME-CORP`). Created by an admin.

### 2. **Issuer Whitelist**
A list of issuers (institutions) that the verifier trusts. For example:
- VerifierCo might whitelist: `INST-VIT`, `INST-IITM`
- VerifierCo will **reject** certificates from `INST-INFY` (not whitelisted)

### 3. **Policy Verification**
When a verifier verifies a certificate "under policy", it checks:
1. ✓ Is the certificate signature valid? (cryptographic check)
2. ✓ Is the issuer whitelisted? (policy check)

If either fails, the cert shows as either `INVALID` or `NOT_ALLOWED`.

---

## Workflow: How to Set Up & Use Verifier Orgs

### Step 1: Set Admin Key (One-time Setup)

The admin key is a secret that enables admin-only operations. Set it before starting the backend:

```bash
export TRUSTCERT_ADMIN_KEY='adminkey'
./start.sh
```

Or in Docker:
```yaml
environment:
  TRUSTCERT_ADMIN_KEY: adminkey
```

**⚠️ Important:** Without this, admin endpoints are disabled (return 503 error).

### Step 2: Create a Verifier Organization

Use the **admin endpoint** to create a verifier account:

```bash
curl -s -X POST http://127.0.0.1:8000/admin/verifiers/create \
  -H "Content-Type: application/json" \
  -H "X-Admin-Key: adminkey" \
  -d '{
    "name": "VerifierCo",
    "domain": "verifierco.com",
    "verifier_password": "password1234"
  }'
```

**Response:**
```json
{
  "verifier_id": "VER-VERIFIERCO",
  "name": "VerifierCo",
  "domain": "verifierco.com",
  "message": "Verifier organization created successfully"
}
```

**Save the `verifier_id`** — you'll need it to log in!

---

### Step 3: Log In to Verifier Portal (`/verifier`)

1. Open http://localhost:5173/verifier in your browser
2. Enter:
   - **Verifier ID:** `VER-VERIFIERCO`
   - **Password:** `password1234` (from step 2)
3. Click "Sign In"
4. Receive a JWT token (stored in localStorage)

---

### Step 4: Whitelist Issuers

Once logged in, you'll see a form to add trusted issuers. Add them via the UI or API:

**Via UI:**
1. Click "Add Issuer"
2. Select from list of available issuers (e.g., `INST-VIT`)
3. Click "Whitelist"

**Via API:**
```bash
# Get JWT token first (from login)
JWT="eyJhbGc..."

# Add issuer to whitelist
curl -s -X POST http://127.0.0.1:8000/verifier/issuers/INST-VIT \
  -H "Authorization: Bearer $JWT"

# Response: { "success": true, "issuer_id": "INST-VIT" }
```

**View current whitelist:**
```bash
curl -s -X GET http://127.0.0.1:8000/verifier/issuers \
  -H "Authorization: Bearer $JWT"

# Response: { "issuers": ["INST-VIT"] }
```

**Remove issuer from whitelist:**
```bash
curl -s -X DELETE http://127.0.0.1:8000/verifier/issuers/INST-VIT \
  -H "Authorization: Bearer $JWT"
```

---

### Step 5: Verify Certificates Under Policy

Once you've whitelisted issuers, verify certificates using policy verification:

**Via API:**
```bash
curl -s -X GET http://127.0.0.1:8000/verifier/verify/TC-12345 \
  -H "Authorization: Bearer $JWT"
```

**Possible Responses:**

**✓ ALLOWED_VERIFIED** (issuer whitelisted + signature valid)
```json
{
  "valid": true,
  "status": "ALLOWED_VERIFIED",
  "message": "Certificate is valid and issuer is approved",
  "cert_id": "TC-12345",
  "recipient_name": "John Doe",
  "institution_id": "INST-VIT",
  "signature_valid": true,
  "issuer_whitelisted": true
}
```

**✗ NOT_ALLOWED** (issuer NOT whitelisted)
```json
{
  "valid": false,
  "status": "NOT_ALLOWED",
  "message": "Certificate issuer (INST-INFY) is not in your whitelist",
  "cert_id": "TC-12345",
  "institution_id": "INST-INFY",
  "issuer_whitelisted": false
}
```

**✗ INVALID** (signature verification failed)
```json
{
  "valid": false,
  "status": "INVALID",
  "message": "Certificate signature verification failed",
  "cert_id": "TC-12345",
  "signature_valid": false
}
```

---

## Complete Example Walkthrough

### Scenario: HR Company Verifies Resumes

**Setup:**
```bash
# Step 1: Set admin key
export TRUSTCERT_ADMIN_KEY='secret123'
./start.sh

# Step 2: Create verifier org for HR company
curl -X POST http://127.0.0.1:8000/admin/verifiers/create \
  -H "Content-Type: application/json" \
  -H "X-Admin-Key: secret123" \
  -d '{
    "name": "HR Verify Inc",
    "domain": "hrverify.com",
    "verifier_password": "hrpass456"
  }'
# Returns: verifier_id = VER-HR-VERIFY

# Step 3: HR login
curl -X POST http://127.0.0.1:8000/verifier/auth/login \
  -d '{"verifier_id":"VER-HR-VERIFY","password":"hrpass456"}'
# Returns: access_token = "eyJhbGc..."
```

**Managing Whitelist:**
```bash
JWT="eyJhbGc..."

# HR company only trusts VIT and IITM (not Infosys)
curl -X POST http://127.0.0.1:8000/verifier/issuers/INST-VIT \
  -H "Authorization: Bearer $JWT"

curl -X POST http://127.0.0.1:8000/verifier/issuers/INST-IITM \
  -H "Authorization: Bearer $JWT"

# Check whitelist
curl http://127.0.0.1:8000/verifier/issuers \
  -H "Authorization: Bearer $JWT"
# Returns: { "issuers": ["INST-VIT", "INST-IITM"] }
```

**Verifying Job Applicant Certs:**
```bash
JWT="eyJhbGc..."

# Applicant 1: Has VIT degree (TC-99999)
curl http://127.0.0.1:8000/verifier/verify/TC-99999 \
  -H "Authorization: Bearer $JWT"
# Returns: { "status": "ALLOWED_VERIFIED" } ✓ Accepted

# Applicant 2: Has Infosys cert (TC-88888)
curl http://127.0.0.1:8000/verifier/verify/TC-88888 \
  -H "Authorization: Bearer $JWT"
# Returns: { "status": "NOT_ALLOWED" } ✗ Rejected (not whitelisted)
```

---

## Database Schema: Verifier Tables

### New Tables Added

**`verifier_orgs`** — Stores verifier organizations
```sql
CREATE TABLE verifier_orgs (
  verifier_id TEXT PRIMARY KEY,           -- e.g., VER-ACME-CORP
  name TEXT NOT NULL,                      -- e.g., Acme Corporation
  domain TEXT NOT NULL,                    -- e.g., acme.com
  password_hash TEXT NOT NULL,             -- Bcrypt hash
  active BOOLEAN DEFAULT 1,                -- Can deactivate verifiers
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
)
```

**`verifier_allowed_issuers`** — Whitelist mapping
```sql
CREATE TABLE verifier_allowed_issuers (
  verifier_id TEXT NOT NULL,               -- FK to verifier_orgs
  issuer_id TEXT NOT NULL,                 -- FK to institutions
  whitelisted_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (verifier_id, issuer_id)
)
```

**Example Data:**
```
verifier_orgs:
- VER-ACME-CORP | Acme Inc | acme.com
- VER-HR-VERIFY | HR Verify Inc | hrverify.com

verifier_allowed_issuers:
- VER-ACME-CORP | INST-VIT
- VER-ACME-CORP | INST-IITM
- VER-HR-VERIFY | INST-VIT
```

---

## API Endpoints: Verifier Org Related

### Authentication

#### `POST /verifier/auth/login`
**Create:** Log in as a verifier organization

**Request:**
```json
{
  "verifier_id": "VER-ACME-CORP",
  "password": "verifierpassword"
}
```

**Response:**
```json
{
  "access_token": "eyJhbGc...",
  "token_type": "bearer"
}
```

---

### Whitelist Management (Requires Verifier JWT)

#### `GET /verifier/issuers`
**Description:** List all whitelisted issuers for this verifier

**Response:**
```json
{
  "issuers": [
    {
      "id": "INST-VIT",
      "name": "VIT",
      "domain": "vit.ac.in",
      "whitelisted_at": "2024-01-15T10:30:00Z"
    },
    {
      "id": "INST-IITM",
      "name": "IIT Madras",
      "domain": "iitm.ac.in",
      "whitelisted_at": "2024-01-16T14:00:00Z"
    }
  ]
}
```

#### `POST /verifier/issuers/{issuer_id}`
**Description:** Add issuer to whitelist

**Request:** (no body required)

**Response:**
```json
{
  "success": true,
  "issuer_id": "INST-VIT",
  "message": "Issuer added to whitelist"
}
```

**Errors:**
- `404` — Issuer doesn't exist
- `400` — Issuer already whitelisted

#### `DELETE /verifier/issuers/{issuer_id}`
**Description:** Remove issuer from whitelist

**Response:**
```json
{
  "success": true,
  "issuer_id": "INST-VIT",
  "message": "Issuer removed from whitelist"
}
```

**Errors:**
- `404` — Issuer not in whitelist

---

### Policy Verification (Requires Verifier JWT)

#### `GET /verifier/verify/{cert_id}`
**Description:** Verify certificate under verifier's policy (whitelist + cryptography)

**Response (Valid & Whitelisted):**
```json
{
  "valid": true,
  "status": "ALLOWED_VERIFIED",
  "cert_id": "TC-12345",
  "recipient_name": "John Doe",
  "institution_id": "INST-VIT",
  "institution": "VIT",
  "issued_at": "2024-01-15T10:30:00Z",
  "signature_valid": true,
  "issuer_whitelisted": true,
  "message": "Certificate is valid and issuer is approved"
}
```

**Response (Valid but NOT Whitelisted):**
```json
{
  "valid": false,
  "status": "NOT_ALLOWED",
  "cert_id": "TC-12345",
  "institution_id": "INST-INFY",
  "issuer_whitelisted": false,
  "message": "Certificate issuer (INST-INFY) is not in your whitelist"
}
```

**Response (Invalid Signature):**
```json
{
  "valid": false,
  "status": "INVALID",
  "cert_id": "TC-12345",
  "signature_valid": false,
  "message": "Certificate signature verification failed"
}
```

---

### Admin Endpoint

#### `POST /admin/verifiers/create`
**Description:** Create a new verifier organization (admin only)

**Headers:**
```
X-Admin-Key: your-admin-secret
```

**Request:**
```json
{
  "name": "Acme Corporation",
  "domain": "acme.com",
  "verifier_password": "securepassword123"
}
```

**Response:**
```json
{
  "verifier_id": "VER-ACME-CORP",
  "name": "Acme Corporation",
  "domain": "acme.com",
  "message": "Verifier organization created successfully"
}
```

**Errors:**
- `403` — Invalid/missing X-Admin-Key
- `503` — Admin API disabled (TRUSTCERT_ADMIN_KEY not set)
- `409` — Verifier already exists

---

## Frontend: Verifier Portal (`/verifier`)

### Features

1. **Login Screen**
   - Enter Verifier ID (e.g., `VER-ACME-CORP`)
   - Enter Password
   - Sign in → JWT stored in localStorage

2. **Dashboard**
   - Show current whitelist
   - Add/remove issuers button

3. **Whitelist Management**
   - List available issuers to whitelist
   - Click "Add" to whitelist
   - Click "Remove" to remove from whitelist

4. **Verify Certificate** (optional)
   - Enter cert ID manually
   - Verify under policy
   - Show `ALLOWED_VERIFIED` or `NOT_ALLOWED` result

---

## Security Considerations

### Private Keys
- Each verifier does NOT have cryptographic keys
- Verification uses the issuer's public key (stored in certificate)
- Verifier only enforces the whitelist policy

### Password Security
- Verifier passwords hashed with bcrypt
- JWT tokens expire (default 7 days)
- Admin key required to create verifiers

### Whitelist Enforcement
- Verifier can modify their own whitelist
- Cannot modify other verifiers' whitelists
- Whitelisted issuer IDs must exist in the system

---

## Common Use Cases

### 1. Educational Institution as Verifier
- University verifies student degrees from accredited institutions
- Whitelist only AICTE-approved colleges
- Reject degrees from unrecognized institutions

### 2. Employer as Verifier
- HR department verifies candidate credentials
- Whitelist only target universities
- Reject unknown institutions

### 3. Government/Regulatory Body
- Verify professional certifications
- Whitelist authorized training providers
- Enforce compliance requirements

### 4. Credential Repository
- Centralized verification service
- Maintain public whitelist of trusted issuers
- Bulk verify certificates for users

---

## Troubleshooting

### "Admin API disabled — set TRUSTCERT_ADMIN_KEY"
**Problem:** Trying to create verifier but getting 503 error

**Solution:** Set `TRUSTCERT_ADMIN_KEY` before starting backend
```bash
export TRUSTCERT_ADMIN_KEY='your-secret'
./start.sh
```

### "Invalid or missing X-Admin-Key"
**Problem:** Wrong admin key in curl command

**Solution:** Use correct key:
```bash
curl -H "X-Admin-Key: your-secret" ...
```

### "Verifier not found"
**Problem:** Login fails with verifier ID

**Solution:** Verify the verifier ID was created correctly:
```bash
# Check logs during creation
curl -X POST .../admin/verifiers/create ... -H "X-Admin-Key: ..."
# Note the returned verifier_id
```

### "Issuer not in whitelist" but should be
**Problem:** Certificate shows `NOT_ALLOWED` for whitelisted issuer

**Solution:** 
1. Check whitelist: `GET /verifier/issuers`
2. Check issuer ID matches certificate issuer
3. Make sure issuer is actually whitelisted

---

## Summary

| Concept | What It Is | Example |
|---------|-----------|---------|
| **Verifier Org** | Entity that verifies certs under policy | HR Verify Inc |
| **Verifier ID** | Unique identifier | `VER-HR-VERIFY` |
| **Whitelist** | List of trusted issuers | `[INST-VIT, INST-IITM]` |
| **Policy Verification** | Verify with whitelist check | `GET /verifier/verify/TC-123` |
| **Issuer Whitelist** | Which institutions verifier trusts | Add/remove via API/UI |

**Key Points:**
- ✓ Admins create verifier orgs with `POST /admin/verifiers/create`
- ✓ Verifiers log in and get JWT token
- ✓ Verifiers manage their own issuer whitelist
- ✓ Policy verification checks both signature AND whitelist
- ✓ No whitelist = `NOT_ALLOWED` even if cert is valid

---

*Last Updated: April 6, 2026*
