"""Certificate PDFs.

The QR is the machine-readable anchor: the drag-and-drop verifier reads it back out of the PDF, so
its size and quiet zone matter more than its placement looking tidy. The certificate ID is also
drawn as selectable text, giving the verifier a fallback when a PDF has been re-compressed hard
enough to destroy the QR.
"""

from __future__ import annotations

from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

from .qr_generator import generate_qr_image, verify_url

INK = colors.HexColor("#0A0A0B")
MUTED = colors.HexColor("#6B6B70")
LINE = colors.HexColor("#D9D6D0")
ACCENT = colors.HexColor("#1D4ED8")
PAPER = colors.HexColor("#FDFCFA")

TEMPLATES = [
    {"id": "formal", "name": "Formal", "description": "Full-page certificate with seal and QR."},
    {"id": "compact", "name": "Compact", "description": "Single-page record emphasising the verification trail."},
]


def list_templates() -> list[dict]:
    return TEMPLATES


def generate_certificate_pdf(cert: dict, template_id: str = "formal") -> BytesIO:
    tid = (template_id or "formal").lower().strip()
    if tid == "compact":
        return _compact(cert)
    if tid == "formal":
        return _formal(cert)
    raise ValueError(f"Unknown template: {template_id}")


def _fit_text(c: canvas.Canvas, text: str, font: str, max_size: int, min_size: int, max_width: float) -> int:
    """Shrink a long recipient name until it fits rather than letting it overrun the page."""
    size = max_size
    while size > min_size and stringWidth(text, font, size) > max_width:
        size -= 1
    return size


def _draw_qr(c: canvas.Canvas, cert_id: str, x: float, y: float, size: float) -> None:
    buf = generate_qr_image(cert_id)
    buf.seek(0)
    c.drawImage(ImageReader(buf), x, y, width=size, height=size, preserveAspectRatio=True, mask="auto")


def _formal(cert: dict) -> BytesIO:
    buf = BytesIO()
    w, h = A4
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"Certificate {cert.get('cert_id', '')}")

    c.setFillColor(PAPER)
    c.rect(0, 0, w, h, fill=1, stroke=0)

    margin = 16 * mm
    c.setStrokeColor(LINE)
    c.setLineWidth(0.8)
    c.rect(margin, margin, w - 2 * margin, h - 2 * margin, fill=0, stroke=1)

    # Header
    c.setFillColor(INK)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(margin + 12 * mm, h - margin - 14 * mm, "TRUSTCERT")
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 8)
    c.drawRightString(w - margin - 12 * mm, h - margin - 14 * mm, "INDEPENDENTLY VERIFIABLE CREDENTIAL")

    c.setStrokeColor(LINE)
    c.setLineWidth(0.5)
    c.line(margin + 12 * mm, h - margin - 19 * mm, w - margin - 12 * mm, h - margin - 19 * mm)

    y = h - margin - 46 * mm
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 10)
    c.drawCentredString(w / 2, y, "This certifies that")

    y -= 18 * mm
    name = cert.get("recipient_name", "") or "—"
    size = _fit_text(c, name, "Helvetica-Bold", 30, 16, w - 2 * margin - 40 * mm)
    c.setFillColor(INK)
    c.setFont("Helvetica-Bold", size)
    c.drawCentredString(w / 2, y, name)

    y -= 10 * mm
    c.setStrokeColor(ACCENT)
    c.setLineWidth(1.2)
    c.line(w / 2 - 22 * mm, y, w / 2 + 22 * mm, y)

    y -= 14 * mm
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 10)
    c.drawCentredString(w / 2, y, "has been awarded")

    y -= 12 * mm
    course = cert.get("course", "") or "—"
    csize = _fit_text(c, course, "Helvetica-Bold", 16, 11, w - 2 * margin - 40 * mm)
    c.setFillColor(INK)
    c.setFont("Helvetica-Bold", csize)
    c.drawCentredString(w / 2, y, course)

    y -= 9 * mm
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 10)
    c.drawCentredString(
        w / 2,
        y,
        f"Result: {cert.get('grade', '—')}    ·    Recipient ID: {cert.get('recipient_id', '—')}",
    )

    # Issuer block, bottom left
    bx = margin + 14 * mm
    by = margin + 46 * mm
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 7)
    c.drawString(bx, by + 12 * mm, "ISSUED BY")
    c.setFillColor(INK)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(bx, by + 6 * mm, cert.get("institution", "") or "—")
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 8)
    c.drawString(bx, by, _short_date(cert.get("issued_at", "")))
    if cert.get("valid_until"):
        c.drawString(bx, by - 5 * mm, f"Valid until {_short_date(cert['valid_until'])}")

    # QR, bottom right
    qr_size = 32 * mm
    qx = w - margin - 14 * mm - qr_size
    qy = margin + 30 * mm
    _draw_qr(c, cert.get("cert_id", ""), qx, qy, qr_size)
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 7)
    c.drawCentredString(qx + qr_size / 2, qy - 5 * mm, "Scan to verify")

    # Certificate id as selectable text — the verifier's fallback when the QR won't decode.
    c.setFillColor(MUTED)
    c.setFont("Courier", 8)
    c.drawCentredString(w / 2, margin + 14 * mm, cert.get("cert_id", ""))
    c.setFont("Helvetica", 6.5)
    c.drawCentredString(w / 2, margin + 9 * mm, verify_url(cert.get("cert_id", "")))

    c.showPage()
    c.save()
    buf.seek(0)
    return buf


def _compact(cert: dict) -> BytesIO:
    buf = BytesIO()
    w, h = A4
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"Certificate {cert.get('cert_id', '')}")

    c.setFillColor(INK)
    c.rect(0, h - 38 * mm, w, 38 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(18 * mm, h - 20 * mm, "TrustCert")
    c.setFont("Helvetica", 9)
    c.setFillColor(colors.HexColor("#B9B9C0"))
    c.drawString(18 * mm, h - 27 * mm, "Verification record")

    y = h - 54 * mm
    rows = [
        ("Recipient", cert.get("recipient_name", "")),
        ("Recipient ID", cert.get("recipient_id", "")),
        ("Credential", cert.get("course", "")),
        ("Result", cert.get("grade", "")),
        ("Issued by", cert.get("institution", "")),
        ("Issued at", _short_date(cert.get("issued_at", ""))),
        ("Valid until", _short_date(cert["valid_until"]) if cert.get("valid_until") else "No expiry"),
        ("Certificate ID", cert.get("cert_id", "")),
    ]
    for label, value in rows:
        c.setFillColor(MUTED)
        c.setFont("Helvetica", 8)
        c.drawString(18 * mm, y, label.upper())
        c.setFillColor(INK)
        c.setFont("Helvetica", 11)
        c.drawString(60 * mm, y, str(value or "—"))
        y -= 5 * mm
        c.setStrokeColor(LINE)
        c.setLineWidth(0.4)
        c.line(18 * mm, y, w - 18 * mm, y)
        y -= 7 * mm

    y -= 6 * mm
    _draw_qr(c, cert.get("cert_id", ""), 18 * mm, y - 30 * mm, 30 * mm)
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 8)
    c.drawString(54 * mm, y - 6 * mm, "Scan, or verify by ID at")
    c.setFillColor(ACCENT)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(54 * mm, y - 12 * mm, verify_url(cert.get("cert_id", "")))

    y -= 44 * mm
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 7)
    c.drawString(18 * mm, y, "CONTENT FINGERPRINT (SHA-256)")
    y -= 5 * mm
    c.setFillColor(INK)
    c.setFont("Courier", 7)
    ph = cert.get("payload_hash", "")
    for i in range(0, len(ph), 64):
        c.drawString(18 * mm, y, ph[i : i + 64])
        y -= 4 * mm

    c.showPage()
    c.save()
    buf.seek(0)
    return buf


def _short_date(iso: str) -> str:
    if not iso:
        return "—"
    from datetime import datetime

    try:
        return datetime.fromisoformat(iso).strftime("%d %B %Y")
    except ValueError:
        return iso
