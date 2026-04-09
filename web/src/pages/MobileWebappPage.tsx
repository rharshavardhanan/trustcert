import jsQR from "jsqr";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../api";
import type { VerifyResult } from "../types";
import { ScanPage } from "./ScanPage";

// pdfjs-dist (ESM)
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

type Extracted = { certId: string; source: string };

function parseCertIdFromText(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  // JSON QR payload (from backend)
  if (t.startsWith("{") && t.endsWith("}")) {
    try {
      const j = JSON.parse(t) as { cert_id?: string };
      if (j.cert_id) return String(j.cert_id);
    } catch {
      // ignore
    }
  }
  // Direct cert ID
  const m = t.match(/TC-[0-9A-F]{16,64}/i);
  if (m) return m[0].toUpperCase();
  // URL payloads (e.g. .../verify/TC-...)
  const u = t.match(/\/verify\/(TC-[0-9A-F]{16,64})/i);
  if (u?.[1]) return u[1].toUpperCase();
  return null;
}

function decodeCertIdFromImageData(
  img: ImageData,
): string | null {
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

async function extractFromImageBlob(blob: Blob): Promise<Extracted | null> {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const certId = decodeCertIdFromImageData(img);
  return certId ? { certId, source: "image QR" } : null;
}

async function extractFromPdfBlob(blob: Blob): Promise<Extracted | null> {
  const ab = await blob.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: ab }).promise;
  // 1) Try QR decode across pages/scales.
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
      if (certId) return { certId, source: "PDF QR" };
    }
  }

  // 2) Fallback for compact/no-QR templates: parse text for Certificate ID.
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
    const page = await doc.getPage(pageNum);
    const tc = await page.getTextContent();
    const text = tc.items
      .map((it) => ("str" in it ? String(it.str) : ""))
      .join(" ");
    const certId = parseCertIdFromText(text);
    if (certId) return { certId, source: "PDF text" };
  }
  return null;
}

export function MobileWebappPage() {
  const [activeTab, setActiveTab] = useState<"scan" | "upload">("scan");
  const [busy, setBusy] = useState(false);
  const [extracted, setExtracted] = useState<Extracted | null>(null);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const verifyAndRender = useCallback(async (certId: string) => {
    setBusy(true);
    setResult(null);
    try {
      const r = await apiFetch(`/verify/${encodeURIComponent(certId)}`);
      setResult(await r.json());
    } catch {
      setResult({
        valid: false,
        status: "NOT_FOUND",
        message: "Could not reach TrustCert server",
      });
    }
    setBusy(false);
  }, []);

  useEffect(() => {
    if (extracted) void verifyAndRender(extracted.certId);
  }, [extracted, verifyAndRender]);

  const summary = useMemo(() => {
    if (!result) return null;
    if (busy) return null;
    return result.valid
      ? `Verified ✓ (${result.institution} → ${result.recipient_name})`
      : `${result.status}: ${result.message}`;
  }, [result, busy]);

  async function onPickFile(f: File) {
    setBusy(true);
    setExtracted(null);
    setResult(null);
    try {
      const type = f.type.toLowerCase();
      let ext: Extracted | null = null;
      if (type.includes("pdf") || f.name.toLowerCase().endsWith(".pdf")) {
        ext = await extractFromPdfBlob(f);
      } else if (type.startsWith("image/")) {
        ext = await extractFromImageBlob(f);
      }
      if (!ext) {
        setBusy(false);
        setResult({
          valid: false,
          status: "NOT_FOUND",
          message:
            "No QR code detected. Try a clearer image, or use the Scan tab / manual verify.",
        });
        return;
      }
      setExtracted(ext);
    } catch {
      setResult({
        valid: false,
        status: "NOT_FOUND",
        message: "Could not read that file. Try another image/PDF.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="container" style={{ padding: "18px 0" }}>
        <h1 style={{ fontFamily: "var(--font)", fontSize: 26, fontWeight: 900 }}>
          Mobile verification webapp
        </h1>
        <p style={{ color: "var(--ink2)", marginTop: 6, maxWidth: 820 }}>
          Anyone can verify by scanning a QR code, or by uploading an image/PDF
          that contains the verification QR.
        </p>

        <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="cta secondary"
            onClick={() => setActiveTab("scan")}
            style={{ opacity: activeTab === "scan" ? 1 : 0.7 }}
          >
            Scan QR
          </button>
          <button
            type="button"
            className="cta secondary"
            onClick={() => setActiveTab("upload")}
            style={{ opacity: activeTab === "upload" ? 1 : 0.7 }}
          >
            Upload image / PDF
          </button>
        </div>
      </div>

      {activeTab === "scan" ? (
        <ScanPage />
      ) : (
        <div className="container" style={{ padding: "0 0 80px" }}>
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ fontFamily: "var(--font)", fontSize: 16, fontWeight: 900 }}>
              Upload a certificate file
            </h3>
            <p style={{ color: "var(--ink3)", fontSize: 13, marginTop: 6 }}>
              Supported: PNG/JPG images and PDFs. We try to find a QR code inside
              the file and verify it.
            </p>
            <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onPickFile(f);
                }}
              />
              <button
                type="button"
                className="cta primary"
                onClick={() => fileRef.current?.click()}
              >
                Choose file →
              </button>
            </div>

            {busy && (
              <p style={{ marginTop: 12, color: "var(--ink2)" }}>
                Extracting QR and verifying…
              </p>
            )}

            {extracted && (
              <div style={{ marginTop: 12, color: "var(--ink2)", fontSize: 13 }}>
                Extracted <strong>{extracted.certId}</strong> ({extracted.source})
              </div>
            )}

            {summary && (
              <div style={{ marginTop: 12, color: "var(--ink)", fontSize: 13 }}>
                <strong>Result:</strong> {summary}
              </div>
            )}

            {result?.valid && (
              <div style={{ marginTop: 12, fontSize: 13, color: "var(--ink2)" }}>
                <div>
                  <strong>Recipient:</strong> {result.recipient_name}
                </div>
                <div>
                  <strong>Recipient ID:</strong> {result.recipient_id}
                </div>
                <div>
                  <strong>Title / purpose:</strong> {result.course}
                </div>
                <div>
                  <strong>Grade / score:</strong> {result.grade}
                </div>
                <div>
                  <strong>Institution:</strong> {result.institution}
                </div>
                <div>
                  <strong>Institution domain:</strong> {result.institution_domain}
                </div>
                <div>
                  <strong>Issued at:</strong> {result.issued_at}
                </div>
                <div>
                  <strong>Valid until:</strong> {result.valid_until || "No expiry"}
                </div>
                <div>
                  <strong>Certificate:</strong> {result.cert_id}
                </div>
                <div>
                  <strong>SHA-256 hash:</strong> {result.payload_hash}
                </div>
                <div>
                  <strong>Recomputed hash:</strong> {result.recomputed_hash}
                </div>
                <div>
                  <strong>Hash match:</strong> {result.hash_matches ? "Yes" : "No"}
                </div>
                <div>
                  <strong>Signature valid:</strong> {result.signature_valid ? "Yes" : "No"}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

