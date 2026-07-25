/**
 * One verification surface for every route in: dropped file, pasted screenshot, typed ID, phone
 * camera, or a QR scan that lands on /verify/:certId directly.
 *
 * The previous build split these across /verify, /mobile and /scan, which meant a phone user who
 * landed on the desktop page had no camera and a desktop user on the mobile page had no
 * drag-and-drop. Capability, not URL, decides what is offered here.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Dropzone } from "../components/Dropzone";
import { VerifyResultView } from "../components/VerifyResult";
import { Button, Field, Notice, ResultSkeleton } from "../components/ui";
import { api, ApiError } from "../lib/api";
import {
  ExtractError,
  extractCertId,
  loadQrScanner,
  parseCertId,
  type ExtractSource,
} from "../lib/extract";
import type { VerifyResult } from "../lib/types";

const SOURCE_LABEL: Record<ExtractSource, string> = {
  "qr-code": "Code read from the QR square",
  "printed-text": "Code read from the printed reference",
};

export function VerifyPage() {
  const { certId: routeCertId } = useParams();
  const navigate = useNavigate();

  const [result, setResult] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string>();
  const [problem, setProblem] = useState<string | null>(null);
  const [source, setSource] = useState<ExtractSource | null>(null);
  const [manualId, setManualId] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [samples, setSamples] = useState<{ valid?: string; revoked?: string }>({});

  const verify = useCallback(
    async (certId: string, foundVia: ExtractSource | null = null) => {
      setBusy(true);
      setBusyLabel("Checking with the institution's key");
      setProblem(null);
      setResult(null);
      setSource(foundVia);
      try {
        setResult(await api<VerifyResult>(`/verify/${encodeURIComponent(certId)}`));
      } catch (e) {
        setProblem(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      } finally {
        setBusy(false);
        setBusyLabel(undefined);
      }
    },
    [],
  );

  // A QR scan or shared link lands on /verify/:certId, so verification starts without any
  // interaction at all.
  useEffect(() => {
    if (routeCertId) void verify(routeCertId);
  }, [routeCertId, verify]);

  useEffect(() => {
    api<{ valid?: string; revoked?: string }>("/demo/samples")
      .then(setSamples)
      .catch(() => {
        /* samples are a convenience; the page works without them */
      });
  }, []);

  const handleFile = useCallback(
    async (file: File) => {
      setBusy(true);
      setBusyLabel("Looking for the certificate code");
      setProblem(null);
      setResult(null);
      try {
        const { certId, source: foundVia } = await extractCertId(file);
        setManualId(certId);
        await verify(certId, foundVia);
      } catch (e) {
        setProblem(
          e instanceof ExtractError ? e.message : "That file could not be read. Try another copy.",
        );
        setShowManual(true);
        setBusy(false);
        setBusyLabel(undefined);
      }
    },
    [verify],
  );

  function submitManual(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseCertId(manualId) ?? manualId.trim().toUpperCase();
    if (parsed) {
      navigate(`/verify/${encodeURIComponent(parsed)}`);
      void verify(parsed);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-5 pt-12 pb-24">
      <div>
        <p className="signage text-[var(--ink-3)]">Check a certificate</p>
        <h1 className="mt-4 text-[2.4rem] leading-[1] font-semibold tracking-[-0.035em] md:text-5xl">
          Is this one real?
        </h1>
        <p className="mt-5 max-w-xl leading-relaxed text-[var(--ink-2)]">
          Drop the file in. Nothing is uploaded — the code is read on your device, and only that
          short code is sent to check it against the institution&rsquo;s signature.
        </p>
      </div>

      <div className="mt-9">
        <Dropzone onFile={handleFile} busy={busy} busyLabel={busyLabel} />
      </div>

      <div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="quiet" size="sm" onClick={() => setShowManual((v) => !v)}>
            {showManual ? "Hide the code field" : "Type the code instead"}
          </Button>
          <Button variant="quiet" size="sm" onClick={() => setScanning(true)}>
            Use the camera
          </Button>
        </div>
      </div>

      {showManual && (
        <form onSubmit={submitManual} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field
              label="Certificate code"
              mono
              placeholder="TC-0000-0000"
              value={manualId}
              onChange={(e) => setManualId(e.target.value)}
              autoCapitalize="characters"
              spellCheck={false}
            />
          </div>
          <Button type="submit" disabled={!manualId.trim() || busy}>
            Check it
          </Button>
        </form>
      )}

      {scanning && (
        <CameraScanner
          onClose={() => setScanning(false)}
          onFound={(certId) => {
            setScanning(false);
            setManualId(certId);
            void verify(certId, "qr-code");
          }}
        />
      )}

      <div className="mt-8 space-y-4">
        {problem && (
          <Notice tone="withdrawn" title="Could not read that">
            {problem}
          </Notice>
        )}

        {busy && !result && <ResultSkeleton />}

        {result && (
          <>
            {source && <p className="signage text-[var(--ink-3)]">{SOURCE_LABEL[source]}</p>}
            <VerifyResultView result={result} />
          </>
        )}

        {!busy && !result && !problem && (samples.valid || samples.revoked) && (
          <div className="border-t border-[var(--rule)] pt-7">
            <p className="signage text-[var(--ink-3)]">Nothing to hand?</p>
            <p className="mt-2.5 max-w-lg text-[14px] leading-relaxed text-[var(--ink-2)]">
              These are demonstration certificates issued to fictional people. They verify for
              real — the signatures are genuine — but no actual institution is involved.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {samples.valid && (
                <Button variant="panel" size="sm" onClick={() => void verify(samples.valid!)}>
                  Post a genuine one
                </Button>
              )}
              {samples.revoked && (
                <Button variant="panel" size="sm" onClick={() => void verify(samples.revoked!)}>
                  Post a withdrawn one
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Camera scanning, offered on any device that has one rather than gated behind a "mobile" route.
 * `facingMode: environment` requests the rear camera; on a laptop the browser falls back to the
 * only camera available.
 */
function CameraScanner({
  onClose,
  onFound,
}: {
  onClose: () => void;
  onFound: (certId: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let frame = 0;
    let cancelled = false;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const jsQR = await loadQrScanner();

        const tick = () => {
          if (cancelled || !ctx || video.readyState !== video.HAVE_ENOUGH_DATA) {
            frame = requestAnimationFrame(tick);
            return;
          }
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0);
          const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height, {
            inversionAttempts: "dontInvert",
          });
          const certId = code?.data ? parseCertId(code.data) : null;
          if (certId) {
            onFound(certId);
            return;
          }
          frame = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setError(
          "The camera could not be opened. Check the site's camera permission, then try again.",
        );
      }
    }

    void start();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onFound]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col p-4" style={{ background: "var(--board)" }}>
      <div className="flex items-center justify-between">
        <p className="signage" style={{ color: "var(--amber)" }}>
          Scanning
        </p>
        <button
          type="button"
          onClick={onClose}
          className="signage rounded-[var(--radius-panel)] border px-3 py-2"
          style={{ color: "var(--board-ink)", borderColor: "var(--board-rule)" }}
        >
          Close
        </button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        {error ? (
          <p
            className="max-w-sm text-center text-[14px] leading-relaxed"
            style={{ color: "var(--board-ink-2)" }}
          >
            {error}
          </p>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className="max-h-[60vh] w-full max-w-md rounded-[var(--radius-panel)] object-cover"
              style={{ border: "1px solid var(--board-rule)" }}
            />
            <p className="signage" style={{ color: "var(--board-ink-2)" }}>
              Point at the QR square on the certificate
            </p>
          </>
        )}
      </div>
    </div>
  );
}
