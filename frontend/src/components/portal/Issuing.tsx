/**
 * Issuing and withdrawing, both signed in the browser.
 *
 * Issue is a three-step handshake:
 *   1. prepare  - the server allocates the certificate ID and timestamp, so the institution
 *                 cannot backdate a credential or choose a colliding ID
 *   2. sign     - this browser signs the canonical payload with the institution's private key
 *   3. submit   - the server rebuilds the payload from the fields, verifies the signature against
 *                 the registered public key, and only then stores it
 *
 * Between 1 and 2 the payload the server computed is compared against the one computed here. They
 * are produced by two separate implementations in two languages, and a mismatch means the
 * canonicalisers have drifted. Failing loudly at that point is far better than shipping a
 * signature that will later be reported to a stranger as "this certificate has been altered".
 */

import { Board } from "../Board";
import { useState } from "react";
import { api, ApiError } from "../../lib/api";
import { canonicalCertPayload, canonicalRevocationPayload, sign } from "../../lib/crypto";
import type { Certificate, PrepareResponse } from "../../lib/types";
import { Button, Field, Notice } from "../ui";

interface IssueFormProps {
  privateKey: CryptoKey;
  onIssued: (cert: { cert_id: string; qr_base64: string; verify_url: string }) => void;
}

const EMPTY = { recipient_name: "", recipient_id: "", course: "", grade: "", valid_until: "" };

export function IssueForm({ privateKey, onIssued }: IssueFormProps) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const body = {
        ...form,
        valid_until: form.valid_until ? new Date(form.valid_until).toISOString() : "",
      };

      const prepared = await api<PrepareResponse>("/portal/certificates/prepare", {
        method: "POST",
        auth: true,
        body,
      });

      const localPayload = canonicalCertPayload(prepared.fields);
      if (localPayload !== prepared.canonical_payload) {
        // Two independent canonicalisers disagree. Signing anyway would produce a certificate
        // that verifies as tampered for the rest of its life.
        throw new Error(
          "This browser and the server disagree on how to encode this certificate, so it was not " +
            "signed. Please report this: it usually means a character in one of the fields is " +
            "being handled differently on each side.",
        );
      }

      const signature = await sign(privateKey, localPayload);

      const issued = await api<{ cert_id: string; qr_base64: string; verify_url: string }>(
        "/portal/certificates",
        {
          method: "POST",
          auth: true,
          body: {
            ...body,
            cert_id: prepared.fields.cert_id,
            issued_at: prepared.fields.issued_at,
            signature,
          },
        },
      );

      setForm(EMPTY);
      onIssued(issued);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Could not issue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel space-y-5 p-6">
      <div>
        <p className="signage text-[var(--ink-3)]">New certificate</p>
        <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em]">Issue a certificate</h2>
        <p className="mt-1.5 text-[14px] text-[var(--ink-2)]">
          Signed on this device with your key before anything is sent to us.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field
            label="Recipient's full name"
            value={form.recipient_name}
            onChange={set("recipient_name")}
            placeholder="As it should appear on the certificate"
            required
          />
        </div>
        <Field
          label="Recipient ID"
          value={form.recipient_id}
          onChange={set("recipient_id")}
          placeholder="Roll number or staff ID"
          required
        />
        <Field
          label="Credential"
          value={form.course}
          onChange={set("course")}
          placeholder="B.Tech Computer Science"
          required
        />
        <Field
          label="Result"
          value={form.grade}
          onChange={set("grade")}
          placeholder="8.7 CGPA, Distinction, Pass"
          required
        />
        <Field
          label="Valid until"
          type="date"
          value={form.valid_until}
          onChange={set("valid_until")}
          hint="Leave blank if it never expires"
        />
      </div>

      {error && <Notice tone="altered">{error}</Notice>}

      <Button type="submit" loading={busy}>
        Sign and issue
      </Button>
    </form>
  );
}

/* --- issued list ------------------------------------------------------------------------------ */

export function CertificateList({
  certificates,
  privateKey,
  institutionId,
  onChanged,
  onShowQr,
}: {
  certificates: Certificate[];
  privateKey: CryptoKey;
  institutionId: string;
  onChanged: () => void;
  onShowQr: (certId: string) => void;
}) {
  const [revoking, setRevoking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function revoke(cert: Certificate) {
    const reason = window.prompt(
      `Withdraw the certificate issued to ${cert.recipient_name}?\n\nThis is permanent and will be visible to anyone who checks it. Give a reason:`,
    );
    if (!reason?.trim()) return;

    setRevoking(cert.cert_id);
    setError(null);
    try {
      const revoked_at = new Date().toISOString();
      const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      // Withdrawal is signed too, so a stolen portal session is not by itself enough to
      // invalidate somebody's credential.
      const signature = await sign(
        privateKey,
        canonicalRevocationPayload({
          cert_id: cert.cert_id,
          institution_id: institutionId,
          nonce,
          reason: reason.trim(),
          revoked_at,
        }),
      );

      await api("/portal/revocations", {
        method: "POST",
        auth: true,
        body: { cert_id: cert.cert_id, reason: reason.trim(), revoked_at, nonce, signature },
      });
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not withdraw that certificate.");
    } finally {
      setRevoking(null);
    }
  }

  // An empty board is a real state on a station concourse, not a blank slate: the housing is
  // there, the slots are there, nothing is posted yet.
  if (certificates.length === 0) {
    return (
      <Board title="Issued certificates" note="None posted">
        <div className="flex flex-col items-center gap-5 px-6 py-14 text-center">
          <span aria-hidden className="flex gap-[3px]">
            {Array.from({ length: 5 }, (_, i) => (
              <span
                key={i}
                className="flap flap-empty flap-hinge"
                style={{ width: "1.4rem", height: "2.1rem" }}
              />
            ))}
          </span>
          <div>
            <p className="text-[15px] font-semibold text-[var(--board-ink)]">Nothing posted yet</p>
            <p className="mt-1.5 text-[13px] text-[var(--board-ink-2)]">
              The first certificate you issue appears on this board.
            </p>
          </div>
        </div>
      </Board>
    );
  }

  return (
    <div className="space-y-3">
      {error && <Notice tone="altered">{error}</Notice>}

      <div style={{ ["--board-cols" as string]: "minmax(0,1fr) auto" }}>
        <Board
          title="Issued certificates"
          note={`${certificates.length} posted`}
        >
          {certificates.map((cert) => (
            <div
              key={cert.cert_id}
              className="board-row flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-6"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="text-[15px] font-semibold text-[var(--board-ink)]">
                    {cert.recipient_name}
                  </h3>
                  {cert.revoked && (
                    <span
                      className="signage border px-1.5 py-0.5"
                      style={{
                        color: "var(--withdrawn-board)",
                        borderColor: "var(--withdrawn-board)",
                      }}
                    >
                      Withdrawn
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[13px] text-[var(--board-ink-2)]">
                  {cert.course} · {cert.grade}
                </p>
                <p className="code mt-2 text-[12px] text-[var(--board-ink-2)]">{cert.cert_id}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <BoardAction onClick={() => onShowQr(cert.cert_id)}>QR</BoardAction>
                <BoardAction
                  href={`/api/certificates/${encodeURIComponent(cert.cert_id)}/pdf`}
                >
                  PDF
                </BoardAction>
                {!cert.revoked && (
                  <BoardAction
                    onClick={() => void revoke(cert)}
                    disabled={revoking === cert.cert_id}
                    tone="var(--altered-board)"
                  >
                    {revoking === cert.cert_id ? "Withdrawing" : "Withdraw"}
                  </BoardAction>
                )}
              </div>
            </div>
          ))}
        </Board>
      </div>
    </div>
  );
}

/** A small key on the board's own surface, for row-level actions. */
function BoardAction({
  children,
  onClick,
  href,
  disabled,
  tone = "var(--board-ink)",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  tone?: string;
}) {
  const className =
    "signage inline-flex h-8 items-center rounded-[var(--radius-flap)] border px-3 transition-colors duration-100 disabled:opacity-40";
  const style = { color: tone, borderColor: "var(--board-rule)" };

  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className} style={style}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={className} style={style}>
      {children}
    </button>
  );
}
