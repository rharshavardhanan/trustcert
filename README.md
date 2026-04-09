# TrustCert

A digital certificate issuance and verification system built for educational institutions and organizations that need to issue tamper-proof credentials.

## Overview

TrustCert allows institutions to issue digitally signed certificates that can be verified by anyone, anywhere. Once issued, a certificate cannot be forged or modified without detection because every change breaks the cryptographic signature and hash.

The system is designed to be simple to understand and deploy, while maintaining real cryptographic security using industry-standard algorithms like ECDSA and SHA-256.

## Features

- Issue digital certificates with cryptographic signatures
- Verify certificates publicly via certificate ID, QR code scan, or PDF upload
- Revoke certificates with an auditable chain of revocation events
- Download certificates as printable PDFs with embedded verification QR codes
- Mobile-friendly verification interface with QR scanner
- Multi-institution support with separate login for each issuer
- API documentation and testing interface built-in

## Technology Stack

Backend: FastAPI with Python 3.12, SQLite for data persistence, ECDSA for digital signatures
Frontend: React 18 with TypeScript, Vite for bundling, PWA support for mobile
Deployment: Docker and Docker Compose for containerized deployment
Security: bcrypt for password hashing, JWT for session tokens, SHA-256 for data integrity

## Installation and Setup

Start by ensuring you have Python 3.12 and Node.js 18 or later installed on your system.

Clone the repository and navigate to the project directory:

```
cd trustcert
```

Create a Python virtual environment:

```
python3.12 -m venv .venv
source .venv/bin/activate
```

Install Python dependencies:

```
pip install -r requirements.txt
```

Start the backend API server:

```
./start.sh
```

The API will be available at http://localhost:8000. You can view the interactive API documentation at http://localhost:8000/docs.

In a new terminal, start the frontend development server:

```
cd web
npm install
npm run dev
```

The web application will be available at http://localhost:5173.

## Demo Data

When the system starts for the first time, it automatically creates three demo institutions:

- VIT Chennai (INST-VIT)
- Infosys Limited (INST-INFY)
- IIT Madras (INST-IITM)

All demo accounts use the password: trustcert-demo

You can override this password before first startup by setting the TRUSTCERT_DEMO_PASSWORD environment variable.

To reset the demo data and start fresh, stop the backend server and delete the database file:

```
rm -f data/trustcert.db
```

Then restart the backend server to recreate the database and re-seed the demo institutions.

## Application Routes

The frontend is organized into several pages:

Landing Page (/) - Overview of the platform with current network statistics like number of institutions and total certificates issued.

Onboarding (/onboarding) - Register a new institution by providing institution name, domain, and a portal password.

Portal (/portal) - The main issuer dashboard. Sign in with institution credentials to issue new certificates, view previously issued certificates, download PDFs, generate QR codes, and revoke certificates.

Verify (/verify) - Public verification interface. Enter a certificate ID, upload a PDF or image, or use demo buttons to check certificate status and authenticity.

Mobile (/mobile) - Optimized interface for mobile devices with options to scan QR codes using the device camera, upload files, or manually enter certificate IDs.

Verifier (/verifier) - Portal for verifier organizations to manage which issuers they trust and verify certificates under their approval policy.

## How Certificates Work

When an institution issues a certificate, the system performs these steps:

1. Generate a unique certificate ID
2. Create a standardized JSON representation of all certificate data
3. Compute a SHA-256 hash of this data
4. Sign the data using the institution's ECDSA private key
5. Generate a QR code containing all certificate information
6. Store everything in the database

When someone verifies a certificate:

1. The system fetches the certificate from the database
2. It checks whether the certificate has been revoked
3. It checks whether the issuing institution is still active
4. It recomputes the SHA-256 hash from the stored data
5. It verifies the ECDSA signature using the institution's public key
6. If all checks pass, the certificate is confirmed as valid

This process ensures that any modification to the certificate data after issuance would be immediately detected as tampering.

## API Endpoints

Public endpoints do not require authentication:

GET / - Returns health status
GET /institutions - List all active institutions
POST /institutions/register - Create a new institution account
GET /institutions/{id} - Get details for a specific institution
POST /auth/login - Log in an institution and receive a session token
GET /verify/{cert_id} - Verify a certificate and get full details
GET /certificates/{cert_id} - Retrieve certificate data
GET /certificates/{cert_id}/qr - Download certificate QR code as PNG image
GET /certificates/{cert_id}/pdf - Download certificate as PDF
GET /certificate-templates - List available PDF templates
GET /revocation-log - View all certificate revocations

Protected endpoints require an Authorization header with a valid bearer token:

POST /certificates/issue - Issue a new certificate (issuer only)
POST /revoke - Revoke a certificate (issuer only)
GET /institutions/{id}/domain-challenge - Get domain verification challenge
POST /institutions/{id}/verify-domain - Verify domain ownership via DNS
POST /verifier/auth/login - Log in as a verifier organization
GET /verifier/issuers - List approved issuers for this verifier
POST /verifier/issuers/{issuer_id} - Add issuer to whitelist
DELETE /verifier/issuers/{issuer_id} - Remove issuer from whitelist
GET /verifier/verify/{cert_id} - Verify under organization policy

Full API documentation is available at http://localhost:8000/docs when the backend is running.

## Configuration

Backend configuration uses environment variables:

TRUSTCERT_DB_PATH - Path to SQLite database file (default: data/trustcert.db)
TRUSTCERT_CORS_ORIGINS - Comma-separated list of allowed origins for cross-origin requests (default: *)
TRUSTCERT_PUBLIC_API_URL - The public URL of the API, used in QR codes and emails (default: http://localhost:8000)
TRUSTCERT_JWT_SECRET - Secret key for signing JWT tokens (change this in production)
TRUSTCERT_JWT_EXPIRE_DAYS - Number of days before JWT tokens expire (default: 7)
TRUSTCERT_DEMO_PASSWORD - Password for seeded demo institutions (default: trustcert-demo)
TRUSTCERT_ADMIN_KEY - Secret key for admin API endpoints (optional, disables admin API if not set)

Frontend configuration:

VITE_API_URL - URL of the backend API (development uses /api with Vite proxy)
VITE_DEMO_PASSWORD - Password hint displayed in the UI (default: trustcert-demo)

## Deployment

For local development, follow the installation steps above.

For production deployment using Docker:

```
docker compose up --build
```

This starts two containers:

- Backend API service on port 8000
- Frontend web service on port 8080 (behind Nginx)

The Nginx reverse proxy handles static file serving, SPA routing, and gzip compression.

For production, you should:

- Set TRUSTCERT_JWT_SECRET to a strong random value
- Set TRUSTCERT_ADMIN_KEY if you need admin functionality
- Configure TRUSTCERT_CORS_ORIGINS to your domain
- Set TRUSTCERT_PUBLIC_API_URL to your public API endpoint
- Use HTTPS with a reverse proxy like Nginx or Caddy
- Set up regular backups of the SQLite database
- Run behind a rate limiter or API gateway

## Understanding the Cryptography

The system uses three main cryptographic concepts:

SHA-256 Hashing - Creates a unique fingerprint of certificate data. This fingerprint is very sensitive to changes. Even changing one character in the recipient name produces a completely different hash. This allows verification that the certificate data has not been modified since issuance.

ECDSA Signatures - The issuing institution uses its private key to mathematically sign the certificate data. Anyone with the institution's public key can verify that the signature is authentic and that the certificate really came from that institution. The signature cannot be forged or transferred to a different certificate.

Key Pairs - Each institution has a private key (kept secure on the server) and a public key (shared with everyone). The private key is used to sign certificates at issuance. The public key is used to verify signatures during verification. This asymmetric system means you do not need to share secrets to verify authenticity.

## Testing

The system includes a demo certificate and test buttons to understand how verification works:

Navigate to the Verify page and use the demo buttons to see how the system detects valid, tampered, and revoked certificates.

To test the full workflow:

1. Go to the Portal and sign in with an institution
2. Issue a new certificate with sample data
3. Note the certificate ID
4. Go to the Verify page and enter the certificate ID
5. Confirm that the certificate shows as VERIFIED
6. Return to the Portal and revoke the certificate
7. Return to the Verify page and confirm it now shows as REVOKED
8. Try the demo buttons to see how tampering is detected

## Development Notes

The backend runs as a FastAPI application with automatic API documentation at /docs.

The frontend is built with React Router for client-side routing and can work offline as a PWA (Progressive Web App).

The database is SQLite, which works well for small to medium deployments but is not suitable for high-concurrency scenarios.

The QR codes use Reed-Solomon error correction level H, which means they can still be scanned if up to 30 percent of the code is damaged or obscured.

Certificate PDFs are generated on-demand using ReportLab and include the full verification QR code embedded in the page.

## Limitations and Future Improvements

Current limitations in this version:

- Database is SQLite (not suitable for multi-server deployments)
- No email notifications when certificates are issued or revoked
- DNS domain verification is optional and currently bypassed in the demo
- No key rotation mechanism for institution keypairs
- Private keys stored in the database (should use HSM in production)
- Admin API protected only by a single shared key

Potential improvements for future versions:

- PostgreSQL support for production deployments
- Email notifications and bulk certificate issuance
- Mandatory domain verification and institution reputation scoring
- Key rotation and archival of old keypairs
- Hardware security module (HSM) integration
- RBAC (Role-Based Access Control) for multi-user institutions
- Blockchain integration for immutable audit trails
- Support for multiple certificate types and custom fields
- Batch verification and statistics APIs

## Support and Documentation

For detailed technical documentation, see PROJECT_OVERVIEW.md.

For information about verifier organizations and policy-based verification, see VERIFIER_ORGANIZATIONS_GUIDE.md.

For guidance on creating tampered certificates for testing, see the testing section above or the VERIFIER_ORGANIZATIONS_GUIDE.md.

The backend includes interactive API documentation at http://localhost:8000/docs when running.

## License

This is a college project developed for educational purposes.

## Contributors

Developed by the TrustCert project team.
