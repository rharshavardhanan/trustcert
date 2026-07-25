# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: the person holding a certificate they doubt.** An employer or HR screener working
through a stack of applicants, or an admissions officer checking a transfer credential. They did
not choose TrustCert and have no account. They arrive with one question, want it answered in
seconds, and leave. They are not technical and will not read an explanation of cryptography.

**Secondary: the institution that issues.** A registrar or university IT lead who sets up once —
proves they control their domain, generates a signing key, backs it up — and thereafter issues
certificates. They live in `/portal` and are a separate journey, not a co-headline.

## Product Purpose

Answer one question: was this certificate really issued by the institution named on it, and has
anything on it changed since? Success is a correct verdict delivered in seconds to someone who
arrived cold.

## Positioning

The institution's private signing key is generated in their browser and never transmitted; the
server stores only the public half and verifies a submitted signature against it before writing
anything. A competitor that signs on its customers' behalf cannot truthfully say what this says: a
complete dump of the TrustCert database yields no ability to forge a single certificate. The
operator is structurally incapable of faking a credential, rather than promising not to.

Second, verification is local: the certificate code is read on the verifier's own device and only
that code is sent. A private transcript is never uploaded to check it.

## Operating Context

Certificates exist as PDFs and images carrying a printed code (`TC-XXXX-XXXX`) and a QR code. The
verifier drags the file in, pastes the code, or follows a QR straight to a result. On mobile the
camera folds into the same surface. The institution's setup is a one-time sequence: register →
prove domain ownership via a DNS TXT record → generate a key in-browser → download an encrypted
backup → issue. Losing the key permanently ends that institution's ability to issue or revoke;
the encrypted backup is the only recovery.

## Capabilities and Constraints

- Three verdicts and only three: **Real**, **Altered**, **Withdrawn**. Never a score, percentage,
  confidence level, or risk rating.
- ECDSA on P-256 via WebCrypto (the only curve family browsers offer). Signatures travel as raw
  `r‖s`; the backend converts to DER. Canonical JSON is pinned on both sides.
- The server verifies the signature against the stored public key *before* writing a certificate,
  and rejects on failure. Without that check, browser-side signing would be decorative.
- Institutions can revoke; revocation is a public log.
- Certificate listing is scoped to the authenticated institution's own records.
- FastAPI + SQLite locally, Postgres in production; React + Vite frontend; deployed on Vercel.
- Registration requires a DNS TXT challenge, so `harvard.edu` cannot be claimed by anyone.

## Brand Commitments

The name **TrustCert** is fixed. Nothing else is binding — the current shield-check mark, cobalt
accent, and Geist typography are incumbent implementation, explicitly rejected by the user as
generic, and carry no authority over the replacement.

## Evidence on Hand

- A 42.9s narrated explainer video at `frontend/public/explainer.mp4`, plus a poster frame. Built
  in-repo with Remotion; regenerable from `frontend/video/`.
- Seeded demo certificates (`TC-DEMO…`) covering the real, altered and withdrawn paths, including
  a deliberately non-ASCII recipient name. Their institutions have no password and their private
  keys were discarded at seed time.
- A 66-test backend suite, including a Node-WebCrypto → Python signing interop test.

**Absent, and not to be invented:** real institutions, customers, logos, testimonials, user counts,
adoption figures, press, pricing, uptime or accuracy benchmarks, security audits, certifications.
This is a college capstone project. Demo material must be visibly labelled as demonstration.

## Product Principles

1. **The verdict is the product.** A stranger gets an answer before they get an explanation.
2. **Show the incapacity, don't assert the trust.** The claim worth making is that we *cannot*
   forge; anything that reads as "trust us" is the wrong register.
3. **The document stays with its owner.** Only the code travels, and that should be evident.
4. **Three answers, no gradient.** Ambiguity is the failure mode this product exists to remove.
5. **Never dress demo data as real adoption.** The project has no users; the design must not imply
   otherwise.

## Accessibility & Inclusion

Verifiers arrive on unknown devices, frequently mobile, sometimes on a phone camera in an office.
Keyboard operation, visible focus, reduced-motion support, and verdicts that never rely on colour
alone are requirements, not enhancements — a red/green-only verdict is unusable for the people most
likely to be screening documents all day.
