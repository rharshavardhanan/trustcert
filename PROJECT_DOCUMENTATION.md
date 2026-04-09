# TrustCert Project Documentation

## Overview

TrustCert is a simplified certificate issuance and verification platform suitable for classroom demos and college projects.

- Issuers register and log in.
- Issuers create digitally signed certificates.
- Anyone verifies certificates using ID or QR.
- Revocation is supported and auditable.

## Simplified Architecture

### User-facing routes

- `/` - landing
- `/onboarding` - issuer registration
- `/portal` - issuer login, issue, revoke, PDF/QR
- `/verify` - public verification
- `/mobile` - mobile verification (scan/upload/manual)

### Backend responsibilities

- Authentication (`/auth/login`) for issuer actions
- Certificate issuance and revocation
- Public verification (`/verify/{cert_id}`)
- PDF/QR generation
- SQLite persistence

### Out-of-scope in this simplified version

- DNS TXT domain verification flow
- Verifier-organization login and whitelist policy checks

## Technology Stack

### Backend

- FastAPI
- SQLite
- cryptography (ECDSA)
- PyJWT
- bcrypt
- qrcode + Pillow
- ReportLab

### Frontend

- React + TypeScript
- Vite
- React Router
- jsQR
- `pdfjs-dist` (extract QR from uploaded PDFs)

## Data Model (Practical View)

### `institutions`

- `id`, `name`, `domain`
- `public_key`, `private_key`
- `password_hash`
- `domain_verified`
- `active`

### `certificates`

- `cert_id`
- `institution_id`
- serialized JSON of certificate payload + hash + signature + QR data

### `revocations`

- `cert_id`
- signed/chained revocation entry JSON

## Certificate Lifecycle (Crypto)

### 1) Issue

1. Issuer logs in and gets JWT.
2. Backend builds a canonical certificate payload.
3. Backend computes SHA-256 hash of payload.
4. Backend signs payload with issuer ECDSA private key.
5. Backend stores certificate and generates QR payload.

### 2) Verify

1. Fetch certificate by `cert_id`.
2. Check revocation list.
3. Fetch issuer and ensure issuer is active.
4. Recompute SHA-256 hash and compare with stored hash.
5. Verify ECDSA signature using issuer public key.
6. Return `VERIFIED` only when all checks pass.

### 3) Revoke

1. Issuer submits revocation reason.
2. Backend writes revocation entry with chain hash.
3. Future verification returns `REVOKED`.

## Cryptographic Concepts (Classroom-friendly)

### SHA-256 hash

Think of this as a tamper-evident fingerprint of certificate data.  
If any field changes, the fingerprint changes.

### ECDSA signature

The issuer uses a private key to sign a certificate.  
Anyone can validate authenticity with the public key.

### Public vs private key

- Private key: secret, used only for signing in backend.
- Public key: shared, used for verification.

### Revocation chain

Revocations are linked with hash chaining.  
This helps show revocations happened in a consistent, append-only sequence.

## Security Notes

- JWT protects issuer-only actions (`issue`, `revoke`).
- Passwords are stored as bcrypt hashes.
- Private keys are never returned by API responses.
- CORS is configurable by environment variable.

## Important Endpoints

- `POST /institutions/register`
- `POST /auth/login`
- `POST /certificates/issue` (auth)
- `POST /revoke` (auth)
- `GET /verify/{cert_id}`
- `GET /certificates/{cert_id}/pdf`
- `GET /certificates/{cert_id}/qr`

## Development and Validation Flow

1. Register issuer on `/onboarding`.
2. Sign in at `/portal`.
3. Issue certificate.
4. Verify from `/verify` and `/mobile`.
5. Revoke certificate.
6. Verify again and confirm revoked status.

## Notes for Evaluators

This project intentionally favors clarity over production-grade complexity:

- single-database local persistence
- no external KMS/HSM
- no multi-tenant verifier policy layer

Despite simplification, the core authenticity model is real:

- cryptographic signatures
- integrity hashing
- revocation tracking
- reproducible verification checks
