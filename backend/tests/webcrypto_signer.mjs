// Browser-equivalent signing helper for the Python test suite.
//
// Node's webcrypto is the same API surface the portal uses, so signatures produced here exercise
// the real interop path: raw r||s output and JS unicode handling, both of which differ from
// Python's defaults and both of which fail silently when mismatched.
import { webcrypto } from "node:crypto";

const SIGNED_FIELDS = [
  "cert_id", "recipient_name", "recipient_id", "course", "grade",
  "institution", "institution_id", "issued_at", "valid_until",
];

// Must stay byte-identical to backend/crypto_engine.py:canonical_payload.
function canonicalCertPayload(fields) {
  const ordered = {};
  for (const k of [...SIGNED_FIELDS].sort()) ordered[k] = fields[k] ?? "";
  return JSON.stringify(ordered);
}

function canonicalRevocationPayload(f) {
  return JSON.stringify({
    cert_id: f.cert_id,
    institution_id: f.institution_id,
    nonce: f.nonce,
    reason: f.reason,
    revoked_at: f.revoked_at,
  });
}

const b64 = (b) => Buffer.from(b).toString("base64");
const readStdin = async () => {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
};

async function importPrivate(jwk) {
  return webcrypto.subtle.importKey(
    "jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"],
  );
}

async function sign(key, text) {
  const sig = await webcrypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(text),
  );
  return b64(sig);
}

const command = process.argv[2];
const input = await readStdin();

if (command === "keygen") {
  const kp = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  console.log(JSON.stringify({
    jwk: await webcrypto.subtle.exportKey("jwk", kp.privateKey),
    spki_b64: b64(await webcrypto.subtle.exportKey("spki", kp.publicKey)),
  }));
} else if (command === "sign-cert") {
  const key = await importPrivate(input.jwk);
  const payload = canonicalCertPayload(input.fields);
  console.log(JSON.stringify({ payload, signature: await sign(key, payload) }));
} else if (command === "sign-revocation") {
  const key = await importPrivate(input.jwk);
  const payload = canonicalRevocationPayload(input.fields);
  console.log(JSON.stringify({ payload, signature: await sign(key, payload) }));
} else if (command === "sign-raw") {
  const key = await importPrivate(input.jwk);
  console.log(JSON.stringify({ signature: await sign(key, input.text) }));
} else {
  console.error(`unknown command: ${command}`);
  process.exit(1);
}
