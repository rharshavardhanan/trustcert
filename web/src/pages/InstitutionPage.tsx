import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  API_BASE,
  getLoggedInInstitutionId,
  getStoredToken,
  setLoggedInInstitutionId,
  setStoredToken,
  syncInstitutionIdFromToken,
} from "../api";
import type { Certificate, InstitutionSummary } from "../types";
import "./institution.css";

export function InstitutionPage() {
  const [issuer, setIssuer] = useState<InstitutionSummary | null>(null);
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [loginId, setLoginId] = useState("");
  const [loginPw, setLoginPw] = useState("");
  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "error";
  } | null>(null);
  const [qr, setQr] = useState<{ id: string; b64: string } | null>(null);

  const [recipientName, setRecipientName] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [titleOrPurpose, setTitleOrPurpose] = useState("");
  const [grade, setGrade] = useState("");
  const [validUntil, setValidUntil] = useState("");

  const showToast = (msg: string, type: "success" | "error") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  const loadCerts = useCallback(async (instId: string) => {
    try {
      const r = await apiFetch(`/institutions/${instId}/certificates`);
      const d = await r.json();
      setCerts(d.certificates ?? []);
    } catch {
      showToast("Could not load certificates", "error");
    }
  }, []);

  const loadIssuer = useCallback(async (instId: string) => {
    try {
      const r = await apiFetch(`/institutions/${encodeURIComponent(instId)}`);
      if (!r.ok) {
        setIssuer(null);
        setCerts([]);
        return;
      }
      setIssuer((await r.json()) as InstitutionSummary);
      await loadCerts(instId);
    } catch {
      setIssuer(null);
      setCerts([]);
    }
  }, [loadCerts]);

  useEffect(() => {
    syncInstitutionIdFromToken();
    const instId = getLoggedInInstitutionId();
    if (instId && token) void loadIssuer(instId);
  }, [token, loadIssuer]);

  async function onLogin(e: FormEvent) {
    e.preventDefault();
    const r = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        institution_id: loginId.trim(),
        password: loginPw,
      }),
    });
    if (!r.ok) {
      showToast("Invalid institution ID or password", "error");
      return;
    }
    const d = (await r.json()) as {
      access_token: string;
      institution_id: string;
    };
    setStoredToken(d.access_token);
    setToken(d.access_token);
    setLoggedInInstitutionId(d.institution_id);
    void loadIssuer(d.institution_id);
    setLoginPw("");
    showToast("Signed in", "success");
  }

  function logout() {
    setStoredToken(null);
    setToken(null);
    setLoggedInInstitutionId(null);
    setIssuer(null);
    setCerts([]);
  }

  async function onIssue(e: FormEvent) {
    e.preventDefault();
    if (!issuer) {
      showToast("Sign in as your issuer first", "error");
      return;
    }
    if (!token) {
      showToast("Sign in with your institution portal password first", "error");
      return;
    }
    const name = recipientName.trim();
    const rid = recipientId.trim();
    const purpose = titleOrPurpose.trim();
    const gr = grade.trim();
    if (!name || !rid || !purpose || !gr) {
      showToast("Fill all required fields", "error");
      return;
    }
    const body = {
      institution_id: issuer.id,
      recipient_name: name,
      recipient_id: rid,
      course: purpose,
      grade: gr,
      valid_until: validUntil
        ? new Date(validUntil).toISOString()
        : "",
    };
    const r = await apiFetch("/certificates/issue", {
      method: "POST",
      auth: true,
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      showToast(
        typeof err.detail === "string" ? err.detail : "Issue failed",
        "error",
      );
      return;
    }
    showToast("Certificate signed and issued", "success");
    setRecipientName("");
    setRecipientId("");
    setTitleOrPurpose("");
    setGrade("");
    setValidUntil("");
    void loadCerts(issuer.id);
  }

  async function revokeCert(certId: string) {
    if (!issuer || !token) return;
    if (!window.confirm("Revoke this certificate? This cannot be undone."))
      return;
    const reason =
      window.prompt("Reason for revocation:") || "Revoked by institution";
    const r = await apiFetch("/revoke", {
      method: "POST",
      auth: true,
      body: JSON.stringify({
        institution_id: issuer.id,
        cert_id: certId,
        reason,
      }),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      showToast(
        typeof err.detail === "string" ? err.detail : "Revoke failed",
        "error",
      );
      return;
    }
    showToast("Certificate revoked", "success");
    void loadCerts(issuer.id);
  }

  return (
    <>
      <div className="inst-hero">
        <div className="inst-hero-tag">Institution portal</div>
        <h1>Issue cryptographically signed certificates</h1>
        <p>
          Every certificate is ECDSA-signed, SHA-256 hashed with timestamp, and
          verifiable by anyone worldwide.
        </p>
      </div>

      <div className="inst-layout">
        <aside className="inst-sidebar">
          <h2>Issuer account</h2>

          <div className="login-panel">
            <h3>Portal sign-in</h3>
            <p className="hint">
              Required to issue or revoke. Demo password for seeded orgs:{" "}
              <strong>trustcert-demo</strong>
            </p>
            {token ? (
              <>
                <p className="hint">
                  Signed in as:{" "}
                  <strong>{issuer ? `${issuer.name} (${issuer.id})` : "Loading..."}</strong>
                </p>
                <button type="button" className="btn btn-ghost" onClick={logout}>
                  Sign out
                </button>
              </>
            ) : (
              <form onSubmit={onLogin}>
                <label htmlFor="login-inst">Institution ID</label>
                <input
                  id="login-inst"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="e.g. INST-VIT"
                  autoComplete="username"
                  required
                />
                <label htmlFor="login-pw">Portal password</label>
                <input
                  id="login-pw"
                  type="password"
                  value={loginPw}
                  onChange={(e) => setLoginPw(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button type="submit" className="btn btn-primary">
                  Sign in
                </button>
              </form>
            )}
          </div>
        </aside>

        <main className="inst-main">
          <div className="section-title">Issue new certificate</div>
          <div className="section-sub" id="issueSubtitle">
            {issuer
              ? `Issuing as: ${issuer.name} (${issuer.domain})`
              : "Sign in to your issuer account to start issuing"}
          </div>

          <form className="form-grid" onSubmit={onIssue}>
            <div className="form-group full">
              <label htmlFor="recipientName">Recipient full name</label>
              <input
                id="recipientName"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="e.g. Harsha S"
              />
            </div>
            <div className="form-group">
              <label htmlFor="recipientId">Recipient ID / roll number</label>
              <input
                id="recipientId"
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                placeholder="e.g. 23BRS1364"
              />
            </div>
            <div className="form-group">
              <label htmlFor="titleOrPurpose">Certificate title / purpose</label>
              <input
                id="titleOrPurpose"
                value={titleOrPurpose}
                onChange={(e) => setTitleOrPurpose(e.target.value)}
                placeholder="e.g. Internship Completion / AI Workshop"
              />
            </div>
            <div className="form-group">
              <label htmlFor="grade">Grade / score</label>
              <input
                id="grade"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                placeholder="e.g. 8.7 CGPA"
              />
            </div>
            <div className="form-group">
              <label htmlFor="validUntil">Valid until (optional)</label>
              <input
                id="validUntil"
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </div>
            <div className="form-group full">
              <button type="submit" className="btn btn-primary">
                Sign &amp; issue certificate →
              </button>
            </div>
          </form>

          <div className="divider" />

          <div className="section-title">Issued certificates</div>
          <div className="section-sub">
            All certificates signed by your institution
          </div>
          <div className="certs-grid">
            {!issuer ? (
              <div className="empty-state">
                <h3 className="section-title" style={{ fontSize: 18 }}>
                  Not signed in
                </h3>
                <p>Sign in with your issuer ID and password</p>
              </div>
            ) : certs.length === 0 ? (
              <div className="empty-state">
                <h3 className="section-title" style={{ fontSize: 18 }}>
                  No certificates yet
                </h3>
                <p>Issue the first one above</p>
              </div>
            ) : (
              certs.map((cert) => {
                const issued = new Date(cert.issued_at).toLocaleDateString(
                  "en-IN",
                  {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                );
                const pdfClassic = `${API_BASE}/certificates/${encodeURIComponent(cert.cert_id)}/pdf?template=classic`;
                const pdfCompact = `${API_BASE}/certificates/${encodeURIComponent(cert.cert_id)}/pdf?template=compact`;
                return (
                  <div key={cert.cert_id} className="cert-card">
                    <div>
                      <div className="cert-recipient">{cert.recipient_name}</div>
                      <div className="cert-course">
                        {cert.course} · {cert.grade}
                      </div>
                      <div className="cert-meta">
                        <span>ID: {cert.recipient_id}</span>
                        <span>Issued: {issued}</span>
                      </div>
                      <div className="hash-display">
                        SHA-256: {cert.payload_hash}
                      </div>
                    </div>
                    <div className="cert-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() =>
                          setQr({ id: cert.cert_id, b64: cert.qr_base64 })
                        }
                      >
                        View QR
                      </button>
                      <a
                        className="btn btn-sm btn-primary"
                        href={pdfClassic}
                        target="_blank"
                        rel="noreferrer"
                        title="Demo diploma layout with student details and embedded QR"
                      >
                        Diploma PDF (demo)
                      </a>
                      <a
                        className="btn btn-sm btn-ghost"
                        href={pdfCompact}
                        target="_blank"
                        rel="noreferrer"
                        title="Minimal PDF with hash detail, no QR on page"
                      >
                        Compact PDF
                      </a>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void revokeCert(cert.cert_id)}
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </main>
      </div>

      <div
        className={`qr-popup${qr ? " show" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-title"
      >
        {qr && (
          <div className="qr-box">
            <h3 id="qr-title">Certificate QR code</h3>
            <p>Scan with TrustCert mobile verifier</p>
            <img
              src={`data:image/png;base64,${qr.b64}`}
              width={220}
              height={220}
              alt={`QR code for certificate ${qr.id}`}
            />
            <div className="cert-id-display">{qr.id}</div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 16 }}
              onClick={() => setQr(null)}
            >
              Close
            </button>
          </div>
        )}
      </div>

      <div
        className={`toast${toast ? ` show ${toast.type}` : ""}`}
        role="status"
      >
        {toast?.msg}
      </div>
    </>
  );
}
