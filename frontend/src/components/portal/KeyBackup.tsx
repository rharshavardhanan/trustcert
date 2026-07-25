/**
 * The forced backup gate.
 *
 * The institution's private key exists in exactly one place: this browser's IndexedDB. Clearing
 * site data destroys it, and because the server never had a copy, nothing can bring it back. That
 * makes an unbacked-up key a live hazard rather than a nagging todo, so issuing stays blocked
 * until a backup has actually been downloaded.
 *
 * The gate is honest about what it cannot guarantee: it can confirm a file was generated and
 * offered for download, not that the user kept it. The confirmation checkbox is doing real work
 * here, not theatre.
 */

import { useState } from "react";
import { api } from "../../lib/api";
import { createKeyBackup, restoreKeyBackup, type KeyBackupFile } from "../../lib/crypto";
import { saveKey } from "../../lib/keystore";
import { Button, Field, Notice } from "../ui";

const MIN_PASSPHRASE = 10;

export function KeyBackupGate({
  privateKey,
  institution,
  onComplete,
}: {
  privateKey: CryptoKey;
  institution: { id: string; name: string };
  onComplete: () => void;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [downloaded, setDownloaded] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const passphraseProblem =
    passphrase.length > 0 && passphrase.length < MIN_PASSPHRASE
      ? `Use at least ${MIN_PASSPHRASE} characters.`
      : confirmPassphrase.length > 0 && passphrase !== confirmPassphrase
        ? "The two passphrases do not match."
        : null;

  const canDownload =
    passphrase.length >= MIN_PASSPHRASE && passphrase === confirmPassphrase && !busy;

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const backup = await createKeyBackup(privateKey, passphrase, institution);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `trustcert-key-${institution.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setDownloaded(true);
    } catch {
      setError("The backup file could not be created. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await api("/portal/key-backup-confirmed", { method: "POST", auth: true });
      onComplete();
    } catch {
      setError("Could not record the backup. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div className="panel space-y-6 p-6">
      <div>
        <p className="signage text-[var(--ink-3)]">Step one</p>
        <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em]">Back up your signing key</h2>
        <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--ink-2)]">
          Your key was generated here and never sent to us. That is what stops anyone, including
          TrustCert, from issuing certificates in {institution.name}'s name.
        </p>
      </div>

      <Notice tone="withdrawn" title="There is no recovery">
        If this browser's data is cleared and you have no backup, {institution.name} can never issue
        or withdraw a certificate again. Already-issued certificates keep verifying.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Backup passphrase"
          type="password"
          autoComplete="new-password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          hint={`At least ${MIN_PASSPHRASE} characters. Not your portal password.`}
        />
        <Field
          label="Confirm passphrase"
          type="password"
          autoComplete="new-password"
          value={confirmPassphrase}
          onChange={(e) => setConfirmPassphrase(e.target.value)}
          error={passphraseProblem ?? undefined}
        />
      </div>

      <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
        The file is encrypted with this passphrase. We cannot reset it, so store it somewhere you
        will still have access to next year.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void download()} disabled={!canDownload} loading={busy && !downloaded}>
          Download backup
        </Button>
        {downloaded && (
          <span className="signage text-[var(--real)]">Backup file created</span>
        )}
      </div>

      {downloaded && (
        <div className="space-y-4 border-t border-[var(--rule)] pt-5">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-[var(--ink-2)]">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--ink)]"
            />
            <span>
              I have saved this file somewhere safe and I know the passphrase. I understand it
              cannot be recovered.
            </span>
          </label>
          <Button onClick={() => void confirm()} disabled={!acknowledged} loading={busy}>
            Start issuing certificates
          </Button>
        </div>
      )}

      {error && <Notice tone="altered">{error}</Notice>}
    </div>
  );
}

/**
 * Restore path: the institution is registered on the server but this browser has no key, because
 * it is a different machine or the profile was cleared.
 */
export function KeyRestore({
  institutionId,
  onRestored,
}: {
  institutionId: string;
  onRestored: (key: CryptoKey) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function restore() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const parsed = JSON.parse(await file.text()) as KeyBackupFile;
      const { privateKey, institutionId: fileInstitution } = await restoreKeyBackup(
        parsed,
        passphrase,
      );

      // Loading another institution's key would produce signatures that fail server-side with a
      // confusing "signature does not match" error. Catch it here where it can be explained.
      if (fileInstitution !== institutionId) {
        setError(
          `This backup belongs to ${fileInstitution}, but you are signed in as ${institutionId}.`,
        );
        return;
      }

      await saveKey(institutionId, privateKey);
      onRestored(privateKey);
    } catch (e) {
      setError(
        e instanceof Error && e.message.startsWith("Wrong passphrase")
          ? e.message
          : "That file is not a valid TrustCert key backup.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel space-y-5 p-6" style={{ borderTop: "3px solid var(--withdrawn)" }}>
      <div>
        <p className="signage text-[var(--withdrawn)]">Key missing</p>
        <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em]">
          This browser has no signing key
        </h2>
        <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--ink-2)]">
          You are signed in, but the key that signs certificates is not on this device. Restore it
          from your encrypted backup to continue.
        </p>
      </div>

      <div className="space-y-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="restore-file" className="signage text-[var(--ink-2)]">
            Backup file
          </label>
          <input
            id="restore-file"
            type="file"
            accept="application/json,.json"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="rounded-[var(--radius-panel)] border border-[var(--rule-strong)] bg-[var(--concourse-raised)]
              p-2.5 text-sm file:mr-3 file:rounded-[var(--radius-flap)] file:border file:border-[var(--rule-strong)]
              file:bg-[var(--concourse-sunken)] file:px-3 file:py-1.5 file:text-[13px] file:text-[var(--ink)]"
          />
        </div>

        <Field
          label="Backup passphrase"
          type="password"
          autoComplete="current-password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
        />
      </div>

      {error && <Notice tone="altered">{error}</Notice>}

      <Button onClick={() => void restore()} disabled={!file || !passphrase || busy} loading={busy}>
        Restore signing key
      </Button>
    </div>
  );
}
