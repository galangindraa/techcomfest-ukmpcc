import asyncio
import hashlib
import hmac
import json
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, Header, Query, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import jwt
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context, require_role
from app.config import get_settings
from app.core.exceptions import (
    AuthenticationException,
    AuthorizationException,
    EntityNotFoundException,
    ValidationException,
)
from app.core.logging import logger
from app.core.security import UserRole, decode_token, hash_password, verify_password, create_access_token
from app.models.customer_order import CustomerOrder, CustomerOrderItem, OrderSplitShare
from app.models.payment_gateway import MidtransPayment, TenantPaymentGateway
from app.models.product import Product
from app.models.store_customer import StoreCustomer, StoreCustomerOtp, WALoginChallenge
from app.models.tenant import Tenant
from app.models.tenant_voucher import TenantVoucher, CustomerVoucherUsage
from app.models.whatsapp_config import WASessionStatus, WhatsAppConfig
from app.schemas.customer_order import (
    CustomerLoginRequest,
    CustomerRegisterOtpRequest,
    CustomerRegisterRequest,
    CustomerVerifyOtpRequest,
    CustomerProfileUpdateRequest,
    CustomerOrderStatusUpdate,
    CustomerVoucherValidateRequest,
    StoreOrderCreate,
    StoreOrderItemResponse,
    StoreOrderResponse,
    StorePaymentRequest,
    CoreApiChargeRequest,
)
from app.schemas.finance import TransactionCreate, TransactionItemCreate
from app.services.finance_service import FinanceService
from app.services.midtrans_payment_service import MidtransPaymentService
from app.services.whatsapp_service import WhatsAppService
from app.utils.units import convert_quantity

router = APIRouter(tags=["Customer Store & Orders"])
POINT_VALUE_IDR = Decimal("100")


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _build_midtrans_item_details(order: CustomerOrder) -> list[dict]:
    items = [
        {
            "id": item.product_id or item.id,
            "price": int(item.unit_price),
            "quantity": int(item.quantity),
            "name": item.product_name[:50],
        }
        for item in order.items
    ]
    items_sum = sum(it["price"] * it["quantity"] for it in items)
    target_total = int(order.total_amount)
    if items_sum != target_total:
        diff = target_total - items_sum
        items.append(
            {
                "id": "DISCOUNT" if diff < 0 else "ADJUSTMENT",
                "price": diff,
                "quantity": 1,
                "name": "Diskon Voucher" if diff < 0 else "Penyesuaian",
            }
        )
    return items


async def _record_paid_order(db: AsyncSession, order: CustomerOrder, payment: MidtransPayment) -> None:
    if payment.status != "SUCCESS":
        if payment.status in {"EXPIRED", "FAILED", "CANCELED"}:
            if await _expire_unpaid_order(order, db):
                order.payment_status = payment.status
                order.status = "CANCELLED"
            else:
                order.payment_status = "PENDING"
        else:
            order.payment_status = payment.status
        return
    order.payment_status = "SUCCESS"
    if order.status in ("PENDING_PAYMENT", "CANCELLED"):
        order.status = "CONFIRMED"

    # Re-read the committed DB column under row lock (bypasses SQLAlchemy Identity Map cache
    # and InnoDB REPEATABLE READ snapshot) so concurrent pollers/webhooks never record twice.
    locked_tx_id = await db.scalar(
        select(CustomerOrder.financial_transaction_id)
        .where(CustomerOrder.id == order.id)
        .with_for_update()
    )
    if locked_tx_id is not None:
        order.financial_transaction_id = locked_tx_id
        return

    if not order.financial_transaction_id:
        from app.services.branch_service import get_main_branch_id
        effective_branch_id = order.branch_id or await get_main_branch_id(db, order.tenant_id)
        if not order.branch_id and effective_branch_id:
            order.branch_id = effective_branch_id
        transaction = await FinanceService(db).record_transaction(
            order.tenant_id,
            TransactionCreate(
                transaction_type="income",
                category="penjualan_online",
                payment_method="midtrans",
                source="customer_order",
                description=f"Pesanan online {order.order_number}",
                items=[TransactionItemCreate(
                    product_id=item.product_id,
                    item_name=item.product_name,
                    quantity=item.quantity,
                    unit=item.unit,
                    unit_price=item.unit_price,
                ) for item in order.items],
            ),
            trusted_total=order.total_amount,
            branch_id=effective_branch_id,
        )
        order.financial_transaction_id = transaction.id
        await db.flush()

        # Award loyalty points only after payment is confirmed
        clean_phone = _normalize_phone(order.customer_phone)
        if clean_phone and len(clean_phone) >= 5:
            cust_rec = await db.scalar(
                select(StoreCustomer).where(
                    StoreCustomer.tenant_id == order.tenant_id,
                    StoreCustomer.phone_number == clean_phone,
                ).with_for_update()
            )
            earned_pts = int(Decimal(str(order.total_amount)) // 1000)
            if not cust_rec:
                cust_rec = StoreCustomer(
                    tenant_id=order.tenant_id,
                    name=order.customer_name.strip(),
                    phone_number=clean_phone,
                    points=100 + earned_pts,
                    total_orders=1,
                    total_spent=order.total_amount,
                    membership_tier="Silver Member",
                    is_active=True,
                )
                db.add(cust_rec)
            else:
                cust_rec.total_orders += 1
                cust_rec.total_spent += order.total_amount
                cust_rec.points += earned_pts
                if cust_rec.points >= 500:
                    cust_rec.membership_tier = "VIP Member"
                elif cust_rec.points >= 200:
                    cust_rec.membership_tier = "Gold Member"
                elif cust_rec.points >= 50:
                    cust_rec.membership_tier = "Silver Member"

        # Auto-dispatch Biteship driver immediately once a DELIVERY order is paid.
        # A transient Biteship outage must never roll back a verified payment.
        if (order.fulfillment_method or "").upper() == "DELIVERY" and not order.biteship_order_id:
            try:
                from app.services.biteship_service import BiteshipService

                await BiteshipService(db).dispatch_order(
                    order.tenant_id,
                    order,
                    notify_wa=False,
                )
                logger.info(
                    "Auto-dispatched Biteship driver for paid order %s (biteship_order_id=%s)",
                    order.order_number,
                    order.biteship_order_id,
                )
            except Exception as exc:
                logger.warning(
                    "Auto-dispatch Biteship failed for paid order %s (cashier can retry in /pos/orders): %s",
                    order.order_number,
                    exc,
                )

        # Send the digital receipt once, alongside the first successful
        # reconciliation. A WhatsApp outage must not undo a verified payment.
        try:
            phone = "".join(ch for ch in (order.customer_phone or "") if ch.isdigit())
            if phone.startswith("0"):
                phone = "62" + phone[1:]
            elif phone.startswith("8"):
                phone = "62" + phone
            config = await db.scalar(select(WhatsAppConfig).where(
                WhatsAppConfig.tenant_id == order.tenant_id,
                WhatsAppConfig.is_enabled.is_(True),
                WhatsAppConfig.status == WASessionStatus.CONNECTED,
            ))
            if config and phone and phone != "-":
                tenant = await db.get(Tenant, order.tenant_id)
                client = WhatsAppService(db)._get_tenant_client(config)
                lines = [
                    f"Struk {tenant.business_name if tenant else 'Toko'}",
                    f"Pesanan: {order.order_number}",
                    f"Nama: {order.customer_name}",
                    "",
                ]
                for item in order.items:
                    qty = f"{item.quantity:f}".rstrip("0").rstrip(".")
                    amount = f"Rp{int(item.subtotal):,}".replace(",", ".")
                    lines.append(f"{item.product_name} x{qty} - {amount}")
                if (order.shipping_fee or Decimal("0")) > Decimal("0"):
                    fee_str = f"Rp{int(order.shipping_fee):,}".replace(",", ".")
                    courier_lbl = order.courier_service_name or order.courier_company or "Kurir"
                    lines.append(f"Ongkir ({courier_lbl}) - {fee_str}")
                if (order.points_discount or Decimal("0")) > Decimal("0"):
                    disc_str = f"Rp{int(order.points_discount):,}".replace(",", ".")
                    lines.append(f"Diskon Poin - -{disc_str}")

                total = f"Rp{int(order.total_amount):,}".replace(",", ".")
                lines.extend(["", f"TOTAL DIBAYAR: {total}"])

                if (order.fulfillment_method or "").upper() == "DELIVERY":
                    lines.append("")
                    if order.courier_service_name or order.courier_company:
                        lines.append(f"Kurir: {order.courier_service_name or order.courier_company}")
                    if order.biteship_waybill_id:
                        lines.append(f"No. Resi: {order.biteship_waybill_id}")
                    if order.driver_name:
                        driver_info = f"{order.driver_name} ({order.driver_phone})" if order.driver_phone else order.driver_name
                        lines.append(f"Driver: {driver_info}")

                    tracking_link = order.tracking_url
                    if not tracking_link:
                        settings = get_settings()
                        frontend_base = (settings.FRONTEND_URL or "").strip().rstrip("/")
                        if (
                            not frontend_base
                            or frontend_base.startswith("http://localhost")
                            or frontend_base.startswith("http://127.0.0.1")
                        ):
                            frontend_base = "https://frontend-zeta-one-lkftmiwcdb.vercel.app"
                        store_slug = (tenant.business_name if tenant else "store").strip().lower().replace(" ", "-")
                        tracking_link = f"{frontend_base}/store/{store_slug}/profile"
                    lines.append(f"Lacak Pengiriman: {tracking_link}")

                lines.append("")
                lines.append("Terima kasih atas pesanan Anda!")
                sent = await client.send_text(phone, "\n".join(lines))
                if not sent:
                    logger.warning("WhatsApp receipt delivery failed for order %s", order.order_number)
        except Exception as exc:
            logger.warning("WhatsApp receipt delivery failed for order %s: %s", order.order_number, exc)


async def _refund_order_points_if_needed(db: AsyncSession, order: CustomerOrder) -> None:
    """Refunds redeemed points once when an unpaid order expires or is cancelled."""
    pts = int(getattr(order, "points_redeemed", 0) or 0)
    if pts <= 0 or order.payment_status in {"SUCCESS", "PAID"}:
        return
    clean_phone = _normalize_phone(order.customer_phone)
    if not clean_phone:
        return
    cust = await db.scalar(
        select(StoreCustomer)
        .where(
            StoreCustomer.tenant_id == order.tenant_id,
            StoreCustomer.phone_number == clean_phone,
        )
        .with_for_update()
    )
    if cust:
        cust.points += pts
    order.points_redeemed = 0
    order.points_discount = Decimal("0.00")


async def _refund_order_voucher_if_needed(db: AsyncSession, order: CustomerOrder) -> None:
    """Restores voucher usage quota & removes CustomerVoucherUsage when an unpaid order expires or is cancelled."""
    if order.payment_status in {"SUCCESS", "PAID"}:
        return
    usages = (
        await db.scalars(
            select(CustomerVoucherUsage).where(
                CustomerVoucherUsage.tenant_id == order.tenant_id,
                CustomerVoucherUsage.order_id == order.id,
            )
        )
    ).all()
    for usage in usages:
        voucher = await db.scalar(
            select(TenantVoucher)
            .where(TenantVoucher.id == usage.voucher_id)
            .with_for_update()
        )
        if voucher and voucher.usage_count > 0:
            voucher.usage_count -= 1
        await db.delete(usage)


def _is_voucher_currently_available(v: TenantVoucher, now_utc: datetime) -> bool:
    if not v.is_active:
        return False
    if v.expires_at and v.expires_at < now_utc:
        return False
    if v.usage_limit is not None and v.usage_count >= v.usage_limit:
        return False
    return True


async def _expire_unpaid_order(order: CustomerOrder, db: Optional[AsyncSession] = None) -> bool:
    if order.status != "PENDING_PAYMENT" or not order.created_at:
        return False
    created_at = order.created_at
    if created_at.tzinfo is not None:
        created_at = created_at.astimezone(timezone.utc).replace(tzinfo=None)
    if datetime.now(timezone.utc).replace(tzinfo=None) - created_at < timedelta(minutes=30):
        return False
    if db is not None:
        await _refund_order_points_if_needed(db, order)
        await _refund_order_voucher_if_needed(db, order)
    order.payment_status = "EXPIRED"
    order.status = "CANCELLED"
    return True


async def _resolve_tenant(db: AsyncSession, identifier: str) -> Tenant:
    # 1. Try direct ID lookup
    tenant = await db.get(Tenant, identifier)
    if tenant and tenant.is_active:
        return tenant

    # 2. Try slug / business_name matching
    slug_norm = identifier.strip().lower().replace("-", " ")
    stmt = select(Tenant).where(
        Tenant.is_active.is_(True),
        or_(
            func.lower(Tenant.business_name) == slug_norm,
            func.lower(Tenant.business_name) == identifier.strip().lower(),
            func.replace(func.lower(Tenant.business_name), " ", "-") == identifier.strip().lower(),
        ),
    )
    tenant = await db.scalar(stmt)
    if not tenant:
        raise EntityNotFoundException("Toko", identifier)
    return tenant


class WALoginInitRequest(BaseModel):
    business_slug: Optional[str] = None


def _normalize_wa_bot_phone(raw_phone: Optional[str]) -> str:
    digits = "".join(ch for ch in str(raw_phone or "") if ch.isdigit())
    if not digits:
        return ""
    if digits.startswith("0"):
        return "62" + digits[1:]
    if digits.startswith("8"):
        return "62" + digits
    return digits


async def _backfill_wa_bot_phone_if_missing(
    db: AsyncSession,
    cfg: Optional[WhatsAppConfig],
) -> Optional[WhatsAppConfig]:
    """If a connected WAHA config is missing phone_number, fetch me.id live from WAHA and persist it."""
    if not cfg:
        return None
    if _normalize_wa_bot_phone(cfg.phone_number):
        return cfg
    try:
        import httpx

        settings = get_settings()
        base_url = (cfg.waha_base_url or getattr(settings, "WAHA_BASE_URL", "") or "").rstrip("/")
        api_key = cfg.waha_api_key or getattr(settings, "WAHA_API_KEY", "") or ""
        if not base_url:
            return cfg
        headers = {"X-Api-Key": api_key} if api_key else {}
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(f"{base_url}/api/sessions/{cfg.session_name}", headers=headers)
            if resp.status_code == 200:
                payload = resp.json() or {}
                me = payload.get("me") or {}
                raw_id = str(me.get("id") or "")
                extracted = _normalize_wa_bot_phone(raw_id.split("@")[0])
                if extracted:
                    cfg.phone_number = extracted
                    await db.flush()
    except Exception as exc:
        logger.warning("Could not backfill WAHA phone_number for session %s: %s", cfg.session_name, exc)
    return cfg


async def _resolve_active_wa_bot_config(
    db: AsyncSession,
    preferred_tenant_id: Optional[str] = None,
) -> Optional[WhatsAppConfig]:
    """Finds an active CONNECTED WAHA bot config (prefers target store's own bot, else platform active bot)."""
    if preferred_tenant_id:
        own = await db.scalar(
            select(WhatsAppConfig).where(
                WhatsAppConfig.tenant_id == preferred_tenant_id,
                WhatsAppConfig.is_enabled.is_(True),
                WhatsAppConfig.status == WASessionStatus.CONNECTED,
            )
        )
        own = await _backfill_wa_bot_phone_if_missing(db, own)
        if own and _normalize_wa_bot_phone(own.phone_number):
            return own

    candidate = await db.scalar(
        select(WhatsAppConfig)
        .where(
            WhatsAppConfig.is_enabled.is_(True),
            WhatsAppConfig.status == WASessionStatus.CONNECTED,
        )
        .order_by(WhatsAppConfig.connected_at.desc(), WhatsAppConfig.updated_at.desc())
        .limit(1)
    )
    candidate = await _backfill_wa_bot_phone_if_missing(db, candidate)
    if candidate and _normalize_wa_bot_phone(candidate.phone_number):
        return candidate
    return None


@router.post("/store/auth/wa/init")
async def init_whatsapp_customer_login(
    data: Optional[WALoginInitRequest] = None,
    db: AsyncSession = Depends(get_db),
):
    """
    Starts a JIWA+-style WhatsApp reverse-OTP login challenge.
    Customer sends the prefilled message containing the UUID code to our WAHA bot,
    then returns and taps Refresh to complete global login automatically.
    """
    from urllib.parse import quote

    business_slug = (data.business_slug or "").strip() if data else ""
    tenant = await _resolve_tenant(db, business_slug) if business_slug else None

    bot_cfg = await _resolve_active_wa_bot_config(
        db, preferred_tenant_id=tenant.id if tenant else None
    )
    bot_phone = _normalize_wa_bot_phone(bot_cfg.phone_number if bot_cfg else None)
    if not bot_phone:
        raise ValidationException(
            "Layanan login WhatsApp sedang tidak tersedia saat ini. Mohon coba beberapa saat lagi."
        )

    challenge_id = str(uuid.uuid4())
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    expires_at = now_utc + timedelta(minutes=10)

    challenge = WALoginChallenge(
        id=challenge_id,
        tenant_id=tenant.id if tenant else (bot_cfg.tenant_id if bot_cfg else None),
        bot_phone=bot_phone,
        status="PENDING",
        expires_at=expires_at,
    )
    db.add(challenge)
    await db.commit()

    brand_label = "MITRA"
    message_text = (
        f"Halo {brand_label}, Saya ingin masuk atau daftar ke aplikasi {brand_label} "
        f"menggunakan nomor WhatsApp ini.\n\n"
        f"Setelah pesan terkirim, kembali ke aplikasi {brand_label} dan ketuk tombol "
        f"\"Refresh\" untuk melanjutkan proses login.\n\n"
        f"{challenge_id}"
    )
    wa_url = f"https://wa.me/{bot_phone}?text={quote(message_text, safe='')}"

    return {
        "status": "pending",
        "challenge_id": challenge_id,
        "bot_phone": bot_phone,
        "message_text": message_text,
        "wa_url": wa_url,
        "expires_in_seconds": 600,
    }


@router.get("/store/auth/wa/status/{challenge_id}")
async def check_whatsapp_customer_login_status(
    challenge_id: str,
    business_slug: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """Checks whether the customer's WhatsApp login message has been received & verified by WAHA webhook."""
    challenge = await db.get(WALoginChallenge, challenge_id.strip())
    if not challenge:
        raise EntityNotFoundException("Sesi login WhatsApp", challenge_id)

    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if challenge.status == "PENDING":
        if challenge.expires_at < now_utc:
            challenge.status = "EXPIRED"
            await db.commit()
            return {
                "status": "EXPIRED",
                "message": "Kode login sudah kedaluwarsa. Silakan buat sesi login baru.",
            }
        return {
            "status": "PENDING",
            "message": "Pesan WhatsApp belum diterima. Pastikan Anda sudah menekan tombol Kirim di WhatsApp lalu ketuk Refresh.",
        }

    if challenge.status == "EXPIRED":
        return {
            "status": "EXPIRED",
            "message": "Kode login sudah kedaluwarsa. Silakan buat sesi login baru.",
        }

    # Allow idempotent polling for up to 3 minutes after consumption (in case auto-poll + Refresh click race)
    if challenge.status == "CONSUMED" and challenge.consumed_at:
        if (now_utc - challenge.consumed_at).total_seconds() > 180:
            return {
                "status": "EXPIRED",
                "message": "Sesi login ini sudah digunakan. Silakan mulai login baru.",
            }

    if challenge.status not in ("VERIFIED", "CONSUMED") or not challenge.verified_phone:
        return {
            "status": "PENDING",
            "message": "Menunggu verifikasi pesan WhatsApp Anda.",
        }

    target_tenant = None
    clean_slug = (business_slug or "").strip()
    if clean_slug:
        target_tenant = await _resolve_tenant(db, clean_slug)
    elif challenge.tenant_id:
        target_tenant = await db.get(Tenant, challenge.tenant_id)
    if not target_tenant:
        target_tenant = await db.scalar(
            select(Tenant).where(Tenant.is_active.is_(True)).order_by(Tenant.created_at.asc()).limit(1)
        )
    if not target_tenant:
        raise ValidationException("Belum ada toko aktif tersedia.")

    origin_customer = None
    if challenge.customer_id:
        origin_customer = await db.get(StoreCustomer, challenge.customer_id)

    if origin_customer and origin_customer.is_active:
        customer = await _ensure_tenant_customer_from_source(db, target_tenant, origin_customer)
    else:
        customer = await db.scalar(
            select(StoreCustomer).where(
                StoreCustomer.tenant_id == target_tenant.id,
                StoreCustomer.phone_number == challenge.verified_phone,
            )
        )
        if not customer:
            customer = StoreCustomer(
                id=str(uuid.uuid4()),
                tenant_id=target_tenant.id,
                name=(challenge.verified_name or "Pelanggan").strip()[:255] or "Pelanggan",
                phone_number=challenge.verified_phone,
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
            await db.commit()
            await db.refresh(customer)
        challenge.customer_id = customer.id

    if challenge.status == "VERIFIED":
        challenge.status = "CONSUMED"
        challenge.consumed_at = now_utc
        await db.commit()

    session_data = await _issue_customer_session_payload(
        db,
        target_tenant,
        customer,
        f"Selamat datang, {customer.name}!",
    )
    return {
        "status": "VERIFIED",
        "message": session_data["message"],
        "customer": session_data["customer"],
        "token": session_data["token"],
        "vouchers": session_data["vouchers"] if clean_slug else [],
    }


@router.post("/store/global/customer/login")
async def global_customer_login(
    data: CustomerLoginRequest,
    db: AsyncSession = Depends(get_db),
):
    """Global customer login usable from /store directory or mobile app home screen."""
    clean_phone = _normalize_phone(data.phone)
    if not clean_phone or len(clean_phone) < 5:
        raise ValidationException("Nomor WhatsApp/telepon tidak valid.")

    candidates = list(
        (
            await db.scalars(
                select(StoreCustomer)
                .where(
                    StoreCustomer.phone_number == clean_phone,
                    StoreCustomer.is_active.is_(True),
                )
                .order_by(StoreCustomer.updated_at.desc())
            )
        ).all()
    )
    if not candidates:
        raise ValidationException(
            "Akun pelanggan belum terdaftar. Silakan buka salah satu toko lalu daftar member terlebih dahulu."
        )

    matched = None
    has_any_password = False
    for cand in candidates:
        if cand.password_hash:
            has_any_password = True
            if data.password and verify_password(data.password, cand.password_hash):
                matched = cand
                break

    if not has_any_password:
        raise ValidationException(
            "Akun belum mengaktifkan kata sandi. Silakan masuk dengan Google atau daftar ulang lewat OTP WhatsApp."
        )
    if not matched:
        raise ValidationException(
            "Nomor WhatsApp atau kata sandi yang Anda masukkan salah."
        )

    token = create_access_token(
        {
            "sub": matched.id,
            "tenant_id": matched.tenant_id,
            "phone": matched.phone_number,
            "email": matched.email,
            "name": matched.name,
            "role": "CUSTOMER",
            "scope": "global_customer",
        },
        expires_delta=timedelta(days=30),
    )
    return {
        "status": "success",
        "message": f"Selamat datang kembali, {matched.name}!",
        "customer": _serialize_customer(matched),
        "token": token,
        "vouchers": [],
    }


@router.get("/store/global/customer/me")
async def global_customer_me(
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Returns global customer identity from a customer JWT token without binding to one store."""
    customer = await _resolve_global_customer_origin(db, authorization, required=True)
    return {
        "status": "success",
        "customer": _serialize_customer(customer),
    }


@router.get("/store/directory/list")
async def list_public_tenants(db: AsyncSession = Depends(get_db)):
    """List all active stores/tenants for customer discovery, sitemap, and mobile apps."""
    from app.models.branch import Branch
    from app.services.subscription_service import get_tenant_entitlements

    stmt = select(Tenant).where(Tenant.is_active.is_(True)).order_by(Tenant.business_name.asc())
    tenants = list((await db.scalars(stmt)).all())

    branch_counts_rows = (
        await db.execute(
            select(Branch.tenant_id, func.count(Branch.id).label("cnt"))
            .where(Branch.is_active.is_(True))
            .group_by(Branch.tenant_id)
        )
    ).all()
    branch_counts = {row.tenant_id: int(row.cnt or 0) for row in branch_counts_rows}

    items = []
    for t in tenants:
        ent = await get_tenant_entitlements(db, t)
        online_enabled = bool(
            ent["has_active_subscription"]
            and ent["entitlements"].get("online_store_qr", False)
        )
        items.append(
            {
                "id": t.id,
                "business_name": t.business_name,
                "business_type": t.business_type,
                "logo_url": t.logo_url,
                "promo_banner_url": t.promo_banner_url,
                "store_accent_color": t.store_accent_color or "#dc2626",
                "store_hours": t.store_hours or "08:00 - 22:00 WIB",
                "store_description": t.store_description,
                "business_address": t.business_address,
                "branches_count": max(1, branch_counts.get(t.id, 0)),
                "online_store_enabled": online_enabled,
                "slug": (t.business_name or "store").lower().replace(" ", "-"),
            }
        )
    return items


@router.get("/store/{tenant_id}")
async def public_store(
    tenant_id: str,
    branch_id: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _resolve_tenant(db, tenant_id)
    actual_tenant_id = tenant.id

    from app.services.subscription_service import get_tenant_entitlements
    from app.services.branch_service import ensure_main_branch, get_branch_stock_map
    from app.models.branch import Branch

    ent = await get_tenant_entitlements(db, tenant)
    if not ent["has_active_subscription"] or not ent["entitlements"].get("online_store_qr", False):
        raise AuthorizationException(
            "Toko ini belum mengaktifkan fitur Toko Online & Pemesanan QR pada paket langganannya."
        )

    main_branch = await ensure_main_branch(db, tenant)
    active_branches = list(
        (
            await db.scalars(
                select(Branch)
                .where(Branch.tenant_id == actual_tenant_id, Branch.is_active.is_(True))
                .order_by(Branch.is_main.desc(), Branch.name.asc())
            )
        ).all()
    )
    cleaned_bid = (branch_id or "").strip()
    selected_branch = next((b for b in active_branches if b.id == cleaned_bid), None) or main_branch

    all_rows = await db.scalars(
        select(Product)
        .where(
            Product.tenant_id == actual_tenant_id,
            Product.is_active.is_(True),
        )
        .order_by(Product.name.asc())
    )
    all_products = all_rows.all()
    branch_stock_map = await get_branch_stock_map(db, actual_tenant_id, selected_branch.id)
    stock_map = {p.id: branch_stock_map.get(p.id, Decimal("0.000")) for p in all_products}

    saleable = [
        p for p in all_products
        if p.product_type in ["finished_good", "finished_goods", "retail", "service"]
    ]

    gateway = await db.scalar(select(TenantPaymentGateway).where(
        TenantPaymentGateway.tenant_id == actual_tenant_id,
        TenantPaymentGateway.provider == "midtrans",
        TenantPaymentGateway.is_active.is_(True),
        TenantPaymentGateway.connection_status == "CONNECTED",
    ))

    from app.models.delivery_config import TenantDeliveryConfig
    delivery_cfg = await db.scalar(select(TenantDeliveryConfig).where(
        TenantDeliveryConfig.tenant_id == actual_tenant_id,
        TenantDeliveryConfig.provider == "biteship",
        TenantDeliveryConfig.is_enabled.is_(True),
    ))
    branch_has_pin = bool(
        selected_branch
        and selected_branch.latitude is not None
        and selected_branch.longitude is not None
    )
    legacy_main_has_origin = bool(
        selected_branch
        and selected_branch.is_main
        and delivery_cfg
        and (
            delivery_cfg.origin_area_id
            or delivery_cfg.origin_postal_code
            or (delivery_cfg.origin_latitude is not None and delivery_cfg.origin_longitude is not None)
        )
    )
    delivery_enabled = bool(
        ent["entitlements"].get("delivery_biteship", False)
        and delivery_cfg
        and delivery_cfg.api_key_encrypted
        and (branch_has_pin or legacy_main_has_origin)
    )

    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    voucher_rows = (
        await db.scalars(
            select(TenantVoucher).where(
                TenantVoucher.tenant_id == actual_tenant_id,
                TenantVoucher.is_active.is_(True),
            )
        )
    ).all()
    active_vouchers = [
        v
        for v in voucher_rows
        if (v.expires_at is None or v.expires_at.replace(tzinfo=None) > now_utc)
        and (v.usage_limit is None or v.usage_count < v.usage_limit)
    ]

    product_items = []
    for p in saleable:
        has_recipe = bool(p.recipes)
        if p.product_type == "service":
            is_avail = True
            max_producible = 999
        elif has_recipe:
            recipe = p.recipes[0]
            if recipe.items:
                portion_limits = []
                for item in recipe.items:
                    avail_stock = stock_map.get(item.ingredient_id, Decimal("0"))
                    ingredient_obj = next((x for x in all_products if x.id == item.ingredient_id), None)
                    ingredient_unit = ingredient_obj.unit if ingredient_obj else item.unit
                    converted_stock = convert_quantity(avail_stock, ingredient_unit, item.unit)
                    if item.quantity_required > Decimal("0"):
                        portions = int(converted_stock // item.quantity_required)
                        portion_limits.append(max(0, portions))
                    else:
                        portion_limits.append(0)
                max_producible = min(portion_limits) if portion_limits else 0
            else:
                max_producible = max(0, int(stock_map.get(p.id, Decimal("0"))))
            is_avail = max_producible > 0
        else:
            max_producible = max(0, int(stock_map.get(p.id, Decimal("0"))))
            is_avail = max_producible > 0

        product_items.append({
            "id": p.id,
            "name": p.name,
            "description": p.description or f"Menu spesial {tenant.business_name}",
            "category": (p.category or "coffee").upper(),
            "unit": p.unit or "cup",
            "price": float(p.selling_price),
            "image_url": p.image_url,
            "is_available": is_avail,
            "available": is_avail,
            "is_delivery_available": bool(p.is_delivery_available),
            "max_producible": max_producible,
        })

    return {
        "business": {
            "id": tenant.id,
            "name": tenant.business_name,
            "address": tenant.business_address,
            "currency": tenant.currency,
            "logo_url": tenant.logo_url,
            "promo_banner_url": tenant.promo_banner_url,
            "store_description": tenant.store_description,
            "store_hours": tenant.store_hours,
            "store_accent_color": tenant.store_accent_color or "#dc2626",
            "store_text_color": tenant.store_text_color or "#0f172a",
            "store_header_bg": tenant.store_header_bg or "#1c130e",
            "store_page_bg": tenant.store_page_bg or "#f8fafc",
            "store_layout": tenant.store_layout or "grid",
            "store_fulfillment_method": tenant.store_fulfillment_method or "COUNTER_PICKUP",
            "store_whatsapp": tenant.store_whatsapp,
        },
        "business_name": tenant.business_name,
        "logo_url": tenant.logo_url,
        "promo_banner_url": tenant.promo_banner_url,
        "og_title": tenant.og_title,
        "og_description": tenant.og_description,
        "og_image_url": tenant.og_image_url,
        "description": tenant.store_description or "Espresso bar, manual brew & artisan bakery dengan bahan segar setiap hari.",
        "address": tenant.business_address or "Indonesia",
        "opening_hours": tenant.store_hours or "08:00 - 22:00 WIB",
        "accent_color": tenant.store_accent_color or "#dc2626",
        "text_color": tenant.store_text_color or "#0f172a",
        "header_bg": tenant.store_header_bg or "#1c130e",
        "page_bg": tenant.store_page_bg or "#f8fafc",
        "layout": tenant.store_layout or "grid",
        "store_fulfillment_method": tenant.store_fulfillment_method or "COUNTER_PICKUP",
        "whatsapp": tenant.store_whatsapp,
        "payment_enabled": bool(gateway),
        "delivery_enabled": delivery_enabled,
        "delivery_origin_area": delivery_cfg.origin_area_name if delivery_cfg else None,
        "client_key": gateway.client_key if gateway else None,
        "environment": gateway.environment if gateway else "SANDBOX",
        "active_voucher_count": len(active_vouchers),
        "has_active_vouchers": len(active_vouchers) > 0,
        "selected_branch_id": selected_branch.id,
        "selected_branch_name": re.sub(r"\s*\(pusat\)\s*", "", selected_branch.name or "", flags=re.IGNORECASE).strip() or selected_branch.name,
        "branches": [
            {
                "id": b.id,
                "name": re.sub(r"\s*\(pusat\)\s*", "", b.name or "", flags=re.IGNORECASE).strip() or b.name,
                "code": b.code,
                "address": b.address,
                "postal_code": b.postal_code,
                "latitude": b.latitude,
                "longitude": b.longitude,
                "phone_number": b.phone_number,
                "is_main": bool(b.is_main),
            }
            for b in active_branches
        ],
        "products": product_items,
    }


def _normalize_phone(raw_phone: Any) -> str:
    if not raw_phone or not isinstance(raw_phone, str):
        return ""
    cleaned = "".join(filter(str.isdigit, raw_phone))
    if cleaned.startswith("62"):
        cleaned = "0" + cleaned[2:]
    elif cleaned.startswith("8"):
        cleaned = "0" + cleaned
    return cleaned


async def _get_customer_used_voucher_codes(db: AsyncSession, tenant_id: str, phone: Optional[str]) -> set[str]:
    if not phone:
        return set()
    clean_phone = _normalize_phone(phone)
    if not clean_phone or len(clean_phone) < 5:
        return set()
    phone_variants = _exact_phone_variants(clean_phone)

    stmt = select(CustomerVoucherUsage.voucher_code).where(
        CustomerVoucherUsage.tenant_id == tenant_id,
        CustomerVoucherUsage.customer_phone.in_(phone_variants),
    )
    rows = await db.scalars(stmt)
    used_codes = {c.upper() for c in rows.all()}

    orders_stmt = select(CustomerOrder.notes).where(
        CustomerOrder.tenant_id == tenant_id,
        CustomerOrder.status != "CANCELLED",
        CustomerOrder.customer_phone.in_(phone_variants),
        CustomerOrder.notes.like("%[Voucher:%"),
    )
    order_rows = await db.scalars(orders_stmt)
    for notes_text in order_rows.all():
        if notes_text:
            match = re.search(r"\[Voucher:\s*([A-Za-z0-9_-]+)", notes_text)
            if match:
                used_codes.add(match.group(1).upper())

    return used_codes


async def _is_voucher_already_used(db: AsyncSession, tenant_id: str, phone: Optional[str], voucher_code: str) -> bool:
    if not phone:
        return False
    used_codes = await _get_customer_used_voucher_codes(db, tenant_id, phone)
    return voucher_code.strip().upper() in used_codes


def _serialize_customer(customer: StoreCustomer) -> dict:
    joined_date = (
        customer.created_at.strftime("%d %b %Y")
        if customer.created_at
        else datetime.now(timezone.utc).strftime("%d %b %Y")
    )
    return {
        "id": customer.id,
        "tenant_id": customer.tenant_id,
        "name": customer.name,
        "phone": customer.phone_number,
        "email": customer.email or "",
        "membership_tier": customer.membership_tier,
        "points": customer.points,
        "total_orders": customer.total_orders,
        "total_spent": float(customer.total_spent),
        "joined_at": joined_date,
        "has_password": bool(customer.password_hash),
        "saved_address": customer.saved_address or "",
        "saved_area_id": customer.saved_area_id or "",
        "saved_postal_code": customer.saved_postal_code or "",
        "saved_latitude": customer.saved_latitude,
        "saved_longitude": customer.saved_longitude,
        "saved_delivery_note": customer.saved_delivery_note or "",
    }


async def _ensure_tenant_customer_from_source(
    db: AsyncSession,
    tenant: Tenant,
    source_customer: StoreCustomer,
) -> StoreCustomer:
    """
    Ensures a globally authenticated customer has a tenant-isolated StoreCustomer
    record for `tenant`. Points, order history, and vouchers remain strictly per-store
    while identity & saved delivery coordinates follow the user seamlessly.
    """
    if source_customer.tenant_id == tenant.id:
        return source_customer

    existing = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.tenant_id == tenant.id,
            StoreCustomer.phone_number == source_customer.phone_number,
        )
    )
    if not existing and source_customer.email and source_customer.is_email_verified:
        existing = await db.scalar(
            select(StoreCustomer).where(
                StoreCustomer.tenant_id == tenant.id,
                func.lower(StoreCustomer.email) == source_customer.email.strip().lower(),
                StoreCustomer.is_email_verified.is_(True),
            )
        )

    if existing:
        if not existing.is_active:
            raise AuthorizationException("Akun member tidak aktif di toko ini.")
        dirty = False
        if not existing.email and source_customer.email:
            existing.email = source_customer.email
            existing.is_email_verified = source_customer.is_email_verified
            dirty = True
        if not existing.password_hash and source_customer.password_hash:
            existing.password_hash = source_customer.password_hash
            dirty = True
        if not existing.saved_address and source_customer.saved_address:
            existing.saved_address = source_customer.saved_address
            existing.saved_area_id = source_customer.saved_area_id
            existing.saved_postal_code = source_customer.saved_postal_code
            existing.saved_latitude = source_customer.saved_latitude
            existing.saved_longitude = source_customer.saved_longitude
            existing.saved_delivery_note = source_customer.saved_delivery_note
            dirty = True
        if dirty:
            await db.commit()
            await db.refresh(existing)
        return existing

    created = StoreCustomer(
        id=str(uuid.uuid4()),
        tenant_id=tenant.id,
        name=source_customer.name,
        phone_number=source_customer.phone_number,
        email=source_customer.email,
        is_email_verified=source_customer.is_email_verified,
        password_hash=source_customer.password_hash,
        membership_tier="MEMBER_REGULER",
        points=0,
        total_orders=0,
        total_spent=Decimal("0.00"),
        saved_address=source_customer.saved_address,
        saved_area_id=source_customer.saved_area_id,
        saved_postal_code=source_customer.saved_postal_code,
        saved_latitude=source_customer.saved_latitude,
        saved_longitude=source_customer.saved_longitude,
        saved_delivery_note=source_customer.saved_delivery_note,
        is_active=True,
    )
    db.add(created)
    await db.commit()
    await db.refresh(created)
    return created


async def _issue_customer_session_payload(
    db: AsyncSession,
    tenant: Tenant,
    customer: StoreCustomer,
    message: str,
) -> dict:
    """Issues a global customer JWT token (usable across stores while keeping loyalty per-store) and loads unused active vouchers."""
    token = create_access_token(
        {
            "sub": customer.id,
            "tenant_id": tenant.id,
            "phone": customer.phone_number,
            "email": customer.email,
            "name": customer.name,
            "role": "CUSTOMER",
            "scope": "global_customer",
        },
        expires_delta=timedelta(days=30),
    )
    v_rows = await db.scalars(
        select(TenantVoucher)
        .where(
            TenantVoucher.tenant_id == tenant.id,
            TenantVoucher.is_active.is_(True),
        )
        .order_by(TenantVoucher.created_at.desc())
    )
    used_codes = await _get_customer_used_voucher_codes(db, tenant.id, customer.phone_number)
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    vouchers = [
        {
            "id": v.id,
            "code": v.code,
            "title": v.title,
            "description": v.description or "",
            "discount_type": v.discount_type,
            "discount_value": float(v.discount_value),
            "min_order": float(v.min_order),
            "max_discount": float(v.max_discount) if v.max_discount else None,
        }
        for v in v_rows.all()
        if v.code.upper() not in used_codes and _is_voucher_currently_available(v, now_utc)
    ]
    return {
        "status": "success",
        "message": message,
        "customer": _serialize_customer(customer),
        "token": token,
        "vouchers": vouchers,
    }


def _extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    tok = authorization.split(" ", 1)[1].strip()
    return tok or None


async def _resolve_global_customer_origin(
    db: AsyncSession,
    authorization: Optional[str],
    required: bool = True,
) -> Optional[StoreCustomer]:
    tok = _extract_bearer_token(authorization)
    if not tok:
        if required:
            raise AuthenticationException("Autentikasi member diperlukan.")
        return None
    try:
        payload = decode_token(tok)
    except Exception:
        if required:
            raise AuthenticationException("Token member tidak valid atau kedaluwarsa.")
        return None
    if payload.get("role") != "CUSTOMER":
        if required:
            raise AuthorizationException("Sesi member tidak valid.")
        return None
    customer_id = payload.get("sub")
    origin_customer = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.id == customer_id,
            StoreCustomer.is_active.is_(True),
        )
    )
    if not origin_customer and required:
        raise AuthenticationException("Akun member tidak ditemukan.")
    return origin_customer


async def _resolve_authenticated_customer(
    db: AsyncSession,
    tenant: Tenant,
    authorization: Optional[str],
    required: bool = True,
) -> Optional[StoreCustomer]:
    origin_customer = await _resolve_global_customer_origin(
        db, authorization, required=required
    )
    if not origin_customer:
        return None
    if origin_customer.tenant_id == tenant.id:
        return origin_customer
    return await _ensure_tenant_customer_from_source(db, tenant, origin_customer)


def _exact_phone_variants(raw_phone: str) -> list[str]:
    """Builds exact normalized Indonesian phone variants (08..., 628..., +628...) without fuzzy suffix wildcards."""
    clean = _normalize_phone(raw_phone)
    if not clean:
        return []
    variants = {clean, raw_phone.strip()}
    if clean.startswith("0") and len(clean) >= 9:
        intl = "62" + clean[1:]
        variants.add(intl)
        variants.add("+" + intl)
    elif clean.startswith("62") and len(clean) >= 10:
        local = "0" + clean[2:]
        variants.add(local)
        variants.add("+" + clean)
    return sorted(v for v in variants if v)


async def _verify_active_staff_jwt(db: AsyncSession, tenant_id: str, payload: dict) -> bool:
    if payload.get("type") != "access" or not payload.get("sub"):
        return False
    from app.models.user import User
    from app.repositories.tenant_repo import TenantRepository

    user = await db.get(User, payload["sub"])
    if not user or not user.is_active:
        return False
    tv = payload.get("tv")
    if tv is None or int(tv) != int(getattr(user, "token_version", 1)):
        return False
    member = await TenantRepository(db).get_member(tenant_id, user.id)
    return member is not None


async def _authorize_order_access(
    db: AsyncSession,
    order: CustomerOrder,
    access_token: Optional[str],
    authorization: Optional[str],
) -> None:
    if access_token and hmac.compare_digest(order.access_token_hash, _hash_token(access_token)):
        return
    tok = _extract_bearer_token(authorization)
    if tok:
        try:
            payload = decode_token(tok)
        except Exception:
            payload = None
        if payload:
            if payload.get("role") == "CUSTOMER":
                cust = await db.get(StoreCustomer, payload.get("sub"))
                is_global = payload.get("scope") == "global_customer"
                tenant_matches = payload.get("tenant_id") == order.tenant_id and (
                    cust is not None and cust.tenant_id == order.tenant_id
                )
                if (
                    cust
                    and cust.is_active
                    and (is_global or tenant_matches)
                    and _normalize_phone(cust.phone_number) == _normalize_phone(order.customer_phone)
                ):
                    return
            elif await _verify_active_staff_jwt(db, order.tenant_id, payload):
                return
    raise EntityNotFoundException("Pesanan", order.id)


async def _authorize_kds_access(
    db: AsyncSession,
    tenant: Tenant,
    kds_token: Optional[str],
    x_kds_token: Optional[str],
    authorization: Optional[str],
) -> Optional[str]:
    """Authorizes KDS access and returns an optional locked branch_id."""
    authorized = False
    locked_branch_id: Optional[str] = None
    tok = _extract_bearer_token(authorization)
    if tok:
        try:
            payload = decode_token(tok)
        except Exception:
            payload = None
        if payload and await _verify_active_staff_jwt(db, tenant.id, payload):
            authorized = True
            from app.repositories.tenant_repo import TenantRepository
            staff_member = await TenantRepository(db).get_member(tenant.id, payload.get("sub", ""))
            if staff_member and staff_member.role.upper() != UserRole.OWNER.value and getattr(staff_member, "branch_id", None):
                locked_branch_id = staff_member.branch_id
    if not authorized:
        raw_kds = x_kds_token or kds_token
        if raw_kds:
            try:
                payload = decode_token(raw_kds)
                if payload.get("scope") == "kds" and payload.get("tenant_id") == tenant.id:
                    authorized = True
                    locked_branch_id = payload.get("branch_id") or None
            except Exception:
                pass
    if not authorized:
        raise AuthenticationException("Akses KDS Dapur memerlukan sesi staf toko atau KDS token yang valid.")

    from app.services.subscription_service import get_tenant_entitlements

    ent = await get_tenant_entitlements(db, tenant)
    if not ent["has_active_subscription"] or not ent["entitlements"].get("kds", False):
        raise AuthorizationException(
            f"Fitur Layar Dapur / Barista (KDS) tidak aktif pada paket {ent['plan_name']} toko ini."
        )
    return locked_branch_id


@router.post("/store/{tenant_id}/customer/register/request-otp")
async def customer_store_register_request_otp(
    tenant_id: str,
    data: CustomerRegisterOtpRequest,
    db: AsyncSession = Depends(get_db),
):
    """Validates registration input and dispatches a 6-digit WAHA OTP using the tenant's WhatsApp session."""
    tenant = await _resolve_tenant(db, tenant_id)
    settings = get_settings()
    clean_phone = _normalize_phone(data.phone)
    if not clean_phone or len(clean_phone) < 8:
        raise ValidationException("Nomor WhatsApp/HP minimal 8 digit angka yang valid.")

    auth_source = "manual"
    resolved_name = (data.name or "").strip()
    resolved_email = data.email.strip().lower() if data.email and data.email.strip() else None

    if data.google_signup_token:
        try:
            g_payload = jwt.decode(
                data.google_signup_token,
                settings.JWT_SECRET_KEY,
                algorithms=[settings.JWT_ALGORITHM],
            )
        except jwt.ExpiredSignatureError:
            raise ValidationException("Sesi Google sudah kedaluwarsa. Silakan ulangi daftar dengan Google.")
        except jwt.InvalidTokenError:
            raise ValidationException("Token pendaftaran Google tidak valid.")

        token_tenant_id = g_payload.get("tenant_id")
        if g_payload.get("purpose") != "store_google_signup" or (
            token_tenant_id and token_tenant_id != tenant.id
        ):
            raise ValidationException("Token pendaftaran Google tidak cocok untuk toko ini.")

        auth_source = "google"
        resolved_name = (data.name or g_payload.get("name") or "Pelanggan").strip()
        resolved_email = (g_payload.get("email") or "").strip().lower() or resolved_email
        password_hash = hash_password(secrets.token_urlsafe(32))
    else:
        if len(resolved_name) < 2:
            raise ValidationException("Nama lengkap minimal 2 karakter.")
        if not data.password:
            raise ValidationException("Kata sandi wajib diisi.")
        password_hash = hash_password(data.password)

    existing = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.tenant_id == tenant.id,
            StoreCustomer.phone_number == clean_phone,
        )
    )
    if existing and existing.password_hash:
        raise ValidationException(
            "Nomor WhatsApp ini sudah terdaftar di toko ini. Silakan masuk menggunakan kata sandi Anda."
        )

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    recent_otp = await db.scalar(
        select(StoreCustomerOtp)
        .where(
            StoreCustomerOtp.tenant_id == tenant.id,
            StoreCustomerOtp.phone_number == clean_phone,
            StoreCustomerOtp.used_at.is_(None),
            StoreCustomerOtp.created_at >= now - timedelta(seconds=30),
        )
        .order_by(StoreCustomerOtp.created_at.desc())
    )
    if recent_otp and not (not settings.is_production and settings.DEBUG):
        raise ValidationException("Tunggu 30 detik sebelum meminta kode OTP baru.")

    await db.execute(
        update(StoreCustomerOtp)
        .where(
            StoreCustomerOtp.tenant_id == tenant.id,
            StoreCustomerOtp.phone_number == clean_phone,
            StoreCustomerOtp.used_at.is_(None),
        )
        .values(used_at=now)
    )

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    otp_record = StoreCustomerOtp(
        tenant_id=tenant.id,
        phone_number=clean_phone,
        name=resolved_name,
        email=resolved_email,
        password_hash=password_hash,
        otp_hash=_hash_token(otp_code),
        auth_source=auth_source,
        expires_at=now + timedelta(minutes=10),
    )
    db.add(otp_record)
    await db.flush()

    wa_phone = "62" + clean_phone[1:] if clean_phone.startswith("0") else clean_phone
    waha_config = await db.scalar(
        select(WhatsAppConfig).where(
            WhatsAppConfig.tenant_id == tenant.id,
            WhatsAppConfig.is_enabled.is_(True),
            WhatsAppConfig.status == WASessionStatus.CONNECTED,
        )
    )
    waha_sent = False
    if waha_config:
        try:
            client = WhatsAppService(db)._get_tenant_client(waha_config)
            waha_sent = await client.send_text(
                wa_phone,
                (
                    f"[{tenant.business_name}] Kode verifikasi WhatsApp member Anda: *{otp_code}*.\n"
                    "Berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun."
                ),
            )
        except Exception as exc:
            logger.warning("WAHA OTP delivery failed for tenant %s: %s", tenant.id, exc)
            waha_sent = False

    if not waha_sent and settings.is_production:
        raise ValidationException(
            f"WhatsApp (WAHA) toko {tenant.business_name} belum terhubung. Hubungi admin toko untuk mengaktifkan verifikasi WA."
        )

    msg = (
        f"Kode OTP 6 digit telah dikirim ke WhatsApp {clean_phone} melalui WAHA {tenant.business_name}."
        if waha_sent
        else f"WAHA toko {tenant.business_name} belum terhubung di mode dev. Gunakan kode OTP di bawah untuk verifikasi."
    )
    return {
        "status": "ok",
        "message": msg,
        "phone": clean_phone,
        "waha_sent": waha_sent,
        "dev_otp_code": otp_code if (not waha_sent and not settings.is_production and settings.DEBUG) else None,
    }


@router.post("/store/{tenant_id}/customer/register/verify-otp")
async def customer_store_register_verify_otp(
    tenant_id: str,
    data: CustomerVerifyOtpRequest,
    db: AsyncSession = Depends(get_db),
):
    """Verifies the 6-digit WAHA OTP and activates the tenant-scoped StoreCustomer account."""
    tenant = await _resolve_tenant(db, tenant_id)
    clean_phone = _normalize_phone(data.phone)
    otp_clean = data.otp_code.strip()
    if not clean_phone or len(clean_phone) < 8:
        raise ValidationException("Nomor WhatsApp/telepon tidak valid.")
    if len(otp_clean) != 6 or not otp_clean.isdigit():
        raise ValidationException("Kode OTP harus 6 digit angka.")

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    active_record = await db.scalar(
        select(StoreCustomerOtp)
        .where(
            StoreCustomerOtp.tenant_id == tenant.id,
            StoreCustomerOtp.phone_number == clean_phone,
            StoreCustomerOtp.used_at.is_(None),
            StoreCustomerOtp.expires_at >= now,
        )
        .order_by(StoreCustomerOtp.created_at.desc())
        .with_for_update()
    )
    if not active_record:
        raise ValidationException("Kode OTP WhatsApp tidak valid atau sudah kedaluwarsa.")

    if active_record.failed_attempts >= 5:
        active_record.used_at = now
        await db.commit()
        raise ValidationException("Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.")

    if not hmac.compare_digest(active_record.otp_hash, _hash_token(otp_clean)):
        active_record.failed_attempts += 1
        if active_record.failed_attempts >= 5:
            active_record.used_at = now
        await db.commit()
        raise ValidationException("Kode OTP WhatsApp tidak valid atau sudah kedaluwarsa.")

    claimed = await db.execute(
        update(StoreCustomerOtp)
        .where(
            StoreCustomerOtp.id == active_record.id,
            StoreCustomerOtp.used_at.is_(None),
        )
        .values(used_at=now)
    )
    if claimed.rowcount != 1:
        raise ValidationException("Kode OTP sudah digunakan.")

    is_google_verified = active_record.auth_source == "google"
    customer = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.tenant_id == tenant.id,
            StoreCustomer.phone_number == clean_phone,
        ).with_for_update()
    )
    if not customer:
        customer = StoreCustomer(
            tenant_id=tenant.id,
            name=active_record.name,
            phone_number=clean_phone,
            email=active_record.email,
            is_email_verified=is_google_verified,
            password_hash=active_record.password_hash,
            membership_tier="Silver Member",
            points=100,
            total_orders=0,
            total_spent=Decimal("0.00"),
            is_active=True,
        )
        db.add(customer)
    else:
        customer.name = active_record.name
        if active_record.email:
            customer.email = active_record.email
            customer.is_email_verified = is_google_verified
        customer.password_hash = active_record.password_hash
        if customer.points == 0:
            customer.points = 100

    await db.flush()
    return await _issue_customer_session_payload(
        db,
        tenant,
        customer,
        f"Nomor WhatsApp terverifikasi! Member {tenant.business_name} aktif dengan bonus 100 poin.",
    )


@router.post("/store/{tenant_id}/customer/register")
async def customer_store_register(
    tenant_id: str,
    data: CustomerRegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    raise ValidationException(
        "Pendaftaran member memerlukan verifikasi OTP WhatsApp. Gunakan alur verifikasi OTP."
    )


@router.post("/store/{tenant_id}/customer/login")
async def customer_store_login(
    tenant_id: str,
    data: CustomerLoginRequest,
    db: AsyncSession = Depends(get_db),
):
    tenant = await _resolve_tenant(db, tenant_id)
    clean_phone = _normalize_phone(data.phone)
    if not clean_phone or len(clean_phone) < 5:
        raise ValidationException("Nomor WhatsApp/telepon tidak valid.")

    customer = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.tenant_id == tenant.id,
            StoreCustomer.phone_number == clean_phone,
        )
    )
    if not customer:
        # Global SSO lookup: if the customer already registered at another MITRA store,
        # verify their password and auto-provision membership for this store (with fresh 0 points).
        global_candidates = list(
            (
                await db.scalars(
                    select(StoreCustomer)
                    .where(
                        StoreCustomer.phone_number == clean_phone,
                        StoreCustomer.is_active.is_(True),
                        StoreCustomer.password_hash.is_not(None),
                    )
                    .order_by(StoreCustomer.updated_at.desc())
                )
            ).all()
        )
        matched_source = None
        for cand in global_candidates:
            if cand.password_hash and data.password and verify_password(data.password, cand.password_hash):
                matched_source = cand
                break
        if matched_source:
            customer = await _ensure_tenant_customer_from_source(db, tenant, matched_source)
            return await _issue_customer_session_payload(
                db,
                tenant,
                customer,
                f"Selamat datang di {tenant.business_name}, {customer.name}!",
            )
        if global_candidates:
            raise ValidationException(
                "Nomor WhatsApp atau kata sandi yang Anda masukkan salah."
            )
        raise ValidationException(
            "Akun pelanggan belum terdaftar. Silakan daftar member baru terlebih dahulu."
        )

    if not customer.password_hash:
        raise ValidationException(
            "Akun belum mengaktifkan kata sandi. Silakan daftar dan verifikasi nomor WhatsApp lewat menu Daftar Member."
        )
    if not data.password or not verify_password(data.password, customer.password_hash):
        raise ValidationException(
            "Nomor WhatsApp atau kata sandi yang Anda masukkan salah."
        )

    return await _issue_customer_session_payload(
        db,
        tenant,
        customer,
        f"Selamat datang kembali, {customer.name}!",
    )


@router.get("/store/{tenant_id}/customer/profile")
async def customer_store_profile(
    tenant_id: str,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _resolve_tenant(db, tenant_id)
    customer = await _resolve_authenticated_customer(db, tenant, authorization, required=True)

    used_codes = await _get_customer_used_voucher_codes(db, tenant.id, customer.phone_number)
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    v_rows = await db.scalars(
        select(TenantVoucher)
        .where(
            TenantVoucher.tenant_id == tenant.id,
            TenantVoucher.is_active.is_(True),
        )
        .order_by(TenantVoucher.created_at.desc())
    )
    vouchers = [
        {
            "id": v.id,
            "code": v.code,
            "title": v.title,
            "description": v.description or "",
            "discount_type": v.discount_type,
            "discount_value": float(v.discount_value),
            "min_order": float(v.min_order),
            "max_discount": float(v.max_discount) if v.max_discount else None,
        }
        for v in v_rows.all()
        if v.code.upper() not in used_codes and _is_voucher_currently_available(v, now_utc)
    ]

    return {
        "status": "success",
        "customer": _serialize_customer(customer),
        "vouchers": vouchers,
    }


@router.patch("/store/{tenant_id}/customer/profile")
async def update_customer_store_profile(
    tenant_id: str,
    data: CustomerProfileUpdateRequest,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Updates authenticated store customer's profile and saved delivery pin/address."""
    tenant = await _resolve_tenant(db, tenant_id)
    customer = await _resolve_authenticated_customer(db, tenant, authorization, required=True)
    locked = await db.scalar(
        select(StoreCustomer)
        .where(StoreCustomer.id == customer.id, StoreCustomer.tenant_id == tenant.id)
        .with_for_update()
    )
    if not locked:
        raise EntityNotFoundException("Pelanggan", customer.id)

    if data.name is not None and data.name.strip():
        locked.name = data.name.strip()
    if data.email is not None:
        locked.email = data.email.strip().lower() or None
    if data.saved_address is not None:
        locked.saved_address = data.saved_address.strip() or None
    if data.saved_area_id is not None:
        locked.saved_area_id = data.saved_area_id.strip() or None
    if data.saved_postal_code is not None:
        locked.saved_postal_code = data.saved_postal_code.strip() or None
    if data.saved_latitude is not None:
        locked.saved_latitude = float(data.saved_latitude)
    if data.saved_longitude is not None:
        locked.saved_longitude = float(data.saved_longitude)
    if data.saved_delivery_note is not None:
        locked.saved_delivery_note = data.saved_delivery_note.strip() or None

    await db.commit()
    await db.refresh(locked)
    return {
        "status": "success",
        "message": "Profil dan alamat pengantaran berhasil disimpan.",
        "customer": _serialize_customer(locked),
    }


@router.get("/store/{tenant_id}/customer/orders")
async def customer_store_orders(
    tenant_id: str,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _resolve_tenant(db, tenant_id)
    customer = await _resolve_authenticated_customer(db, tenant, authorization, required=True)
    clean_phone = _normalize_phone(customer.phone_number)
    phone_variants = _exact_phone_variants(clean_phone)
    rows = await db.scalars(
        select(CustomerOrder)
        .where(
            CustomerOrder.tenant_id == tenant.id,
            CustomerOrder.customer_phone.in_(phone_variants),
        )
        .order_by(CustomerOrder.created_at.desc())
        .limit(50)
    )
    orders = list(rows.all())

    # Auto-sync Midtrans status for any pending orders so simulated / external payments update immediately
    for o in orders:
        if o.status == "PENDING_PAYMENT":
            payment = await db.scalar(
                select(MidtransPayment).where(
                    MidtransPayment.tenant_id == tenant.id,
                    MidtransPayment.payment_type == "CAFE_ORDER",
                    MidtransPayment.business_reference_id == o.id,
                ).order_by(MidtransPayment.created_at.desc()).with_for_update()
            )
            if payment:
                try:
                    payment_service = MidtransPaymentService(db)
                    payment = await payment_service.get_transaction_status(payment)
                    if payment.status != "PENDING":
                        locked_order = await db.scalar(
                            select(CustomerOrder)
                            .where(CustomerOrder.id == o.id)
                            .with_for_update()
                            .execution_options(populate_existing=True)
                        )
                        if locked_order:
                            await _record_paid_order(db, locked_order, payment)
                            await db.commit()
                    elif await _expire_unpaid_order(o, db):
                        await db.commit()
                except Exception as exc:
                    logger.warning("Auto-sync Midtrans status failed for order %s: %s", o.order_number, exc)
            elif await _expire_unpaid_order(o, db):
                await db.commit()

    # Auto-sync Biteship delivery status for active delivery orders so customer profile
    # reflects live driver progress & completion even without inbound webhooks.
    active_delivery_orders = [
        o for o in orders
        if (o.fulfillment_method or "").upper() == "DELIVERY"
        and o.biteship_order_id
        and o.status not in ("COMPLETED", "CANCELLED")
        and (o.delivery_status or "").lower() != "delivered"
    ]
    if active_delivery_orders:
        from app.services.biteship_service import BiteshipService

        biteship_svc = BiteshipService(db)
        synced_any = False
        for o in active_delivery_orders[:10]:
            try:
                await biteship_svc.sync_order_tracking(tenant.id, o)
                synced_any = True
            except Exception as exc:
                logger.warning("Auto-sync Biteship status failed for order %s: %s", o.order_number, exc)
        if synced_any:
            await db.commit()

    wib_tz = timezone(timedelta(hours=7))

    def format_wib(dt: Optional[datetime]) -> str:
        if not dt:
            return "-"
        aware = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt
        return aware.astimezone(wib_tz).strftime("%d %b %Y, %H:%M WIB")

    def status_label(order: CustomerOrder) -> str:
        st = (order.status or "").upper()
        method = (order.fulfillment_method or "").upper()
        deliv = (order.delivery_status or "").lower()

        if method == "DELIVERY" and st not in ("PENDING_PAYMENT", "CANCELLED", "COMPLETED"):
            delivery_labels = {
                "confirmed": "Mencari Driver",
                "placed": "Mencari Driver",
                "allocated": "Driver Ditemukan",
                "picking_up": "Driver Menuju Toko",
                "picked": "Diambil Driver",
                "dropping_off": "Sedang Diantar",
                "delivered": "Sudah Diterima",
                "courier_not_found": "Mencari Driver Ulang",
                "rejected": "Pengiriman Ditolak",
                "cancelled": "Pengiriman Dibatalkan",
            }
            if deliv in delivery_labels:
                return delivery_labels[deliv]

        if st == "PREPARING":
            return "Sedang Disiapkan"
        if st == "READY":
            if method == "DELIVERY":
                return "Siap Diantar"
            if method in ("COUNTER_PICKUP", "PICKUP", "TAKEAWAY"):
                return "Siap Diambil"
            return "Pesanan Siap"

        labels = {
            "PENDING_PAYMENT": "Menunggu Pembayaran",
            "CONFIRMED": "Pesanan Diterima",
            "COMPLETED": "Selesai",
            "CANCELLED": "Dibatalkan",
        }
        return labels.get(st, st)

    active_orders = []
    past_orders = []

    for o in orders:
        item_list = [
            {
                "id": it.id,
                "product_name": it.product_name,
                "quantity": float(it.quantity),
                "unit": it.unit,
                "unit_price": float(it.unit_price),
                "subtotal": float(it.subtotal),
            }
            for it in o.items
        ]
        order_dict = {
            "id": o.id,
            "order_number": o.order_number,
            "created_at": format_wib(o.created_at),
            "status": o.status,
            "status_label": status_label(o),
            "payment_status": o.payment_status,
            "fulfillment_method": o.fulfillment_method,
            "table_number": (
                (o.notes or "").split("|")[0].strip()
                if o.notes and "|" in o.notes and (o.fulfillment_method or "").upper() != "DELIVERY"
                else ""
            ),
            "notes": o.notes or "",
            "total_amount": float(o.total_amount),
            "shipping_fee": float(o.shipping_fee or 0),
            "courier_company": o.courier_company,
            "courier_service_name": o.courier_service_name,
            "delivery_status": o.delivery_status,
            "delivery_address": o.delivery_address,
            "biteship_order_id": o.biteship_order_id,
            "biteship_waybill_id": o.biteship_waybill_id,
            "driver_name": o.driver_name,
            "driver_phone": o.driver_phone,
            "tracking_url": o.tracking_url,
            "split_code": o.split_code,
            "split_mode": o.split_mode,
            "items": item_list,
        }
        if o.status in ["COMPLETED", "CANCELLED"]:
            past_orders.append(order_dict)
        else:
            active_orders.append(order_dict)

    return {
        "status": "success",
        "phone": clean_phone,
        "active_orders": active_orders,
        "past_orders": past_orders,
        "total": len(orders),
    }


@router.get("/store/{tenant_id}/vouchers")
async def get_store_vouchers(
    tenant_id: str,
    phone: Optional[str] = Query(None),
    customer_id: Optional[str] = Query(None),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _resolve_tenant(db, tenant_id)
    auth_header = authorization if isinstance(authorization, str) else None
    auth_cust = await _resolve_authenticated_customer(db, tenant, auth_header, required=False)
    clean_phone = auth_cust.phone_number if auth_cust else None

    used_codes = await _get_customer_used_voucher_codes(db, tenant.id, clean_phone) if clean_phone else set()

    v_rows = await db.scalars(
        select(TenantVoucher).where(
            TenantVoucher.tenant_id == tenant.id,
            TenantVoucher.is_active.is_(True),
        ).order_by(TenantVoucher.created_at.desc())
    )
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    voucher_list = [
        {
            "id": v.id,
            "code": v.code,
            "title": v.title,
            "description": v.description or "",
            "discount_type": v.discount_type,
            "discount_value": float(v.discount_value),
            "min_order": float(v.min_order),
            "max_discount": float(v.max_discount) if v.max_discount else None,
        }
        for v in v_rows.all()
        if v.code.upper() not in used_codes and _is_voucher_currently_available(v, now_utc)
    ]
    return {"vouchers": voucher_list}


@router.post("/store/{tenant_id}/vouchers/validate")
async def validate_store_voucher(
    tenant_id: str,
    data: CustomerVoucherValidateRequest,
    db: AsyncSession = Depends(get_db),
):
    tenant = await _resolve_tenant(db, tenant_id)
    code_upper = data.code.strip().upper()
    voucher = await db.scalar(
        select(TenantVoucher).where(
            TenantVoucher.tenant_id == tenant.id,
            TenantVoucher.code == code_upper,
            TenantVoucher.is_active.is_(True),
        )
    )
    if not voucher:
        raise ValidationException("Kode voucher tidak ditemukan atau sudah tidak aktif di toko ini.")
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if voucher.expires_at and voucher.expires_at < now_utc:
        raise ValidationException(f"Voucher {code_upper} sudah kedaluwarsa.")
    if voucher.usage_limit is not None and voucher.usage_count >= voucher.usage_limit:
        raise ValidationException(f"Kuota voucher {code_upper} sudah habis.")

    if data.customer_phone:
        clean_phone = _normalize_phone(data.customer_phone)
        if await _is_voucher_already_used(db, tenant.id, clean_phone, code_upper):
            raise ValidationException(f"Voucher {code_upper} sudah pernah Anda gunakan sebelumnya. Setiap voucher promo hanya dapat digunakan 1 kali per pelanggan.")
    
    subtotal_val = float(data.subtotal)
    min_order = float(voucher.min_order)
    if subtotal_val < min_order:
        min_fmt = f"{min_order:,.0f}".replace(",", ".")
        raise ValidationException(f"Minimal belanja untuk voucher ini adalah Rp {min_fmt}.")
    
    if voucher.discount_type == "PERCENT":
        discount = (subtotal_val * float(voucher.discount_value)) / 100.0
        if voucher.max_discount:
            discount = min(discount, float(voucher.max_discount))
    else:
        discount = float(voucher.discount_value)
    
    discount = min(round(discount), round(subtotal_val))
    final_subtotal = max(1000.0, subtotal_val - discount) if subtotal_val > 0 else 0.0
    disc_fmt = f"{discount:,.0f}".replace(",", ".")
    return {
        "valid": True,
        "code": voucher.code,
        "title": voucher.title,
        "discount_amount": discount,
        "final_subtotal": final_subtotal,
        "message": f"Voucher {voucher.code} berhasil digunakan! Hemat Rp {disc_fmt}.",
    }


@router.get("/store/{tenant_id}/delivery/areas")
async def public_delivery_areas(
    tenant_id: str,
    q: str = Query(..., min_length=2, max_length=120),
    db: AsyncSession = Depends(get_db),
):
    """Public area autocomplete powered by tenant's Biteship configuration."""
    from app.services.biteship_service import BiteshipService

    tenant = await _resolve_tenant(db, tenant_id)
    areas = await BiteshipService(db).search_areas(tenant.id, q)
    return {"areas": areas}


class PublicDeliveryRateRequest(BaseModel):
    branch_id: Optional[str] = None
    destination_area_id: Optional[str] = None
    destination_postal_code: Optional[str] = None
    destination_latitude: Optional[float] = None
    destination_longitude: Optional[float] = None
    items: List[Dict[str, Any]] = Field(default_factory=list)


@router.post("/store/{tenant_id}/delivery/rates")
async def public_delivery_rates(
    tenant_id: str,
    data: PublicDeliveryRateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Computes live Biteship courier rates for customer delivery checkout."""
    from app.services.biteship_service import BiteshipService

    tenant = await _resolve_tenant(db, tenant_id)
    rates = await BiteshipService(db).get_rates(
        tenant.id,
        branch_id=data.branch_id,
        destination_area_id=data.destination_area_id,
        destination_postal_code=data.destination_postal_code,
        destination_latitude=data.destination_latitude,
        destination_longitude=data.destination_longitude,
        items=data.items,
    )
    return {"rates": rates}


@router.post("/store/{tenant_id}/orders", status_code=status.HTTP_201_CREATED)
async def create_public_order(
    tenant_id: str,
    data: StoreOrderCreate,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _resolve_tenant(db, tenant_id)
    actual_tenant_id = tenant.id

    from app.services.subscription_service import get_tenant_entitlements

    ent = await get_tenant_entitlements(db, tenant)
    if not ent["has_active_subscription"] or not ent["entitlements"].get("online_store_qr", False):
        raise AuthorizationException(
            "Toko ini belum mengaktifkan fitur Toko Online & Pemesanan QR pada paket langganannya."
        )
    if (data.fulfillment_method or "").strip().upper() == "DELIVERY" and not ent["entitlements"].get("delivery_biteship", False):
        raise AuthorizationException(
            "Fitur Pesan Antar (Delivery) belum aktif pada paket langganan toko ini."
        )

    from app.models.branch import Branch
    from app.services.branch_service import ensure_main_branch, get_branch_stock_map

    target_branch = None
    if data.branch_id and data.branch_id.strip():
        target_branch = await db.scalar(
            select(Branch).where(
                Branch.id == data.branch_id.strip(),
                Branch.tenant_id == actual_tenant_id,
                Branch.is_active.is_(True),
            )
        )
    if not target_branch:
        target_branch = await ensure_main_branch(db, tenant)
    branch_stock_map = await get_branch_stock_map(db, actual_tenant_id, target_branch.id)
    gateway_id = await db.scalar(select(TenantPaymentGateway.id).where(
        TenantPaymentGateway.tenant_id == actual_tenant_id,
        TenantPaymentGateway.provider == "midtrans",
        TenantPaymentGateway.is_active.is_(True),
        TenantPaymentGateway.connection_status == "CONNECTED",
    ))
    if not gateway_id:
        settings = get_settings()
        if not all((settings.MIDTRANS_PLATFORM_MERCHANT_ID, settings.MIDTRANS_PLATFORM_CLIENT_KEY, settings.MIDTRANS_PLATFORM_SERVER_KEY)):
            raise ValidationException("Merchant Midtrans toko belum terhubung. Toko belum dapat menerima checkout online.")
    products = {}
    requested_quantities: dict[str, Decimal] = {}
    for item in data.items:
        requested_quantities[item.product_id] = requested_quantities.get(item.product_id, Decimal("0")) + item.quantity
    for item in data.items:
        product = await db.scalar(select(Product).where(
            Product.id == item.product_id,
            Product.tenant_id == actual_tenant_id,
            Product.is_active.is_(True),
            Product.product_type.in_(["finished_good", "finished_goods", "retail", "service"]),
        ))
        if not product:
            raise ValidationException("Salah satu produk tidak tersedia di toko ini.")
        if (data.fulfillment_method or "").strip().upper() == "DELIVERY" and not product.is_delivery_available:
            raise ValidationException(
                f"Produk '{product.name}' tidak tersedia untuk pengiriman driver (khusus makan di tempat / ambil sendiri)."
            )
        if product.selling_price != product.selling_price.to_integral_value():
            raise ValidationException(f"Harga {product.name} harus berupa bilangan bulat Rupiah untuk Midtrans.")
        products[item.product_id] = product
    ingredient_needs: dict[str, dict] = {}
    for product_id, quantity in requested_quantities.items():
        product = products[product_id]
        if product.product_type == "service":
            continue
        recipe = product.recipes[0] if product.recipes else None
        if recipe and recipe.items:
            for recipe_item in recipe.items:
                ingredient = await db.scalar(select(Product).where(
                    Product.id == recipe_item.ingredient_id,
                    Product.tenant_id == actual_tenant_id,
                ))
                if not ingredient:
                    raise ValidationException(f"Bahan baku untuk {product.name} tidak ditemukan.")
                needed_in_ing_unit = convert_quantity(
                    recipe_item.quantity_required * quantity,
                    recipe_item.unit,
                    ingredient.unit,
                )
                entry = ingredient_needs.get(ingredient.id)
                if entry is None:
                    ingredient_needs[ingredient.id] = {
                        "ingredient": ingredient,
                        "needed": needed_in_ing_unit,
                    }
                else:
                    entry["needed"] += needed_in_ing_unit
        elif branch_stock_map.get(product.id, Decimal("0.000")) < quantity:
            raise ValidationException(f"Stok {product.name} di cabang {target_branch.name} tidak mencukupi.")

    for entry in ingredient_needs.values():
        ing = entry["ingredient"]
        if branch_stock_map.get(ing.id, Decimal("0.000")) < entry["needed"]:
            raise ValidationException(
                f"Bahan {ing.name} di cabang {target_branch.name} tidak cukup untuk seluruh item dalam pesanan ini."
            )

    order_id = str(uuid.uuid4())
    token = secrets.token_urlsafe(36)
    wib_now = datetime.now(timezone(timedelta(hours=7)))
    number = f"ORD-{wib_now:%Y%m%d}-{uuid.uuid4().hex[:6].upper()}"
    total = Decimal("0.00")
    requested_fulfillment = (data.fulfillment_method or "COUNTER_PICKUP").strip().upper()
    if requested_fulfillment not in ("COUNTER_PICKUP", "DELIVERY"):
        requested_fulfillment = "COUNTER_PICKUP"

    order_notes = f"{data.table_number} | {data.notes}" if (data.table_number and data.notes) else (data.table_number or data.notes)
    if requested_fulfillment == "DELIVERY":
        clean_deliv_phone = _normalize_phone(data.customer_phone)
        if not clean_deliv_phone or len(clean_deliv_phone) < 8:
            raise ValidationException("Nomor WhatsApp aktif wajib diisi untuk pesanan antar (driver).")
        if not data.delivery_address or len(data.delivery_address.strip()) < 8:
            raise ValidationException("Alamat pengantaran lengkap wajib diisi (minimal 8 karakter).")
        has_dest_coord = data.delivery_latitude is not None and data.delivery_longitude is not None
        if not (data.delivery_area_id or data.delivery_postal_code or has_dest_coord):
            raise ValidationException("Tandai titik lokasi di peta atau pilih area tujuan pengantaran.")
        if not data.courier_company or not data.courier_type:
            raise ValidationException("Pilih layanan kurir pengantaran terlebih dahulu.")
        order_notes = f"DELIVERY | {data.delivery_note}" if data.delivery_note else (data.notes or "DELIVERY")

    order = CustomerOrder(
        id=order_id, tenant_id=actual_tenant_id, branch_id=target_branch.id, order_number=number,
        access_token_hash=_hash_token(token), customer_name=data.customer_name.strip(),
        customer_phone=(data.customer_phone or "-").strip(), notes=order_notes,
        fulfillment_method=requested_fulfillment if requested_fulfillment == "DELIVERY" else (tenant.store_fulfillment_method or "COUNTER_PICKUP"),
        delivery_address=data.delivery_address.strip() if (requested_fulfillment == "DELIVERY" and data.delivery_address) else None,
        delivery_area_id=data.delivery_area_id.strip() if (requested_fulfillment == "DELIVERY" and data.delivery_area_id) else None,
        delivery_postal_code=data.delivery_postal_code.strip() if (requested_fulfillment == "DELIVERY" and data.delivery_postal_code) else None,
        delivery_latitude=data.delivery_latitude if requested_fulfillment == "DELIVERY" else None,
        delivery_longitude=data.delivery_longitude if requested_fulfillment == "DELIVERY" else None,
        delivery_note=data.delivery_note.strip() if (requested_fulfillment == "DELIVERY" and data.delivery_note) else None,
        courier_company=data.courier_company.strip().lower() if (requested_fulfillment == "DELIVERY" and data.courier_company) else None,
        courier_type=data.courier_type.strip().lower() if (requested_fulfillment == "DELIVERY" and data.courier_type) else None,
        courier_service_name=data.courier_service_name.strip() if (requested_fulfillment == "DELIVERY" and data.courier_service_name) else None,
        delivery_status="READY_FOR_DISPATCH" if requested_fulfillment == "DELIVERY" else None,
        status="PENDING_PAYMENT", payment_status="PENDING", total_amount=Decimal("0.00"),
    )
    db.add(order)
    for requested in data.items:
        product = products[requested.product_id]
        subtotal = (product.selling_price * requested.quantity).quantize(Decimal("0.01"))
        total += subtotal
        clean_item_note = (requested.notes or "").strip()
        display_item_name = (
            f"{product.name} ({clean_item_note})"[:255]
            if clean_item_note
            else product.name
        )
        db.add(CustomerOrderItem(
            order_id=order_id, product_id=product.id, product_name=display_item_name,
            quantity=requested.quantity, unit=product.unit, unit_price=product.selling_price, subtotal=subtotal,
        ))
    order_clean_phone = _normalize_phone(data.customer_phone)
    # Ignore client-supplied discount_amount; compute discount strictly from locked TenantVoucher
    if data.voucher_code and data.voucher_code.strip():
        v_code = data.voucher_code.strip().upper()
        if not order_clean_phone or len(order_clean_phone) < 8:
            raise ValidationException("Nomor WhatsApp pelanggan yang valid wajib diisi untuk menggunakan voucher.")
        if await _is_voucher_already_used(db, actual_tenant_id, order_clean_phone, v_code):
            raise ValidationException(
                f"Voucher {v_code} sudah pernah Anda gunakan sebelumnya. Setiap voucher promo hanya dapat digunakan 1 kali per pelanggan."
            )
        v_rec = await db.scalar(
            select(TenantVoucher)
            .where(
                TenantVoucher.tenant_id == actual_tenant_id,
                TenantVoucher.code == v_code,
            )
            .with_for_update()
        )
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        if not v_rec or not v_rec.is_active:
            raise ValidationException(f"Voucher {v_code} tidak valid atau sudah tidak aktif.")
        if v_rec.expires_at and v_rec.expires_at < now:
            raise ValidationException(f"Voucher {v_code} sudah kedaluwarsa.")
        if v_rec.usage_limit is not None and v_rec.usage_count >= v_rec.usage_limit:
            raise ValidationException(f"Kuota voucher {v_code} sudah habis.")
        if total < v_rec.min_order:
            raise ValidationException(
                f"Minimal belanja untuk voucher {v_code} adalah Rp{v_rec.min_order:,.0f}."
            )

        if v_rec.discount_type.upper() == "PERCENT":
            discount = (total * v_rec.discount_value / Decimal("100")).quantize(Decimal("1"))
            if v_rec.max_discount is not None and discount > v_rec.max_discount:
                discount = v_rec.max_discount.quantize(Decimal("1"))
        else:
            discount = v_rec.discount_value.quantize(Decimal("1"))

        if discount > total:
            discount = total
        total = max(Decimal("1000.00"), total - discount)
        v_rec.usage_count += 1
        order.notes = (
            f"{order.notes} [Voucher: {v_code} (-Rp{discount:,.0f})]"
            if order.notes
            else f"[Voucher: {v_code} (-Rp{discount:,.0f})]"
        )
        db.add(
            CustomerVoucherUsage(
                tenant_id=actual_tenant_id,
                customer_phone=order_clean_phone,
                voucher_id=v_rec.id,
                voucher_code=v_code,
                order_id=order_id,
                discount_amount=discount,
            )
        )

    # Server-verified loyalty points redemption (1 poin = Rp 100, min payable Rp 1.000)
    points_redeemed = 0
    points_discount = Decimal("0.00")
    remaining_points: Optional[int] = None
    if data.redeem_points and data.redeem_points > 0:
        auth_header = authorization if isinstance(authorization, str) else None
        auth_cust = await _resolve_authenticated_customer(db, tenant, auth_header, required=True)
        locked_cust = await db.scalar(
            select(StoreCustomer)
            .where(
                StoreCustomer.id == auth_cust.id,
                StoreCustomer.tenant_id == actual_tenant_id,
            )
            .with_for_update()
        )
        if not locked_cust or locked_cust.points <= 0:
            raise ValidationException("Saldo poin member tidak mencukupi untuk ditukarkan.")
        max_disc_allowed = max(Decimal("0.00"), total - Decimal("1000.00"))
        max_pts_for_order = int(max_disc_allowed // POINT_VALUE_IDR)
        points_redeemed = min(int(data.redeem_points), int(locked_cust.points), max_pts_for_order)
        if points_redeemed > 0:
            points_discount = (Decimal(points_redeemed) * POINT_VALUE_IDR).quantize(Decimal("0.01"))
            locked_cust.points -= points_redeemed
            remaining_points = int(locked_cust.points)
            total = max(Decimal("1000.00"), total - points_discount)
            order.points_redeemed = points_redeemed
            order.points_discount = points_discount
            order.customer_phone = locked_cust.phone_number
            order.notes = (
                f"{order.notes} [Poin: -{points_redeemed} poin (-Rp{points_discount:,.0f})]"
                if order.notes
                else f"[Poin: -{points_redeemed} poin (-Rp{points_discount:,.0f})]"
            )
        else:
            remaining_points = int(locked_cust.points)

    # Server-verified Biteship shipping fee for DELIVERY orders
    shipping_fee = Decimal("0.00")
    if requested_fulfillment == "DELIVERY":
        from app.services.biteship_service import BiteshipService

        rate_items = [
            {
                "name": products[req_it.product_id].name,
                "value": int(round(float(products[req_it.product_id].selling_price))),
                "weight": 350,
                "quantity": int(req_it.quantity),
            }
            for req_it in data.items
        ]
        live_rates = await BiteshipService(db).get_rates(
            actual_tenant_id,
            branch_id=order.branch_id,
            destination_area_id=order.delivery_area_id,
            destination_postal_code=order.delivery_postal_code,
            destination_latitude=order.delivery_latitude,
            destination_longitude=order.delivery_longitude,
            items=rate_items,
        )
        matched_rate = next(
            (
                r
                for r in live_rates
                if r["courier_code"] == order.courier_company
                and r["courier_service_code"] == order.courier_type
            ),
            None,
        )
        if not matched_rate:
            raise ValidationException(
                "Layanan kurir yang dipilih tidak tersedia untuk alamat tujuan. Silakan cek ulang ongkir."
            )
        shipping_fee = Decimal(str(int(matched_rate["price"]))).quantize(Decimal("0.01"))
        order.shipping_fee = shipping_fee
        if not order.courier_service_name:
            order.courier_service_name = f"{matched_rate['courier_name']} {matched_rate['courier_service_name']}".strip()
        total = total + shipping_fee

    order.total_amount = total
    if total <= 0 or total != total.to_integral_value():
        raise ValidationException("Total pesanan harus berupa nominal Rupiah bulat yang lebih besar dari nol.")

    try:
        await db.flush()
    except IntegrityError:
        raise ValidationException("Voucher ini sudah pernah digunakan oleh nomor WhatsApp tersebut.")
    return {
        "id": order.id,
        "order_number": order.order_number,
        "access_token": token,
        "total_amount": order.total_amount,
        "shipping_fee": float(shipping_fee),
        "fulfillment_method": order.fulfillment_method,
        "points_redeemed": points_redeemed,
        "points_discount": float(points_discount),
        "remaining_points": remaining_points,
        "status": order.status,
    }


@router.post("/store/orders/{order_id}/payment")
async def create_order_payment(
    order_id: str,
    data: Optional[StorePaymentRequest] = None,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.id == order_id).with_for_update())
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    await _authorize_order_access(db, order, data.access_token if data else None, authorization)
    if order.status != "PENDING_PAYMENT":
        raise ValidationException("Pesanan ini tidak lagi menunggu pembayaran.")
    if await _expire_unpaid_order(order, db):
        await db.flush()
        return JSONResponse(
            status_code=410,
            content={"detail": "Batas waktu pembayaran 30 menit sudah habis. Silakan buat pesanan baru.", "expired": True},
        )
    existing = await db.scalar(select(MidtransPayment).where(
        MidtransPayment.tenant_id == order.tenant_id,
        MidtransPayment.payment_type == "CAFE_ORDER",
        MidtransPayment.business_reference_id == order.id,
        MidtransPayment.status == "PENDING",
    ).order_by(MidtransPayment.created_at.desc()))
    if existing and existing.snap_token:
        return {"payment_id": existing.id, "snap_token": existing.snap_token, "client_key": existing.client_key_used, "environment": existing.environment, "amount": existing.amount}
    payment = await MidtransPaymentService(db).create_snap_transaction(
        tenant_id=order.tenant_id, payment_type="CAFE_ORDER", amount=order.total_amount,
        description=f"Pesanan {order.order_number}", business_reference_id=order.id,
        item_details=_build_midtrans_item_details(order),
        customer_details={"first_name": order.customer_name, "phone": order.customer_phone},
        expiry_minutes=30, expiry_start_time=order.created_at,
    )
    return {"payment_id": payment.id, "snap_token": payment.snap_token, "client_key": payment.client_key_used, "environment": payment.environment, "amount": payment.amount}


@router.post("/store/orders/{order_id}/charge")
async def create_core_api_charge(
    order_id: str,
    data: Optional[CoreApiChargeRequest] = None,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Seamless Native Midtrans Core API Charge (QRIS, VA BCA/BNI/BRI/Mandiri, GoPay)."""
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.id == order_id).with_for_update())
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    await _authorize_order_access(db, order, data.access_token if data else None, authorization)
    if order.status != "PENDING_PAYMENT":
        raise ValidationException("Pesanan ini tidak lagi menunggu pembayaran.")
    if await _expire_unpaid_order(order, db):
        await db.flush()
        return JSONResponse(
            status_code=410,
            content={"detail": "Batas waktu pembayaran 30 menit sudah habis. Silakan buat pesanan baru.", "expired": True},
        )

    method = data.payment_method if data and data.payment_method else "qris"

    charge_result = await MidtransPaymentService(db).create_core_api_charge(
        tenant_id=order.tenant_id,
        payment_type="CAFE_ORDER",
        payment_method=method,
        amount=order.total_amount,
        description=f"Pesanan {order.order_number}",
        business_reference_id=order.id,
        item_details=_build_midtrans_item_details(order),
        customer_details={
            "first_name": order.customer_name,
            "phone": order.customer_phone,
        },
    )
    return charge_result


# =============================================================================
# SPLIT BILL (CROSS-PLATFORM WEB & iOS REAL-TIME GROUP PAYMENT)
# =============================================================================


class SplitShareInput(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    amount: float = Field(..., gt=0)
    items: Optional[List[dict]] = None


class CreateSplitBillRequest(BaseModel):
    access_token: Optional[str] = Field(None, max_length=128)
    mode: Literal["EQUAL", "BY_ITEM"] = "EQUAL"
    participants: Optional[int] = Field(default=2, ge=2, le=10)
    participant_names: Optional[List[str]] = None
    shares: Optional[List[SplitShareInput]] = None


class SplitShareChargeRequest(BaseModel):
    payment_method: str = Field(default="qris", max_length=30)
    payer_name: Optional[str] = Field(None, max_length=120)


def _generate_split_code(business_name: str) -> str:
    prefix = re.sub(r"[^A-Z0-9]", "", (business_name or "SB").upper())[:4] or "SB"
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    suffix = "".join(secrets.choice(alphabet) for _ in range(5))
    return f"{prefix}-{suffix}"


def _tenant_slug(tenant: Tenant) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (tenant.business_name or tenant.id).lower()).strip("-") or tenant.id


async def _reconcile_split_share_payment(
    db: AsyncSession,
    share: OrderSplitShare,
    payment: MidtransPayment,
) -> bool:
    """Marks a split share paid once Midtrans confirms it; confirms parent order when all shares are paid."""
    if payment.status not in {"SUCCESS", "PAID"}:
        return False

    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    if share.status != "PAID":
        share.status = "PAID"
        share.paid_at = now_naive

    order = await db.scalar(
        select(CustomerOrder)
        .where(CustomerOrder.id == share.order_id)
        .with_for_update()
    )
    if not order:
        return True

    shares = (
        await db.scalars(
            select(OrderSplitShare)
            .where(OrderSplitShare.order_id == order.id)
            .order_by(OrderSplitShare.share_number.asc())
        )
    ).all()
    if shares and all(s.status == "PAID" for s in shares):
        if order.status == "PENDING_PAYMENT":
            await _record_paid_order(db, order, payment)
    return True


async def _serialize_split_bill_room(
    db: AsyncSession,
    order: CustomerOrder,
    tenant: Optional[Tenant] = None,
) -> dict:
    if tenant is None:
        tenant = await db.get(Tenant, order.tenant_id)

    shares = (
        await db.scalars(
            select(OrderSplitShare)
            .where(OrderSplitShare.order_id == order.id)
            .order_by(OrderSplitShare.share_number.asc())
        )
    ).all()

    branch_name = None
    if order.branch_id:
        from app.models.branch import Branch
        br = await db.get(Branch, order.branch_id)
        if br:
            branch_name = br.name

    slug = _tenant_slug(tenant) if tenant else order.tenant_id
    settings = get_settings()
    frontend_base = (getattr(settings, "FRONTEND_URL", "") or "https://frontend-zeta-one-lkftmiwcdb.vercel.app").rstrip("/")
    code = order.split_code or ""

    paid_shares = [s for s in shares if s.status == "PAID"]
    paid_amount = sum((Decimal(str(s.amount or 0)) for s in paid_shares), Decimal("0.00"))
    total_amount = Decimal(str(order.total_amount or 0))
    remaining_amount = max(Decimal("0.00"), total_amount - paid_amount)

    serialized_shares = []
    for s in shares:
        parsed_items = []
        if s.items_json:
            try:
                parsed_items = json.loads(s.items_json)
            except Exception:
                parsed_items = []
        serialized_shares.append(
            {
                "id": s.id,
                "share_number": s.share_number,
                "label": s.label,
                "amount": float(s.amount),
                "items": parsed_items,
                "status": s.status,
                "payment_method": s.payment_method,
                "paid_by_name": s.paid_by_name,
                "paid_at": s.paid_at.isoformat() if s.paid_at else None,
            }
        )

    table_label = ""
    if order.notes and "|" in order.notes and (order.fulfillment_method or "").upper() != "DELIVERY":
        table_label = order.notes.split("|")[0].strip()

    return {
        "split_code": code,
        "split_mode": order.split_mode or "EQUAL",
        "share_url": f"{frontend_base}/store/{slug}/split/{code}",
        "deep_link_url": f"mitrastore://split/{slug}/{code}",
        "order_id": order.id,
        "order_number": order.order_number,
        "order_status": order.status,
        "payment_status": order.payment_status,
        "customer_name": order.customer_name,
        "fulfillment_method": order.fulfillment_method,
        "table_label": table_label,
        "branch_id": order.branch_id,
        "branch_name": branch_name,
        "business_slug": slug,
        "business_name": tenant.business_name if tenant else "MITRA Store",
        "logo_url": tenant.logo_url if tenant else None,
        "accent_color": (tenant.store_accent_color if tenant and tenant.store_accent_color else "#dc2626"),
        "total_amount": float(total_amount),
        "paid_amount": float(paid_amount),
        "remaining_amount": float(remaining_amount),
        "paid_count": len(paid_shares),
        "total_shares": len(shares),
        "all_paid": len(shares) > 0 and len(paid_shares) == len(shares),
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "items": [
            {
                "id": it.id,
                "product_name": it.product_name,
                "quantity": float(it.quantity),
                "unit": it.unit,
                "unit_price": float(it.unit_price),
                "subtotal": float(it.subtotal),
            }
            for it in order.items
        ],
        "shares": serialized_shares,
    }


@router.post("/store/orders/{order_id}/split")
async def create_order_split_bill(
    order_id: str,
    data: CreateSplitBillRequest,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Creates a live cross-platform Split Bill room for an unpaid order (EQUAL or BY_ITEM)."""
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.id == order_id).with_for_update())
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    await _authorize_order_access(db, order, data.access_token, authorization)

    tenant = await db.get(Tenant, order.tenant_id)
    if order.split_code:
        # Idempotent: return existing split room
        return await _serialize_split_bill_room(db, order, tenant)

    if order.status != "PENDING_PAYMENT":
        raise ValidationException("Pesanan ini sudah diproses atau tidak lagi menunggu pembayaran.")

    total_int = int(round(float(order.total_amount or 0)))
    if total_int < 2000:
        raise ValidationException("Minimal total tagihan untuk Split Bill adalah Rp2.000.")

    new_shares: List[OrderSplitShare] = []
    if data.mode == "BY_ITEM" and data.shares and len(data.shares) >= 2:
        sum_shares = sum(Decimal(str(round(s.amount, 2))) for s in data.shares)
        if abs(sum_shares - Decimal(str(order.total_amount))) > Decimal("10.00"):
            raise ValidationException(
                f"Total semua bagian Split Bill (Rp{int(sum_shares):,}) harus sama dengan total pesanan (Rp{total_int:,})."
            )
        for idx, sh in enumerate(data.shares, start=1):
            amt = Decimal(str(round(sh.amount, 2)))
            if amt < Decimal("1000.00"):
                raise ValidationException("Nominal setiap bagian minimal Rp1.000.")
            new_shares.append(
                OrderSplitShare(
                    id=str(uuid.uuid4()),
                    tenant_id=order.tenant_id,
                    order_id=order.id,
                    share_number=idx,
                    label=sh.label.strip()[:120] or f"Bagian {idx}",
                    amount=amt,
                    items_json=json.dumps(sh.items or [], ensure_ascii=False) if sh.items else None,
                    status="PENDING",
                )
            )
    else:
        count = max(2, min(10, int(data.participants or 2)))
        base_share = total_int // count
        remainder = total_int - (base_share * count)
        if base_share < 1000:
            raise ValidationException("Nominal patungan per orang minimal Rp1.000. Kurangi jumlah orang.")
        names = data.participant_names or []
        for idx in range(1, count + 1):
            amt = Decimal(str(base_share + (remainder if idx == 1 else 0)))
            custom_name = (names[idx - 1].strip() if idx - 1 < len(names) and names[idx - 1] else "")
            if not custom_name and idx == 1 and order.customer_name:
                custom_name = order.customer_name.strip()
            label = f"Bagian {idx} ({custom_name})" if custom_name else f"Bagian {idx}"
            new_shares.append(
                OrderSplitShare(
                    id=str(uuid.uuid4()),
                    tenant_id=order.tenant_id,
                    order_id=order.id,
                    share_number=idx,
                    label=label[:120],
                    amount=amt,
                    status="PENDING",
                )
            )

    # Generate unique code
    split_code = _generate_split_code(tenant.business_name if tenant else "MITRA")
    for _ in range(5):
        exists = await db.scalar(select(CustomerOrder.id).where(CustomerOrder.split_code == split_code))
        if not exists:
            break
        split_code = _generate_split_code(tenant.business_name if tenant else "MITRA")

    order.split_code = split_code
    order.split_mode = data.mode
    for sh in new_shares:
        db.add(sh)
    await db.commit()
    return await _serialize_split_bill_room(db, order, tenant)


@router.get("/store/split/{split_code}")
async def get_split_bill_room(
    split_code: str,
    db: AsyncSession = Depends(get_db),
):
    """Returns live real-time status of a Split Bill room (accessible from both Web & iOS)."""
    clean_code = split_code.strip().upper()
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.split_code == clean_code))
    if not order:
        raise EntityNotFoundException("Split Bill", clean_code)

    # Auto-sync any pending Midtrans payments on shares so status updates live across Web & iOS
    shares = (
        await db.scalars(
            select(OrderSplitShare)
            .where(OrderSplitShare.order_id == order.id)
            .order_by(OrderSplitShare.share_number.asc())
        )
    ).all()
    synced_any = False
    if order.status == "PENDING_PAYMENT":
        for sh in shares:
            if sh.status == "PENDING":
                payment = await db.scalar(
                    select(MidtransPayment).where(
                        MidtransPayment.tenant_id == order.tenant_id,
                        MidtransPayment.payment_type == "SPLIT_SHARE",
                        MidtransPayment.business_reference_id == sh.id,
                    ).order_by(MidtransPayment.created_at.desc())
                )
                if payment and payment.status == "PENDING":
                    try:
                        payment = await MidtransPaymentService(db).get_transaction_status(payment)
                        if payment.status in {"SUCCESS", "PAID"}:
                            await _reconcile_split_share_payment(db, sh, payment)
                            synced_any = True
                    except Exception as exc:
                        logger.warning("Split bill auto-sync failed for share %s: %s", sh.id, exc)
        if synced_any:
            await db.commit()

    tenant = await db.get(Tenant, order.tenant_id)
    return await _serialize_split_bill_room(db, order, tenant)


@router.post("/store/split/{split_code}/shares/{share_id}/charge")
async def charge_split_bill_share(
    split_code: str,
    share_id: str,
    data: Optional[SplitShareChargeRequest] = None,
    db: AsyncSession = Depends(get_db),
):
    """Generates a native Midtrans Core API charge (QRIS/VA) for an individual Split Bill share."""
    clean_code = split_code.strip().upper()
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.split_code == clean_code))
    if not order:
        raise EntityNotFoundException("Split Bill", clean_code)
    if order.status != "PENDING_PAYMENT":
        raise ValidationException("Pesanan Split Bill ini sudah lunas atau dibatalkan.")

    share = await db.scalar(
        select(OrderSplitShare)
        .where(OrderSplitShare.id == share_id, OrderSplitShare.order_id == order.id)
        .with_for_update()
    )
    if not share:
        raise EntityNotFoundException("Bagian Split Bill", share_id)
    if share.status == "PAID":
        raise ValidationException("Bagian ini sudah dibayar lunas.")

    method = (data.payment_method if data and data.payment_method else "qris").strip().lower()
    payer_name = (data.payer_name.strip() if data and data.payer_name else "")
    share.payment_method = method
    if payer_name:
        share.paid_by_name = payer_name

    charge_result = await MidtransPaymentService(db).create_core_api_charge(
        tenant_id=order.tenant_id,
        payment_type="SPLIT_SHARE",
        payment_method=method,
        amount=share.amount,
        description=f"Split Bill {order.order_number} - {share.label}",
        business_reference_id=share.id,
        item_details=[
            {
                "id": share.id[:40],
                "price": int(round(float(share.amount))),
                "quantity": 1,
                "name": f"Split {order.order_number} ({share.label})"[:50],
            }
        ],
        customer_details={
            "first_name": payer_name or share.label or order.customer_name,
            "phone": order.customer_phone,
        },
    )
    await db.commit()
    return charge_result


@router.post("/store/split/{split_code}/shares/{share_id}/sync-payment")
async def sync_split_bill_share_payment(
    split_code: str,
    share_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Checks Midtrans payment status for one Split Bill share and confirms parent order when all shares are paid."""
    clean_code = split_code.strip().upper()
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.split_code == clean_code))
    if not order:
        raise EntityNotFoundException("Split Bill", clean_code)

    share = await db.scalar(
        select(OrderSplitShare)
        .where(OrderSplitShare.id == share_id, OrderSplitShare.order_id == order.id)
        .with_for_update()
    )
    if not share:
        raise EntityNotFoundException("Bagian Split Bill", share_id)

    payment_status = "SUCCESS" if share.status == "PAID" else "PENDING"
    if share.status != "PAID":
        payment = await db.scalar(
            select(MidtransPayment).where(
                MidtransPayment.tenant_id == order.tenant_id,
                MidtransPayment.payment_type == "SPLIT_SHARE",
                MidtransPayment.business_reference_id == share.id,
            ).order_by(MidtransPayment.created_at.desc()).with_for_update()
        )
        if payment:
            payment = await MidtransPaymentService(db).get_transaction_status(payment)
            payment_status = payment.status
            if payment.status in {"SUCCESS", "PAID"}:
                await _reconcile_split_share_payment(db, share, payment)
            await db.commit()

    tenant = await db.get(Tenant, order.tenant_id)
    room = await _serialize_split_bill_room(db, order, tenant)
    return {
        "share_id": share.id,
        "share_status": share.status,
        "payment_status": payment_status,
        "all_paid": room["all_paid"],
        "order_status": room["order_status"],
        "room": room,
    }


@router.get("/store/orders/{order_id}/status")
async def public_order_status(order_id: str, access_token: str = Query(min_length=32, max_length=128), db: AsyncSession = Depends(get_db)):
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.id == order_id).with_for_update())
    if not order or not hmac.compare_digest(order.access_token_hash, _hash_token(access_token)):
        raise EntityNotFoundException("Pesanan", order_id)
    if order.status == "PENDING_PAYMENT":
        payment = await db.scalar(select(MidtransPayment).where(
            MidtransPayment.tenant_id == order.tenant_id,
            MidtransPayment.payment_type == "CAFE_ORDER",
            MidtransPayment.business_reference_id == order.id,
        ).order_by(MidtransPayment.created_at.desc()).with_for_update())
        if payment:
            payment_service = MidtransPaymentService(db)
            payment = await payment_service.get_transaction_status(payment)
            if payment.status == "PENDING" and await _expire_unpaid_order(order, db):
                try:
                    payment = await payment_service.cancel_transaction(payment)
                except Exception as exc:
                    logger.warning("Could not cancel expired Midtrans order %s: %s", order.order_number, exc)
                if payment.status == "CANCELED":
                    payment.status = "EXPIRED"
                await db.commit()
            elif payment.status != "PENDING":
                await _record_paid_order(db, order, payment)
                await db.commit()
        elif await _expire_unpaid_order(order, db):
            await db.commit()
    return {
        "id": order.id,
        "order_number": order.order_number,
        "customer_name": order.customer_name,
        "customer_phone": order.customer_phone,
        "fulfillment_method": order.fulfillment_method,
        "delivery_address": order.delivery_address,
        "delivery_note": order.delivery_note,
        "courier_company": order.courier_company,
        "courier_type": order.courier_type,
        "courier_service_name": order.courier_service_name,
        "shipping_fee": float(order.shipping_fee or 0),
        "biteship_order_id": order.biteship_order_id,
        "biteship_waybill_id": order.biteship_waybill_id,
        "delivery_status": order.delivery_status,
        "driver_name": order.driver_name,
        "driver_phone": order.driver_phone,
        "tracking_url": order.tracking_url,
        "notes": order.notes,
        "created_at": order.created_at,
        "status": order.status,
        "payment_status": order.payment_status,
        "total_amount": order.total_amount,
        "items": [
            {
                "id": item.id,
                "name": item.product_name,
                "quantity": item.quantity,
                "unit": item.unit,
                "unit_price": item.unit_price,
                "subtotal": item.subtotal,
            }
            for item in order.items
        ],
    }


@router.post("/store/orders/{order_id}/sync-payment")
async def sync_order_payment(
    order_id: str,
    access_token: Optional[str] = Query(None, max_length=128),
    data: Optional[StorePaymentRequest] = None,
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Actively checks Midtrans API to reconcile payment status for an order."""
    order = await db.scalar(select(CustomerOrder).where(CustomerOrder.id == order_id).with_for_update())
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    await _authorize_order_access(
        db,
        order,
        (data.access_token if data else None) or access_token,
        authorization,
    )
    if order.status == "PENDING_PAYMENT":
        payment = await db.scalar(
            select(MidtransPayment).where(
                MidtransPayment.tenant_id == order.tenant_id,
                MidtransPayment.payment_type == "CAFE_ORDER",
                MidtransPayment.business_reference_id == order.id,
            ).order_by(MidtransPayment.created_at.desc()).with_for_update()
        )
        if payment:
            payment_service = MidtransPaymentService(db)
            payment = await payment_service.get_transaction_status(payment)
            if payment.status != "PENDING":
                await _record_paid_order(db, order, payment)
                await db.commit()
            elif await _expire_unpaid_order(order, db):
                await db.commit()
        elif await _expire_unpaid_order(order, db):
            await db.commit()
    return {
        "id": order.id,
        "order_number": order.order_number,
        "status": order.status,
        "payment_status": order.payment_status,
        "total_amount": float(order.total_amount),
    }


@router.get("/orders", response_model=list[StoreOrderResponse])
@router.get("/store/orders", response_model=list[StoreOrderResponse])
async def list_customer_orders(
    ctx: TenantContext = Depends(require_role(UserRole.STAFF)),
    db: AsyncSession = Depends(get_db),
):
    tenant_id = ctx.tenant_id
    stmt = select(CustomerOrder).where(CustomerOrder.tenant_id == tenant_id)
    if ctx.branch_id:
        stmt = stmt.where(CustomerOrder.branch_id == ctx.branch_id)
    rows = await db.scalars(stmt.order_by(CustomerOrder.created_at.desc()).limit(200))
    orders = list(rows.all())

    # Auto-sync Midtrans status for any pending orders (so newly paid orders appear immediately),
    # then exclude unpaid PENDING_PAYMENT orders from POS incoming order list.
    expired_any = False
    for o in orders:
        if o.status == "PENDING_PAYMENT":
            payment = await db.scalar(
                select(MidtransPayment).where(
                    MidtransPayment.tenant_id == tenant_id,
                    MidtransPayment.payment_type == "CAFE_ORDER",
                    MidtransPayment.business_reference_id == o.id,
                ).order_by(MidtransPayment.created_at.desc()).with_for_update()
            )
            if payment:
                try:
                    payment_service = MidtransPaymentService(db)
                    payment = await payment_service.get_transaction_status(payment)
                    if payment.status != "PENDING":
                        locked_o = await db.scalar(
                            select(CustomerOrder)
                            .where(CustomerOrder.id == o.id)
                            .with_for_update()
                            .execution_options(populate_existing=True)
                        )
                        if locked_o:
                            await _record_paid_order(db, locked_o, payment)
                            await db.commit()
                except Exception as exc:
                    logger.warning("Auto-sync Midtrans failed for order %s: %s", o.order_number, exc)
            if o.status == "PENDING_PAYMENT" and await _expire_unpaid_order(o, db):
                expired_any = True
    if expired_any:
        await db.commit()

    orders = [o for o in orders if (o.status or "").upper() != "PENDING_PAYMENT"]

    # Auto-sync Biteship delivery status (throttled per order to every 15s for /pos/orders polling)
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    stale_delivery_orders = [
        o for o in orders
        if (o.fulfillment_method or "").upper() == "DELIVERY"
        and o.biteship_order_id
        and o.status not in ("COMPLETED", "CANCELLED")
        and (o.delivery_status or "").lower() != "delivered"
        and (
            not o.updated_at
            or (now_naive - o.updated_at.replace(tzinfo=None)).total_seconds() >= 15
        )
    ]
    if stale_delivery_orders:
        from app.services.biteship_service import BiteshipService

        biteship_svc = BiteshipService(db)
        synced_any = False
        for o in stale_delivery_orders[:8]:
            try:
                await biteship_svc.sync_order_tracking(o.tenant_id, o)
                synced_any = True
            except Exception as exc:
                logger.warning("Auto-sync Biteship failed for order %s: %s", o.order_number, exc)
        if synced_any:
            await db.commit()

    # Pre-fetch product categories for all items
    p_ids = {it.product_id for o in orders for it in o.items if it.product_id}
    p_map = {}
    if p_ids:
        p_rows = await db.scalars(select(Product).where(Product.id.in_(p_ids)))
        p_map = {p.id: p.category for p in p_rows.all()}

    results = []
    for o in orders:
        items_res = []
        for it in o.items:
            cat = p_map.get(it.product_id)
            if not cat:
                name_lower = (it.product_name or "").lower()
                drink_words = [
                    "kopi", "latte", "espresso", "americano", "cappuccino", "brew", "tea",
                    "teh", "matcha", "coklat", "milk", "susu", "sirup",
                    "syrup", "juice", "jus", "water", "air", "beverage", "drink"
                ]
                cat = "beverage" if any(w in name_lower for w in drink_words) else "food"
            items_res.append(
                StoreOrderItemResponse(
                    product_id=it.product_id,
                    product_name=it.product_name,
                    category=cat,
                    quantity=it.quantity,
                    unit=it.unit,
                    unit_price=it.unit_price,
                    subtotal=it.subtotal,
                )
            )
        results.append(
            StoreOrderResponse(
                id=o.id,
                order_number=o.order_number,
                customer_name=o.customer_name,
                customer_phone=o.customer_phone,
                fulfillment_method=o.fulfillment_method,
                delivery_address=o.delivery_address,
                delivery_area_id=o.delivery_area_id,
                delivery_postal_code=o.delivery_postal_code,
                delivery_latitude=o.delivery_latitude,
                delivery_longitude=o.delivery_longitude,
                delivery_note=o.delivery_note,
                courier_company=o.courier_company,
                courier_type=o.courier_type,
                courier_service_name=o.courier_service_name,
                shipping_fee=o.shipping_fee or Decimal("0.00"),
                biteship_order_id=o.biteship_order_id,
                biteship_tracking_id=o.biteship_tracking_id,
                biteship_waybill_id=o.biteship_waybill_id,
                delivery_status=o.delivery_status,
                driver_name=o.driver_name,
                driver_phone=o.driver_phone,
                tracking_url=o.tracking_url,
                notes=o.notes,
                status=o.status,
                payment_status=o.payment_status,
                total_amount=o.total_amount,
                points_redeemed=o.points_redeemed or 0,
                points_discount=o.points_discount or Decimal("0.00"),
                created_at=o.created_at,
                items=items_res,
            )
        )
    branch_ids = {o.branch_id for o in orders if o.branch_id}
    bname_map: dict[str, str] = {}
    if branch_ids:
        from app.models.branch import Branch
        b_rows = (
            await db.execute(
                select(Branch.id, Branch.name).where(Branch.id.in_(branch_ids))
            )
        ).all()
        bname_map = {r.id: r.name for r in b_rows}
    for res_item, src_order in zip(results, orders):
        res_item.branch_id = src_order.branch_id
        res_item.branch_name = bname_map.get(src_order.branch_id) if src_order.branch_id else None
    return results


@router.patch("/orders/{order_id}/status", response_model=StoreOrderResponse)
@router.put("/orders/{order_id}/status", response_model=StoreOrderResponse)
@router.patch("/store/orders/{order_id}/status", response_model=StoreOrderResponse)
@router.put("/store/orders/{order_id}/status", response_model=StoreOrderResponse)
async def update_customer_order_status(
    order_id: str,
    data: CustomerOrderStatusUpdate,
    ctx: TenantContext = Depends(require_role(UserRole.STAFF)),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(
        select(CustomerOrder)
        .where(CustomerOrder.id == order_id, CustomerOrder.tenant_id == ctx.tenant_id)
        .with_for_update()
    )
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    if ctx.branch_id and order.branch_id and order.branch_id != ctx.branch_id:
        raise AuthorizationException("Pesanan ini milik cabang lain dan tidak dapat diubah dari cabang Anda.")

    raw_status = data.status.strip().upper()
    status_aliases = {
        "PROCESSING": "PREPARING",
        "IN_PROGRESS": "PREPARING",
        "COOKING": "PREPARING",
        "DONE": "READY",
        "FINISH": "READY",
    }
    new_status = status_aliases.get(raw_status, raw_status)
    allowed = {"CONFIRMED", "PREPARING", "READY", "COMPLETED", "CANCELLED"}
    if new_status not in allowed:
        raise ValidationException("Status pesanan tidak valid.")

    if order.status == "PENDING_PAYMENT" and new_status != "CANCELLED":
        if order.payment_status not in {"SUCCESS", "PAID"}:
            raise ValidationException("Pesanan yang belum dibayar tidak dapat diproses ke dapur.")

    if new_status == "CANCELLED" and order.payment_status not in {"SUCCESS", "PAID"}:
        await _refund_order_points_if_needed(db, order)
        await _refund_order_voucher_if_needed(db, order)

    order.status = new_status
    await db.flush()
    return order


@router.get("/store/{tenant_id}/kds/orders", response_model=list[StoreOrderResponse])
async def list_kds_orders_public(
    tenant_id: str,
    branch_id: Optional[str] = Query(None),
    kds_token: Optional[str] = Query(None),
    x_kds_token: Optional[str] = Header(None, alias="X-KDS-Token"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Layanan KDS Dapur yang terotorisasi oleh sesi staf toko atau KDS token (mendukung filter cabang)."""
    tenant = await _resolve_tenant(db, tenant_id)
    locked_branch_id = await _authorize_kds_access(db, tenant, kds_token, x_kds_token, authorization)
    effective_branch_id = locked_branch_id or (
        branch_id.strip() if branch_id and branch_id.strip().lower() != "all" else None
    )
    stmt = select(CustomerOrder).where(
        CustomerOrder.tenant_id == tenant.id,
        CustomerOrder.status != "PENDING_PAYMENT",
        CustomerOrder.status != "CANCELLED",
    )
    if effective_branch_id:
        stmt = stmt.where(CustomerOrder.branch_id == effective_branch_id)
    rows = await db.scalars(stmt.order_by(CustomerOrder.created_at.desc()).limit(200))
    orders = list(rows.all())

    # Auto-sync Midtrans status for any pending orders
    for o in orders:
        if o.status == "PENDING_PAYMENT":
            payment = await db.scalar(
                select(MidtransPayment).where(
                    MidtransPayment.tenant_id == tenant.id,
                    MidtransPayment.payment_type == "CAFE_ORDER",
                    MidtransPayment.business_reference_id == o.id,
                ).order_by(MidtransPayment.created_at.desc()).with_for_update()
            )
            if payment:
                try:
                    payment_service = MidtransPaymentService(db)
                    payment = await payment_service.get_transaction_status(payment)
                    if payment.status != "PENDING":
                        locked_o = await db.scalar(
                            select(CustomerOrder)
                            .where(CustomerOrder.id == o.id)
                            .with_for_update()
                            .execution_options(populate_existing=True)
                        )
                        if locked_o:
                            await _record_paid_order(db, locked_o, payment)
                            await db.commit()
                except Exception as exc:
                    logger.warning("Auto-sync Midtrans failed for order %s: %s", o.order_number, exc)

    # Auto-sync Biteship delivery status (throttled per order to every 15s for /pos/orders polling)
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    stale_delivery_orders = [
        o for o in orders
        if (o.fulfillment_method or "").upper() == "DELIVERY"
        and o.biteship_order_id
        and o.status not in ("COMPLETED", "CANCELLED")
        and (o.delivery_status or "").lower() != "delivered"
        and (
            not o.updated_at
            or (now_naive - o.updated_at.replace(tzinfo=None)).total_seconds() >= 15
        )
    ]
    if stale_delivery_orders:
        from app.services.biteship_service import BiteshipService

        biteship_svc = BiteshipService(db)
        synced_any = False
        for o in stale_delivery_orders[:8]:
            try:
                await biteship_svc.sync_order_tracking(o.tenant_id, o)
                synced_any = True
            except Exception as exc:
                logger.warning("Auto-sync Biteship failed for order %s: %s", o.order_number, exc)
        if synced_any:
            await db.commit()

    # Pre-fetch product categories for all items
    p_ids = {it.product_id for o in orders for it in o.items if it.product_id}
    p_map = {}
    if p_ids:
        p_rows = await db.scalars(select(Product).where(Product.id.in_(p_ids)))
        p_map = {p.id: p.category for p in p_rows.all()}

    results = []
    for o in orders:
        items_res = []
        for it in o.items:
            cat = p_map.get(it.product_id)
            if not cat:
                name_lower = (it.product_name or "").lower()
                drink_words = [
                    "kopi", "latte", "espresso", "americano", "cappuccino", "brew", "tea",
                    "teh", "matcha", "coklat", "milk", "susu", "sirup",
                    "syrup", "juice", "jus", "water", "air", "beverage", "drink"
                ]
                cat = "beverage" if any(w in name_lower for w in drink_words) else "food"
            items_res.append(
                StoreOrderItemResponse(
                    product_id=it.product_id,
                    product_name=it.product_name,
                    category=cat,
                    quantity=it.quantity,
                    unit=it.unit,
                    unit_price=it.unit_price,
                    subtotal=it.subtotal,
                )
            )
        results.append(
            StoreOrderResponse(
                id=o.id,
                order_number=o.order_number,
                customer_name=o.customer_name,
                customer_phone=o.customer_phone,
                fulfillment_method=o.fulfillment_method,
                delivery_address=o.delivery_address,
                delivery_area_id=o.delivery_area_id,
                delivery_postal_code=o.delivery_postal_code,
                delivery_latitude=o.delivery_latitude,
                delivery_longitude=o.delivery_longitude,
                delivery_note=o.delivery_note,
                courier_company=o.courier_company,
                courier_type=o.courier_type,
                courier_service_name=o.courier_service_name,
                shipping_fee=o.shipping_fee or Decimal("0.00"),
                biteship_order_id=o.biteship_order_id,
                biteship_tracking_id=o.biteship_tracking_id,
                biteship_waybill_id=o.biteship_waybill_id,
                delivery_status=o.delivery_status,
                driver_name=o.driver_name,
                driver_phone=o.driver_phone,
                tracking_url=o.tracking_url,
                notes=o.notes,
                status=o.status,
                payment_status=o.payment_status,
                total_amount=o.total_amount,
                points_redeemed=o.points_redeemed or 0,
                points_discount=o.points_discount or Decimal("0.00"),
                created_at=o.created_at,
                items=items_res,
            )
        )
    branch_ids = {o.branch_id for o in orders if o.branch_id}
    bname_map: dict[str, str] = {}
    if branch_ids:
        from app.models.branch import Branch
        b_rows = (
            await db.execute(
                select(Branch.id, Branch.name).where(Branch.id.in_(branch_ids))
            )
        ).all()
        bname_map = {r.id: r.name for r in b_rows}
    for res_item, src_order in zip(results, orders):
        res_item.branch_id = src_order.branch_id
        res_item.branch_name = bname_map.get(src_order.branch_id) if src_order.branch_id else None
    return results


@router.patch("/store/{tenant_id}/kds/orders/{order_id}/status", response_model=StoreOrderResponse)
async def update_kds_order_status_public(
    tenant_id: str,
    order_id: str,
    data: CustomerOrderStatusUpdate,
    kds_token: Optional[str] = Query(None),
    x_kds_token: Optional[str] = Header(None, alias="X-KDS-Token"),
    authorization: Optional[str] = Header(None, alias="Authorization"),
    db: AsyncSession = Depends(get_db),
):
    """Pembaruan status tiket pesanan dari layar TV dapur (terotorisasi)."""
    tenant = await _resolve_tenant(db, tenant_id)
    locked_branch_id = await _authorize_kds_access(db, tenant, kds_token, x_kds_token, authorization)
    order = await db.scalar(
        select(CustomerOrder)
        .where(CustomerOrder.id == order_id, CustomerOrder.tenant_id == tenant.id)
        .with_for_update()
    )
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    if locked_branch_id and order.branch_id and order.branch_id != locked_branch_id:
        raise AuthorizationException("Tiket pesanan ini milik cabang lain.")

    raw_status = data.status.strip().upper()
    status_aliases = {
        "PROCESSING": "PREPARING",
        "IN_PROGRESS": "PREPARING",
        "COOKING": "PREPARING",
        "DONE": "READY",
        "FINISH": "READY",
    }
    new_status = status_aliases.get(raw_status, raw_status)
    allowed = {"CONFIRMED", "PREPARING", "READY", "COMPLETED"}
    if new_status not in allowed:
        raise ValidationException("Status pesanan tidak valid untuk layar dapur.")
    if order.status == "PENDING_PAYMENT" and order.payment_status not in {"SUCCESS", "PAID"}:
        raise ValidationException("Pesanan belum dibayar dan tidak dapat diproses di dapur.")

    order.status = new_status
    await db.flush()
    return order
