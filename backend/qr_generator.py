import base64
import json
import os
from io import BytesIO

import qrcode
from PIL import Image

_PUBLIC_API = os.environ.get("TRUSTCERT_PUBLIC_API_URL", "http://localhost:8000").rstrip("/")


def build_qr_payload(cert: dict) -> str:
    qr_data = {
        "cert_id":        cert["cert_id"],
        "recipient_name": cert["recipient_name"],
        "recipient_id":   cert["recipient_id"],
        "course":         cert["course"],
        "grade":          cert["grade"],
        "institution":    cert["institution"],
        "institution_id": cert["institution_id"],
        "issued_at":      cert["issued_at"],
        "valid_until":    cert.get("valid_until", ""),
        "payload_hash":   cert["payload_hash"],
        "signature":      cert["signature"],
        "verify_url":     f"{_PUBLIC_API}/verify/{cert['cert_id']}"
    }
    return json.dumps(qr_data, separators=(",", ":"))


def generate_qr_image(cert: dict) -> BytesIO:
    payload = build_qr_payload(cert)

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=8,
        border=3,
    )
    qr.add_data(payload)
    qr.make(fit=True)

    img = qr.make_image(fill_color="#0a0a0a", back_color="#ffffff")
    buf = BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf


def generate_qr_base64(cert: dict) -> str:
    buf = generate_qr_image(cert)
    return base64.b64encode(buf.read()).decode()
