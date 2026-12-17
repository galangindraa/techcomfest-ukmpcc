import base64
import hashlib
import os
import secrets
from hmac import compare_digest

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.config import get_settings
from app.core.exceptions import ValidationException


def _aes_key() -> bytes:
    secret = get_settings().MIDTRANS_CREDENTIAL_ENCRYPTION_KEY
    if not secret or len(secret) < 32:
        raise ValidationException("MIDTRANS_CREDENTIAL_ENCRYPTION_KEY harus diisi dengan secret minimal 32 karakter.")
    return hashlib.sha256(secret.encode("utf-8")).digest()


def encrypt_server_key(server_key: str, tenant_id: str) -> str:
    nonce = os.urandom(12)
    ciphertext = AESGCM(_aes_key()).encrypt(nonce, server_key.encode("utf-8"), tenant_id.encode("utf-8"))
    return "v1:" + base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")


def decrypt_server_key(value: str, tenant_id: str) -> str:
    try:
        if not value.startswith("v1:"):
            raise ValueError("Unsupported encrypted credential version")
        raw = base64.urlsafe_b64decode(value[3:].encode("ascii"))
        return AESGCM(_aes_key()).decrypt(raw[:12], raw[12:], tenant_id.encode("utf-8")).decode("utf-8")
    except (InvalidTag, ValueError, UnicodeDecodeError) as exc:
        raise ValidationException("Kredensial Midtrans tidak dapat didekripsi; periksa encryption key.") from exc


def verify_notification_signature(payload: dict, server_key: str) -> bool:
    order_id = str(payload.get("order_id", ""))
    status_code = str(payload.get("status_code", ""))
    gross_amount = str(payload.get("gross_amount", ""))
    received = str(payload.get("signature_key", ""))
    if not all((order_id, status_code, gross_amount, received)):
        return False
    expected = hashlib.sha512(f"{order_id}{status_code}{gross_amount}{server_key}".encode("utf-8")).hexdigest()
    return compare_digest(expected, received)


def new_credential_probe_id() -> str:
    return "MITRA-PROBE-" + secrets.token_hex(12)
