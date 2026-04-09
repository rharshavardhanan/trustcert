import { FormEvent, useState } from "react";
import { apiFetch, setLoggedInInstitutionId, setStoredToken } from "../api";

type RegisterResp = {
  institution_id: string;
  domain_verified: boolean;
};

export function OnboardingPage() {
  const [regName, setRegName] = useState("");
  const [regDomain, setRegDomain] = useState("");
  const [regPw, setRegPw] = useState("");
  const [regInfo, setRegInfo] = useState<RegisterResp | null>(null);
  const [msg, setMsg] = useState<{ t: "ok" | "err"; m: string } | null>(null);

  const [loginId, setLoginId] = useState("");
  const [loginPw, setLoginPw] = useState("");

  async function onRegister(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await apiFetch("/institutions/register", {
      method: "POST",
      body: JSON.stringify({
        name: regName.trim(),
        domain: regDomain.trim().toLowerCase(),
        portal_password: regPw,
      }),
    });
    const j = (await r.json().catch(() => ({}))) as any;
    if (!r.ok) {
      setMsg({
        t: "err",
        m: typeof j.detail === "string" ? j.detail : "Registration failed",
      });
      return;
    }
    setRegInfo(j as RegisterResp);
    setLoginId((j as RegisterResp).institution_id);
    setMsg({
      t: "ok",
      m: `Registered ${j.institution_id}. You can now sign in and start issuing certificates.`,
    });
  }

  async function loginPortal(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const r = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        institution_id: loginId.trim(),
        password: loginPw,
      }),
    });
    const j = (await r.json().catch(() => ({}))) as any;
    if (!r.ok) {
      setMsg({
        t: "err",
        m: typeof j.detail === "string" ? j.detail : "Login failed",
      });
      return;
    }
    setStoredToken(j.access_token);
    setLoggedInInstitutionId(j.institution_id);
    setMsg({ t: "ok", m: "Signed in. Open Issuer Portal to issue certificates." });
  }

  return (
    <div style={{ padding: "40px 0 80px" }}>
      <div className="container">
        <h1
          style={{
            fontFamily: "var(--font)",
            fontSize: 40,
            fontWeight: 900,
            letterSpacing: "-0.03em",
          }}
        >
          Register your institution / company
        </h1>
        <p style={{ color: "var(--ink2)", marginTop: 8, maxWidth: 760 }}>
          Create an issuer account with your institution name, domain, and portal
          password. Registration is immediate for this college-project build.
        </p>

        {msg && (
          <div
            className="card"
            style={{
              marginTop: 16,
              padding: 12,
              borderColor: msg.t === "ok" ? "var(--success-border)" : "#f5b0b0",
              background: msg.t === "ok" ? "var(--success-bg)" : "var(--danger-bg)",
            }}
          >
            <strong>{msg.t === "ok" ? "OK" : "Error"}:</strong> {msg.m}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 18 }}>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ fontFamily: "var(--font)", fontSize: 16, fontWeight: 900 }}>
              Step 1 — Create issuer
            </h3>
            <form onSubmit={onRegister} style={{ marginTop: 12 }} className="stack">
              <div className="stack" style={{ gap: 6 }}>
                <label style={{ fontFamily: "var(--font)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink2)" }}>
                  Institution name
                </label>
                <input
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Acme University"
                  style={{ padding: "10px 12px", borderRadius: 12, border: "1px solid var(--paper3)" }}
                  required
                />
              </div>
              <div className="stack" style={{ gap: 6 }}>
                <label style={{ fontFamily: "var(--font)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink2)" }}>
                  Domain
                </label>
                <input
                  value={regDomain}
                  onChange={(e) => setRegDomain(e.target.value)}
                  placeholder="e.g. vit.ac.in"
                  style={{ padding: "10px 12px", borderRadius: 12, border: "1px solid var(--paper3)" }}
                  required
                />
              </div>
              <div className="stack" style={{ gap: 6 }}>
                <label style={{ fontFamily: "var(--font)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--ink2)" }}>
                  Portal password (min 8)
                </label>
                <input
                  type="password"
                  value={regPw}
                  onChange={(e) => setRegPw(e.target.value)}
                  style={{ padding: "10px 12px", borderRadius: 12, border: "1px solid var(--paper3)" }}
                  minLength={8}
                  required
                />
              </div>
              <button
                type="submit"
                style={{
                  marginTop: 6,
                  background: "var(--accent)",
                  border: "1px solid var(--accent)",
                  color: "white",
                  padding: "11px 14px",
                  borderRadius: 12,
                  fontFamily: "var(--font)",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                Register issuer →
              </button>
            </form>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ fontFamily: "var(--font)", fontSize: 16, fontWeight: 900 }}>
              Step 2 — Sign in to issuer portal
            </h3>
            {regInfo ? (
              <div style={{ marginTop: 10, fontSize: 13, color: "var(--ink2)" }}>
                <div>
                  <strong>Institution ID:</strong>{" "}
                  <code>{regInfo.institution_id}</code>
                </div>
                <div style={{ marginTop: 6 }}>
                  <strong>Domain status:</strong>{" "}
                  {regInfo.domain_verified ? "Verified" : "Pending"}
                </div>
              </div>
            ) : (
              <p style={{ marginTop: 10, color: "var(--ink3)", fontSize: 13 }}>
                Register an issuer in Step 1, then sign in here.
              </p>
            )}

            <form onSubmit={loginPortal} style={{ marginTop: 12 }} className="stack">
              <input
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="Institution ID (e.g. INST-ABCD1234)"
                style={{ padding: "10px 12px", borderRadius: 12, border: "1px solid var(--paper3)" }}
                required
              />
              <input
                type="password"
                value={loginPw}
                onChange={(e) => setLoginPw(e.target.value)}
                placeholder="Portal password"
                style={{ padding: "10px 12px", borderRadius: 12, border: "1px solid var(--paper3)" }}
                required
              />
              <button
                type="submit"
                style={{
                  background: "white",
                  border: "1px solid var(--paper3)",
                  color: "var(--ink)",
                  padding: "10px 14px",
                  borderRadius: 12,
                  fontFamily: "var(--font)",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                Sign in
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

