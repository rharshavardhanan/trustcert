from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

from qr_generator import generate_qr_image

# Demo templates drawn in code (no file import). Add more IDs here + branch in generate_certificate_pdf.
CERTIFICATE_TEMPLATES = [
    {
        "id": "classic",
        "name": "Diploma (demo)",
        "description": "Formal layout with border, seal area, embedded QR for verification.",
    },
    {
        "id": "compact",
        "name": "Compact technical",
        "description": "Minimal layout emphasising hashes (no QR on page).",
    },
]


def list_templates() -> list[dict]:
    return CERTIFICATE_TEMPLATES


def generate_certificate_pdf(cert: dict, template_id: str = "classic") -> BytesIO:
    tid = (template_id or "classic").lower().strip()
    if tid == "compact":
        return _pdf_compact(cert)
    if tid == "classic":
        return _pdf_classic(cert)
    raise ValueError(f"Unknown template: {template_id}")


def _pdf_classic(cert: dict) -> BytesIO:
    buf = BytesIO()
    w, h = A4
    c = canvas.Canvas(buf, pagesize=A4)

    margin = 18 * mm
    inner = 8 * mm
    # Warm paper background
    c.setFillColor(colors.HexColor("#faf8f4"))
    c.rect(0, 0, w, h, fill=1, stroke=0)

    # Outer + inner frames (gold / ink)
    c.setStrokeColor(colors.HexColor("#c4a35a"))
    c.setLineWidth(3)
    c.rect(margin, margin, w - 2 * margin, h - 2 * margin, fill=0, stroke=1)
    c.setLineWidth(1.2)
    c.rect(
        margin + inner,
        margin + inner,
        w - 2 * (margin + inner),
        h - 2 * (margin + inner),
        fill=0,
        stroke=1,
    )

    # Header band
    band_h = 22 * mm
    c.setFillColor(colors.HexColor("#0c0c0f"))
    c.rect(margin + inner, h - margin - inner - band_h, w - 2 * (margin + inner), band_h, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#4d4dff"))
    c.setFont("Helvetica-Bold", 11)
    c.drawString(margin + inner + 10 * mm, h - margin - inner - 14 * mm, "TRUSTCERT")
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(margin + inner + 10 * mm, h - margin - inner - 20 * mm, "Certificate of completion")

    y = h - margin - inner - band_h - 14 * mm
    c.setFillColor(colors.HexColor("#5c5c5c"))
    c.setFont("Helvetica", 11)
    c.drawCentredString(w / 2, y, "This certifies that")
    y -= 16 * mm

    name = cert.get("recipient_name", "") or "—"
    c.setFillColor(colors.HexColor("#0c0c0f"))
    c.setFont("Helvetica-Bold", 22)
    nw = stringWidth(name, "Helvetica-Bold", 22)
    c.drawString((w - nw) / 2, y, name)
    y -= 14 * mm

    c.setFont("Helvetica", 12)
    c.setFillColor(colors.HexColor("#3a3a4a"))
    course = cert.get("course", "") or "—"
    c.drawCentredString(w / 2, y, course)
    y -= 8 * mm
    c.drawCentredString(
        w / 2,
        y,
        f"Grade / score: {cert.get('grade', '')}   ·   Student ID: {cert.get('recipient_id', '')}",
    )
    y -= 18 * mm

    c.setFont("Helvetica-Oblique", 10)
    c.setFillColor(colors.HexColor("#6a6a6a"))
    c.drawCentredString(w / 2, y, "has successfully met the requirements of the issuing institution.")
    y -= 22 * mm

    c.setFont("Helvetica-Bold", 10)
    c.setFillColor(colors.HexColor("#0c0c0f"))
    c.drawString(margin + inner + 12 * mm, y, "Issued by")
    c.setFont("Helvetica", 11)
    c.drawString(margin + inner + 12 * mm, y - 6 * mm, cert.get("institution", "") or "—")
    y -= 20 * mm

    c.setFont("Helvetica", 9)
    c.setFillColor(colors.HexColor("#555555"))
    c.drawString(margin + inner + 12 * mm, y, f"Certificate ID: {cert.get('cert_id', '')}")
    y -= 5 * mm
    c.drawString(margin + inner + 12 * mm, y, f"Issued: {cert.get('issued_at', '')}")
    if cert.get("valid_until"):
        y -= 5 * mm
        c.drawString(margin + inner + 12 * mm, y, f"Valid until: {cert['valid_until']}")

    # Decorative seal circle (demo)
    seal_x = margin + inner + 25 * mm
    seal_y = margin + inner + 35 * mm
    c.setStrokeColor(colors.HexColor("#c4a35a"))
    c.setLineWidth(2)
    c.circle(seal_x, seal_y, 14 * mm, fill=0, stroke=1)
    c.setFont("Helvetica-Bold", 8)
    c.setFillColor(colors.HexColor("#8a7340"))
    c.drawCentredString(seal_x, seal_y + 2 * mm, "OFFICIAL")
    c.setFont("Helvetica", 7)
    c.drawCentredString(seal_x, seal_y - 4 * mm, "DEMO")

    # QR — same payload as digital credential
    qr_buf = generate_qr_image(cert)
    qr_buf.seek(0)
    qr_img = ImageReader(qr_buf)
    qr_size = 42 * mm
    qr_x = w - margin - inner - qr_size - 6 * mm
    qr_y = margin + inner + 8 * mm
    c.drawImage(qr_img, qr_x, qr_y, width=qr_size, height=qr_size, preserveAspectRatio=True, mask="auto")
    c.setFont("Helvetica-Bold", 8)
    c.setFillColor(colors.HexColor("#0c0c0f"))
    c.drawString(qr_x, qr_y - 5 * mm, "Scan to verify authenticity")

    # Footer hash
    y_f = margin + inner + 4 * mm
    c.setFont("Helvetica-Oblique", 7)
    c.setFillColor(colors.grey)
    ph = cert.get("payload_hash", "")
    c.drawString(margin + inner + 12 * mm, y_f + 8 * mm, "SHA-256 (canonical payload):")
    c.setFont("Courier", 6)
    c.setFillColor(colors.HexColor("#333333"))
    hx = margin + inner + 12 * mm
    hy = y_f
    for i in range(0, len(ph), 96):
        c.drawString(hx, hy, ph[i : i + 96])
        hy -= 3.5 * mm

    c.showPage()
    c.save()
    buf.seek(0)
    return buf


def _pdf_compact(cert: dict) -> BytesIO:
    buf = BytesIO()
    w, h = A4
    c = canvas.Canvas(buf, pagesize=A4)

    c.setFillColor(colors.HexColor("#0c0c0f"))
    c.rect(0, h - 45 * mm, w, 45 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(18 * mm, h - 22 * mm, "TrustCert")
    c.setFont("Helvetica", 10)
    c.drawString(18 * mm, h - 30 * mm, "Cryptographically signed credential")

    y = h - 58 * mm
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(18 * mm, y, cert.get("recipient_name", ""))
    y -= 10 * mm
    c.setFont("Helvetica", 11)
    c.drawString(18 * mm, y, cert.get("course", ""))
    y -= 7 * mm
    c.drawString(18 * mm, y, f"Grade / score: {cert.get('grade', '')}")
    y -= 7 * mm
    c.drawString(18 * mm, y, f"Recipient ID: {cert.get('recipient_id', '')}")
    y -= 12 * mm
    c.setFont("Helvetica-Bold", 10)
    c.drawString(18 * mm, y, "Issued by")
    y -= 6 * mm
    c.setFont("Helvetica", 10)
    c.drawString(18 * mm, y, cert.get("institution", ""))
    y -= 7 * mm
    c.drawString(18 * mm, y, f"Certificate ID: {cert.get('cert_id', '')}")
    y -= 7 * mm
    c.drawString(18 * mm, y, f"Issued at: {cert.get('issued_at', '')}")
    if cert.get("valid_until"):
        y -= 7 * mm
        c.drawString(18 * mm, y, f"Valid until: {cert['valid_until']}")

    y -= 14 * mm
    c.setFont("Helvetica-Oblique", 8)
    c.setFillColor(colors.grey)
    ph = cert.get("payload_hash", "")
    c.drawString(18 * mm, y, "SHA-256 payload hash (canonical JSON):")
    y -= 5 * mm
    c.setFont("Courier", 7)
    c.setFillColor(colors.black)
    for i in range(0, len(ph), 90):
        c.drawString(18 * mm, y, ph[i : i + 90])
        y -= 4 * mm

    c.showPage()
    c.save()
    buf.seek(0)
    return buf
