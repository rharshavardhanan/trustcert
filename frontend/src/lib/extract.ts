/**
 * Pulls a certificate ID out of a dropped file.
 *
 * Real inputs are messy: a crisp PDF from the portal, a phone photo taken at an angle, a
 * screenshot, a scan that has been through a compression pipeline twice. The strategies below run
 * in order of confidence and stop at the first hit, and the caller is told which one succeeded so
 * the UI can be honest about how the ID was found.
 */

/*
 * pdfjs and jsQR are loaded on demand rather than imported at module scope. Together they are
 * about 1.3 MB, and statically importing them puts a PDF parser in the landing page's critical
 * path for a visitor who may never verify anything.
 *
 * Both loaders are memoised, so a second dropped file reuses the first load.
 */

let qrLib: Promise<typeof import("jsqr").default> | null = null;
let pdfLib: Promise<typeof import("pdfjs-dist")> | null = null;

export function loadQrScanner() {
  qrLib ??= import("jsqr").then((m) => m.default);
  return qrLib;
}

function loadPdf() {
  pdfLib ??= (async () => {
    const [pdfjs, worker] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  })();
  return pdfLib;
}

export type ExtractSource = "qr-code" | "printed-text";

export interface ExtractResult {
  certId: string;
  source: ExtractSource;
}

export const ACCEPTED_TYPES = "application/pdf,image/png,image/jpeg,image/webp";
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

// jsQR scans every pixel, so a 12-megapixel phone photo costs roughly 40x a 1600px one for no
// extra detection power. Downscaling first is what keeps a dropped photo feeling instant.
const MAX_SCAN_EDGE = 1600;

const CERT_ID_PATTERN = /TC-[0-9A-F]{8,64}/i;

export function parseCertId(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  // A URL from the QR code: https://host/verify/TC-XXXX
  const fromUrl = text.match(/\/verify\/(TC-[0-9A-F]{8,64})/i);
  if (fromUrl?.[1]) return fromUrl[1].toUpperCase();

  // Older QR payloads embedded the whole certificate as JSON.
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { cert_id?: unknown };
      if (typeof parsed.cert_id === "string") return parsed.cert_id.toUpperCase();
    } catch {
      /* not JSON after all; fall through to the plain pattern match */
    }
  }

  const direct = text.match(CERT_ID_PATTERN);
  return direct ? direct[0].toUpperCase() : null;
}

async function scanImageData(image: ImageData): Promise<string | null> {
  const jsQR = await loadQrScanner();
  // "dontInvert" first: it is the common case and roughly half the work. Only fall back to
  // trying both polarities for white-on-dark codes, e.g. a photo of a screen in dark mode.
  for (const inversionAttempts of ["dontInvert", "attemptBoth"] as const) {
    const code = jsQR(image.data, image.width, image.height, { inversionAttempts });
    if (code?.data) {
      const certId = parseCertId(code.data);
      if (certId) return certId;
    }
  }
  return null;
}

function drawToImageData(
  source: CanvasImageSource,
  width: number,
  height: number,
): ImageData | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(width));
  canvas.height = Math.max(1, Math.floor(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

async function extractFromImage(file: Blob): Promise<ExtractResult | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const longestEdge = Math.max(bitmap.width, bitmap.height);
    const fit = Math.min(1, MAX_SCAN_EDGE / longestEdge);

    // A QR occupying a small part of a photo can fall below jsQR's detection threshold once the
    // whole frame is downscaled, so retry larger if the first pass misses.
    for (const factor of [fit, Math.min(1, fit * 1.6), 1]) {
      const image = drawToImageData(bitmap, bitmap.width * factor, bitmap.height * factor);
      if (!image) continue;
      const certId = await scanImageData(image);
      if (certId) return { certId, source: "qr-code" };
      if (factor === 1) break; // already at native resolution
    }
    return null;
  } finally {
    bitmap.close();
  }
}

async function extractFromPdf(file: Blob): Promise<ExtractResult | null> {
  const pdfjs = await loadPdf();
  const data = await file.arrayBuffer();
  // Hold the loading task: destroy() lives on it, not on the document proxy, and it is what tears
  // down the worker. Skipping it leaks a worker per dropped file.
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;

  try {
    // Text first: it is far cheaper than rasterising, and our own PDFs print the certificate ID
    // as selectable text precisely so this path works when the QR has been degraded.
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      const certId = parseCertId(text);
      if (certId) return { certId, source: "printed-text" };
    }

    // Scanned or image-only PDFs have no text layer. Rasterise and look for the QR, escalating
    // resolution because a QR rendered at 1x is often too coarse to decode.
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      for (const scale of [2, 3]) {
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) continue;

        await page.render({ canvas, viewport }).promise;
        const certId = await scanImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
        if (certId) return { certId, source: "qr-code" };
      }
    }
    return null;
  } finally {
    await task.destroy();
  }
}

export class ExtractError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ExtractError";
  }
}

export async function extractCertId(file: File): Promise<ExtractResult> {
  if (file.size > MAX_FILE_BYTES) {
    throw new ExtractError("That file is larger than 20 MB. Try a smaller copy.");
  }

  const type = file.type.toLowerCase();
  const isPdf = type.includes("pdf") || file.name.toLowerCase().endsWith(".pdf");
  const isImage = type.startsWith("image/");

  if (!isPdf && !isImage) {
    throw new ExtractError("Drop a PDF or an image of the certificate.");
  }

  let result: ExtractResult | null;
  try {
    result = isPdf ? await extractFromPdf(file) : await extractFromImage(file);
  } catch (cause) {
    // The user-facing message is deliberately vague, but swallowing the cause entirely makes a
    // decoder or worker-loading failure impossible to diagnose from a bug report.
    console.error("[trustcert] certificate extraction failed", cause);
    throw new ExtractError(
      "That file could not be opened. It may be corrupted or password-protected.",
      { cause },
    );
  }

  if (!result) {
    throw new ExtractError(
      isPdf
        ? "No certificate code found in that PDF. If it is a scan, try a clearer copy, or type the ID below."
        : "No QR code found in that image. Try a sharper, straight-on photo, or type the ID below.",
    );
  }
  return result;
}
