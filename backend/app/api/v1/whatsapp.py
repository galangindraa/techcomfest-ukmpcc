"""
WhatsApp Integration API: per-tenant WAHA session management and webhook routing.

Endpoints:
  POST   /setup          - Setup WhatsApp for a tenant (creates WAHA session)
  GET    /config         - Get current WhatsApp configuration
  PUT    /config         - Update configuration (base URL, auto-reply, etc.)
  GET    /qr             - Get QR code for WhatsApp pairing
  GET    /status         - Check live connection status
  POST   /disconnect     - Disconnect (logout) WhatsApp
  POST   /reconnect      - Restart WAHA session
  POST   /webhook/{session_name}  - Per-tenant webhook (WAHA posts here)
  GET    /webhook        - Webhook verification (Meta Cloud API compat)
  POST   /webhook        - Legacy global webhook (fallback)
"""

import hashlib
import hmac
import re
import uuid as _uuid_mod
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.agents.graph import run_mitra_agent
from app.api.dependencies import TenantContext, get_tenant_context, require_plan_feature, require_role
from app.config import get_settings
from app.core.exceptions import AuthenticationException
from app.core.logging import logger
from app.core.security import UserRole
from app.database.session import get_db
from app.integrations.whatsapp.tenant_client import TenantWAHAClient
from app.models.user import User
from app.models.tenant import Tenant, TenantMember
from app.models.whatsapp_config import WhatsAppConfig
from app.repositories.user_repo import UserRepository
from app.schemas.whatsapp import (
    WAConfigResponse,
    WADisconnectResponse,
    WAQRCodeResponse,
    WASetupRequest,
    WAStatusResponse,
    WAUpdateRequest,
)
from app.services.whatsapp_service import WhatsAppService

router = APIRouter(prefix="/integrations/whatsapp", tags=["WhatsApp Integration"])


_ALLOWED_WA_AI_ROLES = {
    UserRole.OWNER.value.lower(),
    UserRole.ADMIN.value.lower(),
    "manager",
}


async def _resolve_authorized_ai_user_with_role(
    db: AsyncSession,
    sender_digits: str,
    tenant_id: str | None = None,
) -> tuple[User | None, str | None, str | None]:
    """
    Resolves a WhatsApp sender phone number ONLY to an authorized OWNER/ADMIN/MANAGER
    user of the target tenant along with their role. Never falls back to tenant owner for unknown numbers.
    """
    candidates = [sender_digits]
    if sender_digits.startswith("628"):
        candidates.extend(["08" + sender_digits[3:], "+" + sender_digits])
    elif sender_digits.startswith("08"):
        candidates.extend(["62" + sender_digits[1:], "+62" + sender_digits[1:]])

    user_repo = UserRepository(db)
    user = None
    for candidate in candidates:
        user = await user_repo.get_by_phone(candidate)
        if user:
            break

    if not user:
        return None, None, None

    if tenant_id:
        tenant = await db.get(Tenant, tenant_id)
        if tenant and tenant.owner_id == user.id:
            return user, tenant_id, UserRole.OWNER.value
        member_stmt = select(TenantMember).where(
            TenantMember.tenant_id == tenant_id,
            TenantMember.user_id == user.id,
        )
        member = (await db.execute(member_stmt)).scalar_one_or_none()
        if member and str(member.role or "").lower() in _ALLOWED_WA_AI_ROLES:
            return user, tenant_id, str(member.role or "").upper()
        return None, None, None

    # Legacy global webhook: find an authorized membership or owned tenant for this user
    member_stmt = select(TenantMember).where(TenantMember.user_id == user.id)
    memberships = (await db.execute(member_stmt)).scalars().all()
    for m in memberships:
        if str(m.role or "").lower() in _ALLOWED_WA_AI_ROLES:
            return user, m.tenant_id, str(m.role or "").upper()

    owned = (
        await db.execute(select(Tenant).where(Tenant.owner_id == user.id).limit(1))
    ).scalar_one_or_none()
    if owned:
        return user, owned.id, UserRole.OWNER.value
    return None, None, None


async def _resolve_authorized_ai_user(
    db: AsyncSession,
    sender_digits: str,
    tenant_id: str | None = None,
) -> tuple[User | None, str | None]:
    user, resolved_tenant_id, _ = await _resolve_authorized_ai_user_with_role(
        db, sender_digits, tenant_id=tenant_id
    )
    return user, resolved_tenant_id


def _extract_sender_phone_candidates(payload: Dict[str, Any]) -> list[str]:
    """
    Extracts candidate sender phone digit strings from WAHA payloads, including
    NOWEB/Baileys LID payloads where the real phone JID is in remoteJidAlt/SenderAlt.
    Phone JIDs (@c.us / @s.whatsapp.net) are prioritized before @lid values.
    """
    raw_jids: list[str] = []
    metadata = payload.get("_data") if isinstance(payload.get("_data"), dict) else {}
    key_obj = metadata.get("key") if isinstance(metadata.get("key"), dict) else {}
    info_obj = metadata.get("Info") if isinstance(metadata.get("Info"), dict) else {}

    for val in (
        payload.get("fromAlt"),
        key_obj.get("remoteJidAlt"),
        key_obj.get("participantAlt"),
        info_obj.get("SenderAlt"),
        payload.get("from"),
        payload.get("participant"),
        key_obj.get("remoteJid"),
    ):
        if isinstance(val, str) and val.strip():
            raw_jids.append(val.strip())

    # Prefer explicit phone-number JIDs (@c.us / @s.whatsapp.net) over @lid
    ordered = sorted(
        raw_jids,
        key=lambda jid: 0 if ("@c.us" in jid or "@s.whatsapp.net" in jid) else (2 if "@lid" in jid else 1),
    )
    seen: set[str] = set()
    digits_list: list[str] = []
    for jid in ordered:
        local_part = jid.split("@", 1)[0].split(":", 1)[0]
        digits = "".join(ch for ch in local_part if ch.isdigit())
        if digits and digits not in seen:
            seen.add(digits)
            digits_list.append(digits)
    return digits_list


_WA_UUID_RE = re.compile(
    r"\b([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\b"
)


def _extract_sender_push_name(payload: Dict[str, Any]) -> str:
    metadata = payload.get("_data") if isinstance(payload.get("_data"), dict) else {}
    info_obj = metadata.get("Info") if isinstance(metadata.get("Info"), dict) else {}
    for raw in (
        payload.get("pushName"),
        payload.get("notifyName"),
        metadata.get("notifyName"),
        metadata.get("pushName"),
        info_obj.get("PushName"),
    ):
        if isinstance(raw, str) and raw.strip():
            return raw.strip()[:255]
    return "Pelanggan"


async def _try_handle_wa_login_challenge(
    db: AsyncSession,
    message_text: str,
    sender_raw: str,
    sender_digits: str,
    payload: Dict[str, Any],
    fallback_tenant_id: Optional[str] = None,
    reply_sender=None,
) -> Optional[Dict[str, Any]]:
    """
    Intercepts inbound WhatsApp messages containing a valid pending `WALoginChallenge` UUID
    (JIWA+ style login), verifies the sender's WhatsApp number, creates/links their customer profile,
    and replies with a confirmation message.
    """
    if not message_text:
        return None
    matches = _WA_UUID_RE.findall(message_text)
    if not matches:
        return None

    from app.api.v1.store import _normalize_phone
    from app.models.store_customer import StoreCustomer, WALoginChallenge
    from app.models.tenant import Tenant

    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    challenge = None
    for candidate_uuid in matches:
        row = await db.get(WALoginChallenge, candidate_uuid.lower())
        if not row:
            row = await db.get(WALoginChallenge, candidate_uuid)
        if row:
            challenge = row
            break

    if not challenge:
        return None

    reply_target = _resolve_reply_target(sender_raw, sender_digits)

    if challenge.expires_at < now_utc or challenge.status == "EXPIRED":
        challenge.status = "EXPIRED"
        await db.commit()
        if reply_sender:
            try:
                await reply_sender(
                    reply_target,
                    "Kode login ini sudah kedaluwarsa. Silakan kembali ke aplikasi MITRA dan minta kode login baru.",
                )
            except Exception:
                pass
        return {"status": "expired", "intent": "wa_customer_login", "challenge_id": challenge.id}

    if challenge.status in ("VERIFIED", "CONSUMED"):
        if reply_sender:
            try:
                await reply_sender(
                    reply_target,
                    "✅ Nomor WhatsApp Anda sudah terverifikasi. Silakan kembali ke aplikasi MITRA dan ketuk tombol *Refresh*.",
                )
            except Exception:
                pass
        return {"status": "already_verified", "intent": "wa_customer_login", "challenge_id": challenge.id}

    clean_phone = _normalize_phone(sender_digits)
    if not clean_phone or len(clean_phone) < 8:
        return {"status": "ignored", "reason": "invalid_sender_phone"}

    push_name = _extract_sender_push_name(payload)

    # Find existing global StoreCustomer for this phone across any store, or create one in target/fallback tenant
    existing = await db.scalar(
        select(StoreCustomer)
        .where(
            StoreCustomer.phone_number == clean_phone,
            StoreCustomer.is_active.is_(True),
        )
        .order_by(StoreCustomer.updated_at.desc())
        .limit(1)
    )

    if existing:
        customer = existing
        if (not customer.name or customer.name.lower() in ("pelanggan", "customer")) and push_name != "Pelanggan":
            customer.name = push_name
    else:
        target_tid = challenge.tenant_id or fallback_tenant_id
        if not target_tid:
            first_tenant = await db.scalar(
                select(Tenant).where(Tenant.is_active.is_(True)).order_by(Tenant.created_at.asc()).limit(1)
            )
            target_tid = first_tenant.id if first_tenant else None

        if not target_tid:
            return {"status": "error", "reason": "no_active_tenant"}

        customer = StoreCustomer(
            id=str(_uuid_mod.uuid4()),
            tenant_id=target_tid,
            name=push_name,
            phone_number=clean_phone,
            email=None,
            is_email_verified=False,
            password_hash=None,
            membership_tier="MEMBER_REGULER",
            points=0,
            total_orders=0,
            total_spent=Decimal("0.00"),
            is_active=True,
        )
        db.add(customer)
        await db.flush()

    challenge.status = "VERIFIED"
    challenge.verified_phone = clean_phone
    challenge.verified_name = customer.name
    challenge.customer_id = customer.id
    challenge.verified_at = now_utc
    await db.commit()

    if reply_sender:
        try:
            await reply_sender(
                reply_target,
                f"✅ Verifikasi berhasil, *{customer.name}*!\n\n"
                "Silakan kembali ke aplikasi/halaman MITRA dan ketuk tombol *Refresh* untuk melanjutkan proses login.",
            )
        except Exception as exc:
            logger.warning(f"Failed sending WA login confirmation reply: {exc}")

    return {
        "status": "success",
        "intent": "wa_customer_login",
        "challenge_id": challenge.id,
        "phone": clean_phone,
    }


def _resolve_reply_target(sender_raw: str, sender_digits: str) -> str:
    """
    Returns a WAHA-safe @c.us phone chatId for direct replies so NOWEB sessions
    never stall trying to USync-resolve an @lid JID during /api/sendText.
    """
    raw = (sender_raw or "").strip()
    if raw.endswith("@g.us"):
        return raw
    digits = "".join(ch for ch in (sender_digits or "") if ch.isdigit())
    if digits:
        if digits.startswith("0"):
            digits = "62" + digits[1:]
        elif digits.startswith("8"):
            digits = "62" + digits
        return f"{digits}@c.us"
    return raw


def _verify_waha_webhook_auth(
    request: Request,
    raw_body: bytes,
    config: Optional[WhatsAppConfig] = None,
) -> None:
    """Verifies inbound WhatsApp webhook shared secret or HMAC-SHA256 signature."""
    settings = get_settings()
    secrets = [
        s
        for s in (
            settings.WHATSAPP_APP_SECRET,
            settings.WAHA_API_KEY,
            config.waha_api_key if config else None,
        )
        if s
    ]
    if not secrets and not settings.is_production and settings.WHATSAPP_VERIFY_TOKEN:
        secrets = [settings.WHATSAPP_VERIFY_TOKEN]
    if not secrets:
        raise AuthenticationException("Webhook authentication secret is not configured.")

    header_secret = (
        request.headers.get("X-Webhook-Secret")
        or request.headers.get("X-Api-Key")
        or ""
    ).strip()
    if header_secret:
        for sec in secrets:
            if hmac.compare_digest(header_secret, sec):
                return

    sig_header = (request.headers.get("X-Hub-Signature-256") or "").strip()
    if sig_header.startswith("sha256="):
        provided_digest = sig_header[7:]
        for sec in secrets:
            expected = hmac.new(sec.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
            if hmac.compare_digest(provided_digest, expected):
                return

    raise AuthenticationException("Invalid or missing WhatsApp webhook authentication.")


# ── Tenant Management Endpoints (require auth) ───────────────────────


@router.post(
    "/setup",
    response_model=WAConfigResponse,
    summary="Setup WhatsApp integration for your business",
)
async def setup_whatsapp(
    body: WASetupRequest,
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    """
    Initializes WhatsApp integration for the authenticated tenant.
    Creates a WAHA session and returns configuration including the session name.
    After setup, call GET /qr to retrieve the QR code for scanning.
    """
    svc = WhatsAppService(db)
    config = await svc.setup(
        tenant_id=ctx.tenant_id,
        waha_base_url=body.waha_base_url,
        waha_api_key=body.waha_api_key,
        auto_reply=body.auto_reply,
    )
    return WAConfigResponse.model_validate(config)


@router.get(
    "/config",
    response_model=WAConfigResponse,
    summary="Get WhatsApp configuration",
)
async def get_whatsapp_config(
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Returns the current WhatsApp configuration for the tenant."""
    svc = WhatsAppService(db)
    config = await svc.get_config(ctx.tenant_id)
    if not config:
        return PlainTextResponse(
            content='{"error": "WhatsApp belum di-setup untuk bisnis ini."}',
            status_code=404,
            media_type="application/json",
        )
    return WAConfigResponse.model_validate(config)


@router.put(
    "/config",
    response_model=WAConfigResponse,
    summary="Update WhatsApp configuration",
)
async def update_whatsapp_config(
    body: WAUpdateRequest,
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    """Updates WhatsApp configuration (base URL, API key, auto-reply toggle)."""
    svc = WhatsAppService(db)
    config = await svc.update_config(
        tenant_id=ctx.tenant_id,
        waha_base_url=body.waha_base_url,
        waha_api_key=body.waha_api_key,
        auto_reply=body.auto_reply,
        is_enabled=body.is_enabled,
    )
    return WAConfigResponse.model_validate(config)


@router.get(
    "/qr",
    response_model=WAQRCodeResponse,
    summary="Get QR code for WhatsApp pairing",
)
async def get_qr_code(
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    """
    Retrieves the current QR code for the tenant's WAHA session.
    Display this in the frontend so the owner can scan it with WhatsApp.
    Returns status CONNECTED if already paired.
    """
    svc = WhatsAppService(db)
    result = await svc.get_qr_code(ctx.tenant_id)
    return WAQRCodeResponse(**result)


@router.get(
    "/status",
    response_model=WAStatusResponse,
    summary="Check WhatsApp connection status",
)
async def check_status(
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Checks the live connection status of the tenant's WhatsApp session."""
    svc = WhatsAppService(db)
    result = await svc.check_status(ctx.tenant_id)
    return WAStatusResponse(**result)


@router.post(
    "/disconnect",
    response_model=WADisconnectResponse,
    summary="Disconnect WhatsApp",
)
async def disconnect_whatsapp(
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    """Logs out and stops the tenant's WhatsApp session."""
    svc = WhatsAppService(db)
    result = await svc.disconnect(ctx.tenant_id)
    return WADisconnectResponse(**result)


@router.post(
    "/reconnect",
    response_model=WAStatusResponse,
    summary="Reconnect WhatsApp session",
)
async def reconnect_whatsapp(
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    """Restarts the WAHA session (useful after WAHA server restart)."""
    svc = WhatsAppService(db)
    result = await svc.reconnect(ctx.tenant_id)
    return WAStatusResponse(**result)


class WASendMessageIn(BaseModel):
    phone: str = Field(min_length=5, max_length=50)
    message: str = Field(min_length=1, max_length=4000)


@router.post(
    "/send",
    summary="Send WhatsApp message or receipt via tenant's WAHA session",
)
async def send_whatsapp_message(
    body: WASendMessageIn,
    ctx: TenantContext = Depends(require_plan_feature("whatsapp_bot", UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """Sends a custom message or transaction receipt via tenant's WAHA session."""
    svc = WhatsAppService(db)
    config = await svc.get_config(ctx.tenant_id)
    if not config or not config.is_enabled:
        return {"status": "error", "message": "WhatsApp belum diaktifkan untuk bisnis ini."}

    clean_phone = "".join(filter(str.isdigit, body.phone))
    if clean_phone.startswith("0"):
        clean_phone = "62" + clean_phone[1:]
    elif clean_phone.startswith("8"):
        clean_phone = "62" + clean_phone

    client = svc._get_tenant_client(config)
    success = await client.send_text(clean_phone, body.message)
    if success:
        await svc.mark_last_message(ctx.tenant_id)
        return {"status": "success", "message": "Pesan WhatsApp berhasil dikirim."}
    return {"status": "error", "message": "Gagal mengirim pesan melalui WhatsApp."}


# ── Per-Tenant Webhook (WAHA posts here) ──────────────────────────────


@router.post(
    "/webhook/{session_name}",
    summary="Per-tenant WAHA webhook (auto-routed by session name)",
)
async def handle_tenant_webhook(
    session_name: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Receives inbound WhatsApp events from WAHA for a specific tenant session.
    WAHA is configured to POST to /webhook/{session_name} during setup.
    This endpoint automatically resolves the tenant from the session name.
    """
    raw_body = await request.body()
    svc = WhatsAppService(db)
    config = await svc.get_config_by_session(session_name)
    _verify_waha_webhook_auth(request, raw_body, config)

    try:
        body: Dict[str, Any] = await request.json()
    except Exception:
        return {"status": "ignored", "reason": "invalid_json"}

    event_type = body.get("event")
    payload = body.get("payload") or {}

    # WAHA's `message.any` includes messages sent by this account. Ignore those
    # to prevent the auto-reply from responding to itself.
    from_me = payload.get("fromMe")
    if from_me is None:
        message_id = payload.get("id")
        metadata = payload.get("_data")
        nested_id = metadata.get("id") if isinstance(metadata, dict) else None
        if isinstance(nested_id, dict):
            from_me = nested_id.get("fromMe")
        if from_me is None and isinstance(message_id, str):
            from_me = message_id.startswith("true_")
    if from_me is True or str(from_me).lower() in ("1", "true"):
        return {"status": "ignored", "reason": "outgoing_message"}

    # Handle session status events (connection state changes)
    if event_type == "session.status":
        status = payload.get("status", "")
        await svc.handle_session_status_event(session_name, status)
        return {"status": "ok", "event": "session.status"}

    # Only process message events
    if event_type not in ("message", "message.any"):
        return {"status": "ignored", "event": event_type}

    sender_raw = payload.get("from", "")
    message_text = (payload.get("body") or "").strip()
    has_media = bool(payload.get("hasMedia"))
    media_obj = payload.get("media") if isinstance(payload.get("media"), dict) else {}
    media_url = media_obj.get("url") if isinstance(media_obj, dict) else None
    media_mime = str(media_obj.get("mimetype") or "").lower()

    if not sender_raw or (not message_text and not (has_media and media_url)):
        return {"status": "ignored", "reason": "empty_content"}

    sender_candidates = _extract_sender_phone_candidates(payload)
    sender_digits = sender_candidates[0] if sender_candidates else "".join(filter(str.isdigit, sender_raw))
    logger.info(f"[{session_name}] WhatsApp message from {sender_digits} (raw={sender_raw}, media={has_media}): '{message_text}'")

    if not config:
        logger.warning(f"Webhook for unknown session: {session_name}")
        return {"status": "error", "message": "Unknown session"}

    tenant_id = config.tenant_id

    # Intercept customer WhatsApp login challenges BEFORE owner/staff AI auth check
    if config.is_enabled and message_text:
        tenant_client_for_login = svc._get_tenant_client(config)

        async def _send_tenant_reply(to_jid: str, txt: str):
            await tenant_client_for_login.send_text(to=to_jid, text=txt)
            await svc.mark_last_message(tenant_id)

        wa_login_res = await _try_handle_wa_login_challenge(
            db=db,
            message_text=message_text,
            sender_raw=sender_raw,
            sender_digits=sender_digits,
            payload=payload,
            fallback_tenant_id=tenant_id,
            reply_sender=_send_tenant_reply,
        )
        if wa_login_res is not None:
            return wa_login_res

    if not config.is_enabled or not config.auto_reply:
        return {"status": "ignored", "reason": "auto_reply_disabled"}

    user, authorized_tenant_id, user_role = None, None, None
    for cand_digits in sender_candidates or [sender_digits]:
        user, authorized_tenant_id, user_role = await _resolve_authorized_ai_user_with_role(
            db, cand_digits, tenant_id=tenant_id
        )
        if user and authorized_tenant_id:
            sender_digits = cand_digits
            break
    if not user or not authorized_tenant_id:
        logger.info(
            f"[{session_name}] Ignored WhatsApp AI message from unauthorized phone {sender_digits}"
        )
        return {"status": "ignored", "reason": "unauthorized_sender"}

    reply_target = _resolve_reply_target(sender_raw, sender_digits)
    tenant_client = svc._get_tenant_client(config)

    # Handle WhatsApp receipt/bill photo OCR + DB verification
    if has_media and media_url and (not media_mime or media_mime.startswith("image/")):
        import os
        import uuid as _uuid
        from app.api.v1.ai import _resolve_receipt_upload_dir, verify_receipt_against_db
        from app.integrations.gemini.vision import GeminiVisionService
        from app.models.receipt import Receipt

        img_bytes = await tenant_client.download_media(media_url)
        if not img_bytes:
            await tenant_client.send_text(
                to=reply_target,
                text="Maaf, gambar nota gagal diunduh dari gateway WhatsApp. Coba kirim ulang fotonya.",
            )
            return {"status": "error", "reason": "media_download_failed"}

        if img_bytes.startswith(b"\xff\xd8\xff"):
            ext = ".jpg"
        elif img_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            ext = ".png"
        elif len(img_bytes) >= 12 and img_bytes[:4] == b"RIFF" and img_bytes[8:12] == b"WEBP":
            ext = ".webp"
        else:
            await tenant_client.send_text(
                to=reply_target,
                text="Format gambar tidak didukung. Kirim foto nota dalam format JPG, PNG, atau WEBP.",
            )
            return {"status": "ignored", "reason": "unsupported_media"}

        upload_dir = _resolve_receipt_upload_dir()
        os.makedirs(upload_dir, exist_ok=True)
        saved_path = os.path.join(upload_dir, f"wa_{_uuid.uuid4().hex}{ext}")
        with open(saved_path, "wb") as f:
            f.write(img_bytes)

        extracted = await GeminiVisionService().extract_receipt(saved_path)
        verification = await verify_receipt_against_db(
            db=db,
            tenant_id=tenant_id,
            total_amount=extracted.total_amount,
            store_name=extracted.store_name,
        )

        receipt = Receipt(
            id=str(_uuid.uuid4()),
            tenant_id=tenant_id,
            image_path=saved_path,
            original_filename=f"whatsapp_receipt{ext}",
            extracted_data=extracted.model_dump(),
            ocr_status="completed",
            verification_status="matched" if verification["is_recorded"] else "unverified",
        )
        db.add(receipt)
        await db.flush()

        tot_fmt = f"Rp{int(extracted.total_amount):,}".replace(",", ".")
        item_lines = "\n".join(
            f"• {it.name} ({it.quantity:g} {it.unit}) - Rp{int(it.subtotal or it.unit_price):,}".replace(",", ".")
            for it in (extracted.items or [])[:6]
        )
        verif_msg = (
            f"✅ *Verifikasi Database:* {verification['summary']}"
            if verification["is_recorded"]
            else f"⚠️ *Verifikasi Database:* {verification['summary']}\n\nBalas *'Catat nota'* untuk menyimpan pengeluaran ini ke Buku Kas."
        )
        caption_lower = message_text.lower()
        is_verify_only = any(k in caption_lower for k in ("verifikasi", "cek nota", "cek struk", "sudah masuk", "sudah tercatat"))
        if is_verify_only and not verification["is_recorded"]:
            verif_msg = (
                f"⚠️ *Hasil Verifikasi:* Struk ini *belum tercatat* di database.\n"
                f"Balas *'Catat nota'* jika ingin langsung mencatatnya sebagai pengeluaran."
            )

        reply_text = (
            f"📸 *Hasil Pindai Nota:*\n"
            f"Toko/Supplier: *{extracted.store_name or 'Tidak terdeteksi'}*\n"
            f"Total: *{tot_fmt}*"
            + (f"\n\n*Rincian Item:*\n{item_lines}" if item_lines else "")
            + f"\n\n{verif_msg}"
        )
        await tenant_client.send_text(to=reply_target, text=reply_text)
        await svc.mark_last_message(tenant_id)
        return {"status": "success", "event": event_type, "intent": "receipt_ocr", "receipt_id": receipt.id}

    # Handle WhatsApp confirmation of the latest unverified OCR receipt
    if message_text.lower() in ("catat nota", "konfirmasi nota", "simpan nota", "catat pengeluaran nota"):
        from app.api.v1.ai import confirm_receipt_record
        from app.models.receipt import Receipt

        latest_receipt = await db.scalar(
            select(Receipt)
            .where(
                Receipt.tenant_id == tenant_id,
                Receipt.verification_status.in_(["unverified", "matched"]),
            )
            .order_by(Receipt.created_at.desc())
            .limit(1)
        )
        if not latest_receipt:
            await tenant_client.send_text(
                to=reply_target,
                text="Tidak ada draft foto nota yang menunggu konfirmasi. Kirim foto nota terlebih dahulu.",
            )
            return {"status": "ok", "intent": "receipt_confirm_empty"}

        conf = await confirm_receipt_record(db, latest_receipt, tenant_id, user.id)
        await tenant_client.send_text(
            to=reply_target,
            text=f"✅ {conf.message}\nNo. Transaksi: `{conf.transaction_number}`",
        )
        await svc.mark_last_message(tenant_id)
        return {"status": "success", "event": event_type, "intent": "receipt_confirm", "transaction_id": conf.transaction_id}

    # Run LangGraph Multi-Agent
    agent_output = await run_mitra_agent(
        user_message=message_text,
        tenant_id=tenant_id,
        user_id=user.id,
        session=db,
        conversation_id=f"wa_{session_name}_{sender_digits}",
        user_role=user_role or "STAFF",
    )

    reply_text = agent_output.get("final_response", "Maaf, permintaan belum dapat diproses.")

    # Send reply via tenant's WAHA session using resolved phone JID (avoids NOWEB @lid sendText timeouts)
    await tenant_client.send_text(to=reply_target, text=reply_text)

    # Update last message timestamp
    await svc.mark_last_message(tenant_id)

    return {
        "status": "success",
        "event": event_type,
        "intent": agent_output.get("intent"),
        "agent": agent_output.get("agent_name"),
    }


# ── Legacy / Global Webhook Endpoints ─────────────────────────────────


@router.get("/webhook", summary="Webhook verification endpoint")
async def verify_webhook(
    hub_mode: str = Query(None, alias="hub.mode"),
    hub_verify_token: str = Query(None, alias="hub.verify_token"),
    hub_challenge: str = Query(None, alias="hub.challenge"),
):
    """Verifies WhatsApp webhook token for Meta Cloud API or WAHA setup."""
    settings = get_settings()
    if (
        hub_mode == "subscribe"
        and settings.WHATSAPP_VERIFY_TOKEN
        and hmac.compare_digest(hub_verify_token or "", settings.WHATSAPP_VERIFY_TOKEN)
    ):
        return PlainTextResponse(hub_challenge or "OK")
    return {"status": "ok", "provider": settings.WHATSAPP_PROVIDER, "message": "WAHA webhook active"}


@router.post("/webhook", summary="Legacy global webhook (fallback)")
async def handle_whatsapp_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Legacy global webhook — handles inbound messages when no session-specific
    webhook path is used. Attempts to route based on session field in payload.
    """
    raw_body = await request.body()
    try:
        body: Dict[str, Any] = await request.json()
    except Exception:
        _verify_waha_webhook_auth(request, raw_body, None)
        return {"status": "ignored", "reason": "invalid_json"}

    event_type = body.get("event")
    payload = body.get("payload") or {}

    # Try to extract session name from payload
    payload_session = body.get("session") or payload.get("session")
    if payload_session:
        svc = WhatsAppService(db)
        config = await svc.get_config_by_session(payload_session)
        if config:
            return await handle_tenant_webhook(payload_session, request, db)

    _verify_waha_webhook_auth(request, raw_body, None)

    from_me = payload.get("fromMe")
    if from_me is True or str(from_me).lower() in ("1", "true"):
        return {"status": "ignored", "reason": "outgoing_message"}

    # Ignore non-message events
    if event_type not in ("message", "message.any"):
        return {"status": "ignored", "event": event_type}

    sender_raw = payload.get("from", "")
    message_text = payload.get("body", "").strip()

    if not sender_raw or not message_text:
        return {"status": "ignored", "reason": "empty_content"}

    sender_candidates = _extract_sender_phone_candidates(payload)
    sender_digits = sender_candidates[0] if sender_candidates else "".join(filter(str.isdigit, sender_raw))
    logger.info(f"[global-webhook] WhatsApp message from {sender_digits} (raw={sender_raw}): '{message_text}'")

    # Intercept customer WhatsApp login challenges BEFORE owner/staff AI auth check
    if message_text:
        from app.integrations.whatsapp.client import WAHAClient as _GlobalWAHAClient

        async def _send_global_reply(to_jid: str, txt: str):
            await _GlobalWAHAClient().send_text(to=to_jid, text=txt)

        wa_login_res = await _try_handle_wa_login_challenge(
            db=db,
            message_text=message_text,
            sender_raw=sender_raw,
            sender_digits=sender_digits,
            payload=payload,
            fallback_tenant_id=None,
            reply_sender=_send_global_reply,
        )
        if wa_login_res is not None:
            return wa_login_res

    user, tenant_id, user_role = None, None, None
    for cand_digits in sender_candidates or [sender_digits]:
        user, tenant_id, user_role = await _resolve_authorized_ai_user_with_role(db, cand_digits)
        if user and tenant_id:
            sender_digits = cand_digits
            break
    if not user or not tenant_id:
        logger.info(
            f"[global-webhook] Ignored WhatsApp AI message from unauthorized phone {sender_digits}"
        )
        return {"status": "ignored", "reason": "unauthorized_sender"}

    agent_output = await run_mitra_agent(
        user_message=message_text,
        tenant_id=tenant_id,
        user_id=user.id,
        session=db,
        conversation_id=f"wa_{sender_digits}",
        user_role=user_role or "STAFF",
    )

    reply_text = agent_output.get("final_response", "Maaf, permintaan belum dapat diproses.")

    # Try to send via tenant-specific WAHA client first, fallback to global
    reply_target = _resolve_reply_target(sender_raw, sender_digits)
    svc = WhatsAppService(db)
    config = await svc.get_config(tenant_id)
    if config and config.is_enabled:
        tenant_client = svc._get_tenant_client(config)
        await tenant_client.send_text(to=reply_target, text=reply_text)
        await svc.mark_last_message(tenant_id)
    else:
        # Fallback to global WAHA client
        from app.integrations.whatsapp.client import WAHAClient
        waha = WAHAClient()
        await waha.send_text(to=reply_target, text=reply_text)

    return {
        "status": "success",
        "intent": agent_output.get("intent"),
        "agent": agent_output.get("agent_name"),
    }
