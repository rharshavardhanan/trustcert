import jsQR from "jsqr";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import type { VerifyResult } from "../types";
import "./scan.css";

export function ScanPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scanningRef = useRef(true);
  const rafRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const verifyRef = useRef<(certId: string) => Promise<void>>(async () => {});

  const [hint, setHint] = useState("Initializing camera…");
  const [manualId, setManualId] = useState("");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(false);

  const verifyAndRender = useCallback(async (certId: string) => {
    setLoading(true);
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
    setLoading(false);
  }, []);

  verifyRef.current = verifyAndRender;

  const scanFrame = useCallback(() => {
    if (!scanningRef.current) return;
    const video = videoRef.current;
    if (!video || video.readyState !== video.HAVE_ENOUGH_DATA) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    ctx.drawImage(video, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: "dontInvert",
    });
    if (code) {
      scanningRef.current = false;
      setHint("QR detected — verifying…");
      const raw = code.data;
      void (async () => {
        try {
          const parsed = JSON.parse(raw) as { cert_id?: string };
          if (parsed.cert_id) await verifyRef.current(parsed.cert_id);
          else throw new Error("no cert_id");
        } catch {
          try {
            await verifyRef.current(raw.trim());
          } catch {
            setResult({
              valid: false,
              status: "NOT_FOUND",
              message: "Could not parse QR code data",
            });
          }
        }
      })();
      return;
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "environment",
            width: { ideal: 640 },
            height: { ideal: 640 },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play();
        }
        setHint("Align QR code within the frame");
        scanningRef.current = true;
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch {
        setHint("Camera unavailable — use manual entry below");
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [scanFrame]);

  async function verifyManual() {
    const v = manualId.trim();
    if (!v) return;
    scanningRef.current = false;
    cancelAnimationFrame(rafRef.current);
    await verifyAndRender(v);
  }

  function resetScanner() {
    setResult(null);
    setManualId("");
    setHint("Align QR code within the frame");
    scanningRef.current = true;
    rafRef.current = requestAnimationFrame(scanFrame);
  }

  const cardClass = loading
    ? "pending"
    : result?.valid
      ? "verified"
      : "fail";

  return (
    <div className="scan-root">
      <div className="scan-app">
        <div className="scan-topbar">
          <div className="scan-logo">
            Trust<em>Cert</em> scanner
          </div>
        </div>

        <div className="scan-section">
          <div className="scan-label">Point camera at certificate QR</div>
          <div className="video-wrap">
            <video ref={videoRef} autoPlay playsInline muted />
            <div className="scan-overlay">
              <div className="scan-frame">
                <div className="scan-line" />
              </div>
            </div>
          </div>
          <p className="scan-hint">{hint}</p>
        </div>

        <div className="scan-manual">
          <div className="scan-divider">
            <span>or enter certificate ID manually</span>
          </div>
          <div className="scan-input-row">
            <label htmlFor="manual-cert-id" className="sr-only">
              Certificate ID
            </label>
            <input
              id="manual-cert-id"
              type="text"
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
              placeholder="TC-XXXXXXXXXXXXXXXX"
              onKeyDown={(e) => e.key === "Enter" && void verifyManual()}
            />
            <button type="button" className="scan-btn" onClick={() => void verifyManual()}>
              Verify
            </button>
          </div>
        </div>

        {(loading || result) && (
          <div className="result-section">
            <div className={`result-card ${cardClass}`}>
              <div className="result-header">
                {loading && (
                  <div className="loading-spinner" aria-hidden="true" />
                )}
                <div>
                  <div className="result-status">
                    {loading
                      ? "Verifying…"
                      : result?.valid
                        ? "Verified ✓"
                        : {
                            TAMPERED: "Tampered ✗",
                            REVOKED: "Revoked ✗",
                            NOT_FOUND: "Not found ✗",
                            ISSUER_NOT_FOUND: "Issuer unknown ✗",
                            ISSUER_SUSPENDED: "Issuer inactive ✗",
                          }[result?.status ?? "NOT_FOUND"] ?? result?.status}
                  </div>
                  <div className="result-msg">
                    {loading
                      ? "Checking cryptographic signature"
                      : result?.message}
                  </div>
                </div>
              </div>

              {!loading && result?.valid && (
                <div className="field-grid">
                  {(
                    [
                      ["Recipient", result.recipient_name],
                      ["Student ID", result.recipient_id],
                      ["Course", result.course],
                      ["Grade", result.grade],
                      ["Issued by", result.institution],
                      ["Domain", result.institution_domain],
                    ] as const
                  ).map(([label, val]) => (
                    <div key={label}>
                      <div className="field-label">{label}</div>
                      <div className="field-value">{val}</div>
                    </div>
                  ))}
                </div>
              )}

              {!loading && result && (
                <button type="button" className="scan-again" onClick={resetScanner}>
                  Scan another certificate
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
