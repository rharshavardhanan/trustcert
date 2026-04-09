import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { apiFetch, API_BASE } from "../api";
import type { VerifyResult } from "../types";
import "./verify.css";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.mjs?url";

const DEMO_PW = import.meta.env.VITE_DEMO_PASSWORD || "trustcert-demo";
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

function parseCertIdFromText(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (t.startsWith("{") && t.endsWith("}")) {
    try {
      const j = JSON.parse(t) as { cert_id?: string };
      if (j.cert_id) return String(j.cert_id);
    } catch {
      // ignore
    }
  }
  const m = t.match(/TC-[0-9A-F]{16,64}/i);
  if (m) return m[0].toUpperCase();
  const u = t.match(/\/verify\/(TC-[0-9A-F]{16,64})/i);
  if (u?.[1]) return u[1].toUpperCase();
  return null;
}

function decodeCertIdFromImageData(img: ImageData): string | null {
  const codeNormal = jsQR(img.data, img.width, img.height, {
    inversionAttempts: "dontInvert",
  });
  if (codeNormal?.data) {
    const certId = parseCertIdFromText(codeNormal.data);
    if (certId) return certId;
  }
  const codeInverted = jsQR(img.data, img.width, img.height, {
    inversionAttempts: "attemptBoth",
  });
  if (!codeInverted?.data) return null;
  return parseCertIdFromText(codeInverted.data);
}

async function extractFromImageBlob(blob: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return decodeCertIdFromImageData(img);
}

async function extractFromPdfBlob(blob: Blob): Promise<string | null> {
  const ab = await blob.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: ab }).promise;
  const scales = [2.0, 2.8, 3.5];
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
    const page = await doc.getPage(pageNum);
    for (const scale of scales) {
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      await page.render({ canvasContext: ctx as any, viewport }).promise;
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const certId = decodeCertIdFromImageData(img);
      if (certId) return certId;
    }
  }
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
    const page = await doc.getPage(pageNum);
    const tc = await page.getTextContent();
    const text = tc.items
      .map((it) => ("str" in it ? String(it.str) : ""))
      .join(" ");
    const certId = parseCertIdFromText(text);
    if (certId) return certId;
  }
  return null;
}

export function VerifyPage() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<VerifyResult | null>(null);
  const [demoId, setDemoId] = useState<string | null>(null);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    apiFetch("/demo/first-cert-id")
      .then((r) => r.json())
      .then((d: { cert_id: string }) => setDemoId(d.cert_id))
      .catch(() => {});
  }, []);

  async function verifyById(certId: string) {
    setLoading(true);
    setData(null);
    try {
      const r = await apiFetch(`/verify/${encodeURIComponent(certId)}`);
      setData(await r.json());
    } catch {
      setData({
        valid: false,
        status: "NOT_FOUND",
        message: "Could not reach TrustCert server. Is the API running?",
      });
    }
    setLoading(false);
  }

  function onVerify() {
    const v = input.trim();
    if (v) void verifyById(v);
  }

  async function onPickFile(f: File) {
    setUploadMsg("Reading file and extracting certificate ID...");
    setData(null);
    try {
      const type = f.type.toLowerCase();
      let certId: string | null = null;
      if (type.includes("pdf") || f.name.toLowerCase().endsWith(".pdf")) {
        certId = await extractFromPdfBlob(f);
      } else if (type.startsWith("image/")) {
        certId = await extractFromImageBlob(f);
      }
      if (!certId) {
        setUploadMsg("Could not find certificate ID from this file.");
        return;
      }
      setInput(certId);
      setUploadMsg(`Extracted ${certId}. Verifying...`);
      await verifyById(certId);
      setUploadMsg(`Extracted and verified ${certId}.`);
    } catch {
      setUploadMsg("Could not read that file. Try another PDF/image.");
    }
  }

  function loadDemoTampered() {
    if (!demoId) return;
    setData({
      valid: false,
      status: "TAMPERED",
      message:
        "Signature verification failed — certificate data has been tampered with",
      cert_id: demoId,
      hash_matches: false,
      signature_valid: false,
      payload_hash:
        "a3f9c2b7e1d408471c9a2b3e4f506172839405b6c7d8e9f0a1b2c3d4e5f60718",
      recomputed_hash:
        "ff1e2d3c4b5a69788796a5b4c3d2e1f00102030405060708090a0b0c0d0e0f10",
      issued_at: new Date().toISOString(),
    });
  }

  async function loadDemoRevoked() {
    if (!demoId) return;
    const lr = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        institution_id: "INST-VIT",
        password: DEMO_PW,
      }),
    });
    if (lr.ok) {
      const { access_token } = (await lr.json()) as { access_token: string };
      const headers = new Headers({
        "Content-Type": "application/json",
        Authorization: `Bearer ${access_token}`,
      });
      await fetch(`${API_BASE}/revoke`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          institution_id: "INST-VIT",
          cert_id: demoId,
          reason: "Demo revocation",
        }),
      });
    }
    await verifyById(demoId);
  }

  return (
    <>
      <div className="verify-hero">
        <div className="verify-hero-eyebrow">Certificate verifier</div>
        <h1>
          Is this certificate <em>real?</em>
        </h1>
        <p>
          Enter a certificate ID to cryptographically verify any TrustCert-issued
          credential.
        </p>
        <div className="search-box">
          <label htmlFor="cert-verify-input" className="sr-only">
            Certificate ID
          </label>
          <input
            id="cert-verify-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onVerify()}
            placeholder={
              demoId
                ? `e.g. ${demoId}`
                : "Enter certificate ID (e.g. TC-…)"
            }
          />
          <button type="button" onClick={onVerify}>
            Verify →
          </button>
        </div>
        <div className="upload-box">
          <label htmlFor="verify-upload" className="sr-only">
            Upload certificate PDF or image
          </label>
          <input
            id="verify-upload"
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onPickFile(f);
            }}
          />
          <button type="button" className="upload-btn" onClick={() => fileRef.current?.click()}>
            Upload PDF / photo
          </button>
          {uploadMsg && <div className="upload-msg">{uploadMsg}</div>}
        </div>
      </div>

      <div className="verify-content">
        <div className="demo-banner">
          <div className="demo-text">
            <strong>Demo:</strong> sample data is seeded on first API start. Try
            the buttons below.
          </div>
          <div className="demo-btns">
            <button
              type="button"
              className="demo-btn demo-btn-normal"
              disabled={!demoId}
              onClick={() => demoId && void verifyById(demoId)}
            >
              Verify valid certificate
            </button>
            <button
              type="button"
              className="demo-btn demo-btn-normal"
              disabled={!demoId}
              onClick={loadDemoTampered}
            >
              Simulate tampered
            </button>
            <button
              type="button"
              className="demo-btn demo-btn-revoke"
              disabled={!demoId}
              onClick={() => void loadDemoRevoked()}
            >
              Simulate revoked
            </button>
          </div>
        </div>

        <div className={`result-wrapper${loading || data ? " show" : ""}`}>
          {loading && (
            <div className="loading">
              <div className="spinner" />
              <div>Verifying cryptographic signature…</div>
            </div>
          )}
          {!loading && data && <VerifyResultView data={data} />}
        </div>
      </div>
    </>
  );
}

function VerifyResultView({ data }: { data: VerifyResult }) {
  if (data.valid) {
    const issued = new Date(data.issued_at ?? "").toLocaleString("en-IN", {
      dateStyle: "long",
      timeStyle: "short",
    });
    const validUntil = data.valid_until
      ? new Date(data.valid_until).toLocaleDateString("en-IN", {
          dateStyle: "long",
        })
      : "No expiry set";

    return (
      <>
        <div className="result-hero verified">
          <div className="rh-top">
            <div>
              <div className="rh-title" style={{ color: "var(--success)" }}>
                Certificate verified
              </div>
              <div className="rh-sub">{data.message}</div>
            </div>
          </div>
          <table className="fields-table">
            <tbody>
              <tr>
                <td>Recipient</td>
                <td>{data.recipient_name}</td>
              </tr>
              <tr>
                <td>Student ID</td>
                <td>{data.recipient_id}</td>
              </tr>
              <tr>
                <td>Title / purpose</td>
                <td>{data.course}</td>
              </tr>
              <tr>
                <td>Grade</td>
                <td>{data.grade}</td>
              </tr>
              <tr>
                <td>Issued by</td>
                <td>{data.institution}</td>
              </tr>
              <tr>
                <td>Institution domain</td>
                <td>
                  {data.institution_domain}{" "}
                  {data.domain_verified ? "✓" : ""}
                </td>
              </tr>
              <tr>
                <td>Issued at</td>
                <td>{issued}</td>
              </tr>
              <tr>
                <td>Valid until</td>
                <td>{validUntil}</td>
              </tr>
              <tr>
                <td>Certificate ID</td>
                <td style={{ fontFamily: "monospace", fontSize: 12 }}>
                  {data.cert_id}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="two-col">
          <div className="info-card">
            <div className="card-title">Cryptographic checks</div>
            <div className="check-row">
              <div
                className={`check-dot ${data.hash_matches ? "dot-ok" : "dot-fail"}`}
              />
              <div>
                <div className="check-label">
                  SHA-256 hash {data.hash_matches ? "matches" : "MISMATCH"}
                </div>
              </div>
            </div>
            <div className="check-row">
              <div
                className={`check-dot ${data.signature_valid ? "dot-ok" : "dot-fail"}`}
              />
              <div>
                <div className="check-label">
                  ECDSA signature{" "}
                  {data.signature_valid ? "valid" : "INVALID"}
                </div>
              </div>
            </div>
            <div className="check-row">
              <div className="check-dot dot-ok" />
              <div>
                <div className="check-label">Not in revocation list</div>
              </div>
            </div>
          </div>
          <div className="info-card">
            <div className="card-title">Hash verification</div>
            <div className="hash-label">Original payload hash</div>
            <div className="hash-value">{data.payload_hash}</div>
            <div className="hash-label" style={{ marginTop: 12 }}>
              Recomputed hash
            </div>
            <div className="hash-value">{data.recomputed_hash}</div>
            <div className="hash-match ok">✓ Hashes match</div>
          </div>
        </div>

        <div className="info-card">
          <div className="card-title">Institution public key</div>
          <div className="hash-value" style={{ fontSize: 11, lineHeight: 1.6 }}>
            {data.public_key_used}
          </div>
        </div>
      </>
    );
  }

  const titles: Record<string, string> = {
    TAMPERED: "Certificate tampered",
    REVOKED: "Certificate revoked",
    NOT_FOUND: "Certificate not found",
    ISSUER_NOT_FOUND: "Issuer unknown",
    ISSUER_SUSPENDED: "Issuer inactive",
  };

  return (
    <>
      <div className="result-hero fail">
        <div className="rh-top">
          <div>
            <div className="rh-title" style={{ color: "var(--danger)" }}>
              {titles[data.status] ?? "Verification failed"}
            </div>
            <div className="rh-sub">{data.message}</div>
          </div>
        </div>
      </div>

      {data.status === "TAMPERED" && (
        <>
          <div className="warning-banner">
            <strong>Warning:</strong> The certificate data does not match the
            signed record.
          </div>
          <div className="two-col">
            <div className="info-card">
              <div className="card-title">What failed</div>
              <div className="check-row">
                <div
                  className={`check-dot ${data.hash_matches ? "dot-ok" : "dot-fail"}`}
                />
                <div className="check-label">
                  SHA-256 {data.hash_matches ? "matches" : "MISMATCH"}
                </div>
              </div>
              <div className="check-row">
                <div
                  className={`check-dot ${data.signature_valid ? "dot-ok" : "dot-fail"}`}
                />
                <div className="check-label">
                  ECDSA {data.signature_valid ? "valid" : "INVALID"}
                </div>
              </div>
            </div>
            <div className="info-card">
              <div className="card-title">Hash comparison</div>
              <div className="hash-label">Stored hash</div>
              <div className="hash-value">{data.payload_hash ?? "—"}</div>
              <div className="hash-label" style={{ marginTop: 10 }}>
                Recomputed hash
              </div>
              <div className="hash-value">{data.recomputed_hash ?? "—"}</div>
              <div className="hash-match fail">✗ Hashes differ</div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
