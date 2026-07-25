/**
 * Institution portal. Registration, sign-in, key custody and issuing collapsed into one route.
 *
 * Onboarding used to live on a separate /onboarding page, which meant generating a key and then
 * navigating somewhere else to use it. Key generation is the first step of issuing, so it lives
 * in the same place.
 */

import { useCallback, useEffect, useState } from "react";
import { CertificateList, IssueForm } from "../components/portal/Issuing";
import { KeyBackupGate, KeyRestore } from "../components/portal/KeyBackup";
import { Badge, Button, Field, Mono, Notice } from "../components/ui";
import { api, ApiError, setToken } from "../lib/api";
import { exportPublicKeySpki, generateKeypair } from "../lib/crypto";
import { isAvailable, loadKey, saveKey } from "../lib/keystore";
import type { Certificate, Institution, RegisterResponse } from "../lib/types";

type Mode = "signin" | "register";

export function PortalPage() {
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [privateKey, setPrivateKey] = useState<CryptoKey | null>(null);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [checkingSession, setCheckingSession] = useState(true);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [qrCertId, setQrCertId] = useState<string | null>(null);

  useEffect(() => {
    void isAvailable().then(setStorageAvailable);
  }, []);

  const loadCertificates = useCallback(async () => {
    try {
      const data = await api<{ certificates: Certificate[] }>("/portal/certificates", {
        auth: true,
      });
      setCertificates(data.certificates);
    } catch {
      /* the dashboard still renders; the list simply stays empty */
    }
  }, []);

  const adoptSession = useCallback(
    async (inst: Institution) => {
      setInstitution(inst);
      setPrivateKey(await loadKey(inst.id));
      await loadCertificates();
    },
    [loadCertificates],
  );

  // Resume an existing session on reload.
  useEffect(() => {
    let cancelled = false;
    api<{ institution: Institution }>("/auth/session", { auth: true })
      .then(({ institution: inst }) => {
        if (!cancelled) return adoptSession(inst);
      })
      .catch(() => {
        /* no valid session; the sign-in form is the correct state */
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adoptSession]);

  function signOut() {
    // Clears the session only. The private key stays in IndexedDB so the next sign-in on this
    // device does not need the backup file.
    setToken(null);
    setInstitution(null);
    setPrivateKey(null);
    setCertificates([]);
  }

  if (checkingSession) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-20">
        <div className="panel h-64 animate-pulse" aria-label="Loading portal" />
      </div>
    );
  }

  if (!storageAvailable) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-20">
        <Notice tone="altered" title="This browser cannot store your signing key">
          Private browsing windows and some in-app browsers block the storage TrustCert needs to
          hold your key. Open this page in a normal window to continue.
        </Notice>
      </div>
    );
  }

  if (!institution) {
    return <AuthScreen onAuthenticated={adoptSession} />;
  }

  return (
    <div className="mx-auto max-w-5xl px-5 pt-12 pb-24">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="signage text-[var(--ink-3)]">Issuing institution</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em]">{institution.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Mono className="text-[13px]">{institution.id}</Mono>
            {institution.domain_verified ? (
              <Badge tone="real">{institution.domain} verified</Badge>
            ) : (
              <Badge tone="withdrawn">{institution.domain} not verified</Badge>
            )}
          </div>
        </div>
        <Button variant="quiet" size="sm" onClick={signOut}>
          Sign out
        </Button>
      </header>

      <div className="mt-8 space-y-6">
        {!institution.domain_verified && <DomainChallenge institution={institution} />}

        {!privateKey ? (
          <KeyRestore institutionId={institution.id} onRestored={setPrivateKey} />
        ) : !institution.key_backed_up ? (
          <KeyBackupGate
            privateKey={privateKey}
            institution={institution}
            onComplete={() => setInstitution({ ...institution, key_backed_up: true })}
          />
        ) : institution.domain_verified ? (
          <>
            <IssueForm
              privateKey={privateKey}
              onIssued={(cert) => {
                setQrCertId(cert.cert_id);
                void loadCertificates();
              }}
            />
            {/* The board carries its own title and count in the amber header, so no section
                heading above it — that would post the same words twice. */}
            <CertificateList
              certificates={certificates}
              privateKey={privateKey}
              institutionId={institution.id}
              onChanged={loadCertificates}
              onShowQr={setQrCertId}
            />
          </>
        ) : null}
      </div>

      {qrCertId && <QrDialog certId={qrCertId} onClose={() => setQrCertId(null)} />}
    </div>
  );
}

/* --- auth ---------------------------------------------------------------------------------- */

function AuthScreen({ onAuthenticated }: { onAuthenticated: (inst: Institution) => void }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<RegisterResponse | null>(null);

  const [signin, setSignin] = useState({ institution_id: "", password: "" });
  const [register, setRegister] = useState({ name: "", domain: "", portal_password: "" });

  async function doSignIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ access_token: string; institution: Institution }>("/auth/login", {
        method: "POST",
        body: signin,
      });
      setToken(data.access_token);
      await onAuthenticated(data.institution);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not sign in.");
      setBusy(false);
    }
  }

  async function doRegister(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // The keypair is created before the account exists, because the public key is part of
      // registration. The private half never leaves this function's scope except into IndexedDB.
      const keypair = await generateKeypair();
      const publicKeySpki = await exportPublicKeySpki(keypair.publicKey);

      const response = await api<RegisterResponse>("/institutions/register", {
        method: "POST",
        body: { ...register, public_key_spki: publicKeySpki },
      });

      await saveKey(response.institution_id, keypair.privateKey);
      setRegistered(response);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not register.");
    } finally {
      setBusy(false);
    }
  }

  if (registered) {
    return (
      <div className="mx-auto max-w-2xl px-5 pt-16 pb-24">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">
            {registered.name} is registered
          </h1>
          <p className="mt-3 text-[var(--ink-2)]">
            Your signing key was generated in this browser and saved to this device. Prove you
            control the domain, then sign in.
          </p>
        </div>

        <div className="panel mt-8 space-y-4 p-6">
          <p className="text-sm text-[var(--ink-2)]">
            Add this DNS record at your domain provider:
          </p>
          <DnsRecord verification={registered.verification} />
          <p className="text-[13px] text-[var(--ink-3)]">{registered.verification.note}</p>
        </div>

        <div className="panel mt-4 p-6">
          <p className="text-sm text-[var(--ink-2)]">Your institution ID, needed to sign in:</p>
          <p className="mt-2">
            <Mono className="text-[15px] text-[var(--ink)]">{registered.institution_id}</Mono>
          </p>
        </div>

        <Button className="mt-6" onClick={() => setRegistered(null)}>
          Continue to sign in
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-5 pt-16 pb-24">
      <div>
        <p className="signage text-[var(--ink-3)]">For institutions</p>
        <h1 className="mt-4 text-[2.4rem] leading-[1] font-semibold tracking-[-0.035em]">
          Institution portal
        </h1>
        <p className="mt-4 text-[var(--ink-2)]">
          Issue certificates that anyone can check, signed by a key only you hold.
        </p>
      </div>

      {/* Two board keys, not a pill toggle. The selected one is pressed in. */}
      <div className="mt-8 grid grid-cols-2 gap-2">
        {(["signin", "register"] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            // Selection is carried by fill alone. Translating the selected key down by 2px is
            // right for a momentary press, but these two sit side by side permanently and the
            // offset just read as two misaligned buttons.
            className={`signage rounded-[var(--radius-panel)] border px-4 py-3 transition-[background-color,color,border-color] duration-100 ${
              mode === m
                ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--concourse-raised)]"
                : "border-[var(--rule-strong)] bg-[var(--concourse-raised)] text-[var(--ink-2)] hover:text-[var(--ink)] hover:border-[var(--ink-3)]"
            }`}
          >
            {m === "signin" ? "Sign in" : "Register"}
          </button>
        ))}
      </div>

      {mode === "signin" ? (
        <form onSubmit={doSignIn} className="mt-6 space-y-4">
          <Field
            label="Institution ID"
            value={signin.institution_id}
            onChange={(e) => setSignin((s) => ({ ...s, institution_id: e.target.value }))}
            placeholder="INST-XXXXXXX"
            autoComplete="username"
            required
          />
          <Field
            label="Portal password"
            type="password"
            value={signin.password}
            onChange={(e) => setSignin((s) => ({ ...s, password: e.target.value }))}
            autoComplete="current-password"
            required
          />
          {error && <Notice tone="altered">{error}</Notice>}
          <Button type="submit" loading={busy} className="w-full">
            Sign in
          </Button>
        </form>
      ) : (
        <form onSubmit={doRegister} className="mt-6 space-y-4">
          <Field
            label="Institution name"
            value={register.name}
            onChange={(e) => setRegister((r) => ({ ...r, name: e.target.value }))}
            placeholder="Anna University"
            required
          />
          <Field
            label="Domain"
            value={register.domain}
            onChange={(e) => setRegister((r) => ({ ...r, domain: e.target.value }))}
            placeholder="annauniv.edu"
            hint="You will need to add a DNS record to prove you control it."
            required
          />
          <Field
            label="Portal password"
            type="password"
            value={register.portal_password}
            onChange={(e) => setRegister((r) => ({ ...r, portal_password: e.target.value }))}
            autoComplete="new-password"
            hint="At least 12 characters. This signs you in; it does not protect your key."
            required
          />
          {error && <Notice tone="altered">{error}</Notice>}
          <Button type="submit" loading={busy} className="w-full">
            Create account and key
          </Button>
        </form>
      )}
    </div>
  );
}

/* --- domain challenge -------------------------------------------------------------------------- */

function DomainChallenge({ institution }: { institution: Institution }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verification, setVerification] = useState<RegisterResponse["verification"] | null>(null);

  useEffect(() => {
    // The challenge value is only returned at registration, so an institution arriving on a new
    // device needs the host reconstructed. The value itself is shown after a failed check.
    setVerification({
      record_type: "TXT",
      host: `_trustcert.${institution.domain}`,
      value: "",
      note: "",
    });
  }, [institution.domain]);

  async function check() {
    setBusy(true);
    setError(null);
    try {
      await api(`/institutions/${encodeURIComponent(institution.id)}/verify-domain`, {
        method: "POST",
        auth: true,
      });
      window.location.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not check the DNS record.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel space-y-4 p-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Verify {institution.domain}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-2)]">
          Certificates stay blocked until you prove you control this domain. Without this check,
          anyone could register a well-known domain and issue credentials in its name.
        </p>
      </div>

      {verification && <DnsRecord verification={verification} />}

      {error && <Notice tone="withdrawn">{error}</Notice>}

      <Button onClick={() => void check()} loading={busy}>
        Check DNS record
      </Button>
    </div>
  );
}

function DnsRecord({ verification }: { verification: RegisterResponse["verification"] }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="space-y-2 rounded-[var(--radius-panel)] bg-[var(--concourse-sunken)] p-4">
      <Line label="Type" value={verification.record_type} />
      <Line label="Host" value={verification.host} />
      {verification.value && (
        <div className="flex items-start justify-between gap-3">
          <Line label="Value" value={verification.value} />
          <Button
            variant="panel"
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(verification.value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      )}
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[64px_1fr] gap-3 text-[13px]">
      <span className="text-[var(--ink-3)]">{label}</span>
      <Mono className="text-[var(--ink)]">{value}</Mono>
    </div>
  );
}

/* --- qr dialog ---------------------------------------------------------------------------------- */

function QrDialog({ certId, onClose }: { certId: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Certificate QR code"
      className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="panel w-full max-w-xs p-6 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={`/api/certificates/${encodeURIComponent(certId)}/qr`}
          alt={`QR code linking to the verification page for ${certId}`}
          width={220}
          height={220}
          className="mx-auto rounded-[var(--radius-panel)] bg-white p-2"
        />
        <p className="mt-4">
          <Mono className="text-xs">{certId}</Mono>
        </p>
        <p className="mt-2 text-[13px] text-[var(--ink-3)]">
          Scanning this opens the verification page.
        </p>
        <Button variant="panel" className="mt-5 w-full" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
