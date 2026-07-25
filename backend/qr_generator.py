"""QR codes pointing at the hosted verification page.

The previous build embedded the entire certificate payload plus signature in the QR. That produced
a dense, hard-to-scan code and invited readers to trust data carried in the QR itself. Encoding
just the verification URL keeps the code sparse and forces verification to go through the server,
which is the only party that can check the signature and the revocation list.
"""

from __future__ import annotations

import base64
from io import BytesIO

import qrcode
from qrcode.constants import ERROR_CORRECT_Q

from . import config


def verify_url(cert_id: str) -> str:
    return f"{config.PUBLIC_APP_URL}/verify/{cert_id}"


def generate_qr_image(cert_id: str) -> BytesIO:
    qr = qrcode.QRCode(version=None, error_correction=ERROR_CORRECT_Q, box_size=10, border=2)
    qr.add_data(verify_url(cert_id))
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0A0A0B", back_color="#FFFFFF")
    buf = BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf


def generate_qr_base64(cert_id: str) -> str:
    return base64.b64encode(generate_qr_image(cert_id).read()).decode()
