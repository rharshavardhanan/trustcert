/**
 * Browser-side signing. The institution's private key is generated here and never leaves the
 * device, so this file is the only place a certificate can actually be signed.
 *
 * `canonicalCertPayload` must produce bytes identical to `backend/crypto_engine.py`. Two details
 * carry that:
 *
 *   - Keys are sorted and there is no whitespace, matching Python's
 *     `json.dumps(..., sort_keys=True, separators=(",", ":"))`.
 *   - Python is configured with `ensure_ascii=False` so it emits literal non-ASCII characters,
 *     the way `JSON.stringify` already does. With Python's default, a name like "José" would sign
 *     here and fail verification there, reported to the user as "tampered".
 *
 * backend/tests/test_crypto_interop.py signs with Node's WebCrypto and verifies in Python to keep
 * these two implementations honest.
 */

const CURVE = "P-256";
const ALGO = { name: "ECDSA", namedCurve: CURVE } as const;
const SIGN_ALGO = { name: "ECDSA", hash: "SHA-256" } as const;

export const SIGNED_FIELDS = [
  "cert_id",
  "recipient_name",
  "recipient_id",
  "course",
  "grade",
  "institution",
  "institution_id",
  "issued_at",
  "valid_until",
] as const;

export type CertFields = Record<(typeof SIGNED_FIELDS)[number], string>;

export function canonicalCertPayload(fields: Partial<CertFields>): string {
  const ordered: Record<string, string> = {};
  for (const key of [...SIGNED_FIELDS].sort()) ordered[key] = fields[key] ?? "";
  return JSON.stringify(ordered);
}

export function canonicalRevocationPayload(input: {
  cert_id: string;
  institution_id: string;
  nonce: string;
  reason: string;
  revoked_at: string;
}): string {
  return JSON.stringify({
    cert_id: input.cert_id,
    institution_id: input.institution_id,
    nonce: input.nonce,
    reason: input.reason,
    revoked_at: input.revoked_at,
  });
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

// Typed as Uint8Array<ArrayBuffer> rather than the default Uint8Array<ArrayBufferLike>: WebCrypto's
// BufferSource excludes SharedArrayBuffer-backed views, and allocating the buffer explicitly
// satisfies that without casting.
function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function generateKeypair(): Promise<CryptoKeyPair> {
  // Extractable, because the key must be exportable for the encrypted backup. A non-extractable
  // key would be marginally safer against script access but would make loss of the browser
  // profile permanently unrecoverable, with no backup possible at all.
  return crypto.subtle.generateKey(ALGO, true, ["sign", "verify"]);
}

export async function exportPublicKeySpki(key: CryptoKey): Promise<string> {
  return toBase64(await crypto.subtle.exportKey("spki", key));
}

/** Signs and returns base64 of raw r||s, which is the only format the backend accepts. */
export async function sign(privateKey: CryptoKey, payload: string): Promise<string> {
  const data = new TextEncoder().encode(payload);
  return toBase64(await crypto.subtle.sign(SIGN_ALGO, privateKey, data));
}

export async function verify(
  publicKey: CryptoKey,
  payload: string,
  signatureB64: string,
): Promise<boolean> {
  const data = new TextEncoder().encode(payload);
  return crypto.subtle.verify(SIGN_ALGO, publicKey, fromBase64(signatureB64), data);
}

export async function exportPrivateKeyJwk(key: CryptoKey): Promise<JsonWebKey> {
  return crypto.subtle.exportKey("jwk", key);
}

export async function importPrivateKeyJwk(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", jwk, ALGO, true, ["sign"]);
}

/* --- encrypted key backup -------------------------------------------------------------------
 *
 * The private key is wrapped with a key derived from a user passphrase (PBKDF2-SHA256, then
 * AES-GCM) so the downloaded file is useless to anyone who finds it without the passphrase.
 */

const PBKDF2_ITERATIONS = 310_000; // OWASP guidance for PBKDF2-HMAC-SHA256
const BACKUP_FORMAT = "trustcert-key-backup-v1";

export interface KeyBackupFile {
  format: typeof BACKUP_FORMAT;
  institution_id: string;
  institution_name: string;
  created_at: string;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  ciphertext: string;
}

async function deriveWrappingKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function createKeyBackup(
  privateKey: CryptoKey,
  passphrase: string,
  institution: { id: string; name: string },
): Promise<KeyBackupFile> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const wrappingKey = await deriveWrappingKey(passphrase, salt, PBKDF2_ITERATIONS);
  const jwk = await exportPrivateKeyJwk(privateKey);

  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    wrappingKey,
    new TextEncoder().encode(JSON.stringify(jwk)),
  );

  return {
    format: BACKUP_FORMAT,
    institution_id: institution.id,
    institution_name: institution.name,
    created_at: new Date().toISOString(),
    kdf: {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: PBKDF2_ITERATIONS,
      salt: toBase64(salt.buffer),
    },
    cipher: { name: "AES-GCM", iv: toBase64(iv.buffer) },
    ciphertext: toBase64(ciphertext),
  };
}

export async function restoreKeyBackup(
  file: KeyBackupFile,
  passphrase: string,
): Promise<{ privateKey: CryptoKey; institutionId: string }> {
  if (file?.format !== BACKUP_FORMAT) {
    throw new Error("This is not a TrustCert key backup file.");
  }

  const wrappingKey = await deriveWrappingKey(
    passphrase,
    fromBase64(file.kdf.salt),
    file.kdf.iterations,
  );

  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(file.cipher.iv) },
      wrappingKey,
      fromBase64(file.ciphertext),
    );
  } catch {
    // AES-GCM authentication failure. The passphrase is wrong, or the file was altered; the two
    // are indistinguishable here and the distinction would not help the user anyway.
    throw new Error("Wrong passphrase, or this backup file is damaged.");
  }

  const jwk = JSON.parse(new TextDecoder().decode(plaintext)) as JsonWebKey;
  return { privateKey: await importPrivateKeyJwk(jwk), institutionId: file.institution_id };
}
