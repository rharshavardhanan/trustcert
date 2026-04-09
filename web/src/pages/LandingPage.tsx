import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api";
import type { InstitutionSummary } from "../types";
import "./landing.css";

export function LandingPage() {
  const [insts, setInsts] = useState<InstitutionSummary[]>([]);

  useEffect(() => {
    apiFetch("/institutions")
      .then((r) => r.json())
      .then((d: InstitutionSummary[]) => setInsts(d))
      .catch(() => {});
  }, []);

  const verified = insts.filter((x) => x.domain_verified).length;
  const total = insts.length;
  const certs = insts.reduce((a, b) => a + (b.cert_count || 0), 0);

  return (
    <div className="landing">
      <div className="container">
        <div className="hero">
          <div>
            <h1>
              A certificate platform that’s easy to issue, hard to forge.
            </h1>
            <p>
              TrustCert issues ECDSA-signed credentials with verification QR
              codes, printable PDFs, revocation, and a public verifier. New
              issuers can register and start issuing immediately.
            </p>
            <div className="cta-row">
              <Link className="cta primary" to="/verify">
                Verify a certificate →
              </Link>
              <Link className="cta secondary" to="/onboarding">
                Register an issuer
              </Link>
              <Link className="cta secondary" to="/portal">
                Issuer portal
              </Link>
              <Link className="cta secondary" to="/mobile">
                Mobile webapp
              </Link>
            </div>
          </div>

          <aside className="side">
            <h3>Network status</h3>
            <div className="kpi">
              <div className="box">
                <div className="val">{total}</div>
                <div className="label">Issuers onboarded</div>
              </div>
              <div className="box">
                <div className="val">{verified}</div>
                <div className="label">Verified issuers</div>
              </div>
              <div className="box">
                <div className="val">{certs}</div>
                <div className="label">Certificates issued</div>
              </div>
              <div className="box">
                <div className="val">PWA</div>
                <div className="label">Scanner ready</div>
              </div>
            </div>
          </aside>
        </div>

        <div className="grid">
          <div className="tile">
            <h4>Issuer onboarding</h4>
            <p>
              Register your institution/company, set a portal password, and
              start issuing right away.
            </p>
            <Link to="/onboarding">Go to onboarding →</Link>
          </div>
          <div className="tile">
            <h4>Issuer portal</h4>
            <p>
              Sign in, issue certificates, download diploma PDFs with embedded
              QR codes, and revoke compromised credentials.
            </p>
            <Link to="/portal">Open portal →</Link>
          </div>
          <div className="tile">
            <h4>Public verification</h4>
            <p>
              Anyone can verify by certificate ID or by scanning/decoding the QR
              payload. Revoked and tampered certs are flagged instantly.
            </p>
            <Link to="/verify">Verify now →</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

