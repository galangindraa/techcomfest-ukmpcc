import json
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_db, require_platform_owner, require_superadmin
from app.config import get_settings
from app.core.exceptions import AuthorizationException, EntityNotFoundException, ValidationException
from app.core.redis_client import test_redis_connection
from app.core.security import hash_password
from app.database.connection import test_db_connection
from app.models.branch import Branch
from app.models.customer_order import CustomerOrder
from app.models.delivery_config import TenantDeliveryConfig
from app.models.notification import AgentLog
from app.models.payment_gateway import MidtransPayment, TenantPaymentGateway
from app.models.product import Product
from app.models.subscription_plan import SubscriptionPlan
from app.models.tenant import Tenant, TenantMember
from app.models.transaction import Transaction
from app.models.user import User
from app.models.whatsapp_config import WASessionStatus, WhatsAppConfig
from app.services.subscription_service import (
    ALL_FEATURE_KEYS,
    ensure_subscription_plans_seeded,
    get_subscription_catalog_db,
    invalidate_subscription_catalog_cache,
    normalize_entitlements,
    platform_payment_ready,
)

router = APIRouter(prefix="/admin", tags=["Super Admin Platform"])

PAID_PLANS = {"starter", "pro", "growth", "enterprise", "standard"}
VALID_PLANS = {"free", "starter", "pro", "growth", "enterprise"}


class AdminUpdateTenantRequest(BaseModel):
    is_active: Optional[bool] = None
    subscription_plan: Optional[str] = Field(None, max_length=50)
    extend_days: Optional[int] = Field(None, ge=1, le=3650)
    clear_subscription: bool = False


class AdminUpdateUserRequest(BaseModel):
    is_active: Optional[bool] = None
    is_email_verified: Optional[bool] = None
    is_superadmin: Optional[bool] = None
    force_logout: bool = False
    new_password: Optional[str] = Field(None, min_length=6, max_length=128)


class AdminCreatePlatformAdminRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: Optional[str] = Field(None, min_length=6, max_length=128)
    phone_number: Optional[str] = Field(None, max_length=50)


class AdminUpdatePlanRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=80)
    description: Optional[str] = Field(None, max_length=300)
    monthly_price: Optional[int] = Field(None, ge=0)
    yearly_price: Optional[int] = Field(None, ge=0)
    max_branches: Optional[int] = Field(None, ge=1, le=9999)
    unlimited_branches: Optional[bool] = None
    entitlements: Optional[Dict[str, bool]] = None
    features: Optional[List[str]] = None


def _is_paid_active(tenant: Tenant, now_utc: datetime) -> bool:
    plan = (tenant.subscription_plan or "free").strip().lower()
    return bool(
        plan in PAID_PLANS
        and tenant.subscription_expires_at is not None
        and tenant.subscription_expires_at > now_utc
    )


@router.get("/overview", summary="Platform-wide overview KPIs and system health")
async def get_admin_overview(
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    settings = get_settings()

    tenants = list((await db.scalars(select(Tenant))).all())
    total_tenants = len(tenants)
    active_tenants = sum(1 for t in tenants if t.is_active)
    suspended_tenants = total_tenants - active_tenants
    paid_tenants = sum(1 for t in tenants if t.is_active and _is_paid_active(t, now_utc))
    free_tenants = active_tenants - paid_tenants

    total_users = int(await db.scalar(select(func.count(User.id))) or 0)
    active_users = int(await db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0)
    verified_users = int(
        await db.scalar(select(func.count(User.id)).where(User.is_email_verified.is_(True))) or 0
    )

    total_orders = int(await db.scalar(select(func.count(CustomerOrder.id))) or 0)
    total_income_tx = await db.scalar(
        select(func.coalesce(func.sum(Transaction.total_amount), 0)).where(
            Transaction.transaction_type == "income"
        )
    )
    sub_revenue = await db.scalar(
        select(func.coalesce(func.sum(MidtransPayment.amount), 0)).where(
            MidtransPayment.payment_type == "SUBSCRIPTION",
            MidtransPayment.status == "SUCCESS",
        )
    )

    connected_midtrans = int(
        await db.scalar(
            select(func.count(TenantPaymentGateway.id)).where(
                TenantPaymentGateway.provider == "midtrans",
                TenantPaymentGateway.is_active.is_(True),
                TenantPaymentGateway.connection_status == "CONNECTED",
            )
        )
        or 0
    )
    connected_whatsapp = int(
        await db.scalar(
            select(func.count(WhatsAppConfig.id)).where(
                WhatsAppConfig.is_enabled.is_(True),
                WhatsAppConfig.status == WASessionStatus.CONNECTED,
            )
        )
        or 0
    )
    connected_biteship = int(
        await db.scalar(
            select(func.count(TenantDeliveryConfig.id)).where(
                TenantDeliveryConfig.is_enabled.is_(True),
            )
        )
        or 0
    )

    db_ok = await test_db_connection()
    redis_ok = await test_redis_connection() if settings.has_redis_configured else False

    return {
        "kpis": {
            "total_tenants": total_tenants,
            "active_tenants": active_tenants,
            "suspended_tenants": suspended_tenants,
            "paid_tenants": paid_tenants,
            "free_tenants": free_tenants,
            "total_users": total_users,
            "active_users": active_users,
            "verified_users": verified_users,
            "total_orders": total_orders,
            "total_gmv": float(total_income_tx or 0),
            "subscription_revenue": float(sub_revenue or 0),
            "connected_midtrans": connected_midtrans,
            "connected_whatsapp": connected_whatsapp,
            "connected_biteship": connected_biteship,
        },
        "system_health": {
            "app_env": settings.APP_ENV,
            "database": db_ok,
            "redis": redis_ok,
            "gemini_configured": bool(settings.GEMINI_API_KEY.strip()),
            "midtrans_platform_configured": platform_payment_ready(),
            "midtrans_platform_env": settings.MIDTRANS_PLATFORM_ENVIRONMENT,
            "smtp_configured": bool(settings.SMTP_HOST.strip() and settings.SMTP_USER.strip()),
            "fivemanage_configured": bool(settings.FIVEMANAGE_API_KEY.strip()),
            "google_oauth_configured": settings.google_oauth_configured,
        },
    }


@router.get("/tenants", summary="List all registered tenants with metrics and integration status")
async def list_all_tenants(
    search: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, description="all, paid, free, suspended"),
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    tenants = list(
        (await db.scalars(select(Tenant).order_by(Tenant.created_at.desc()))).all()
    )

    # Pre-aggregate counts efficiently
    member_counts = dict(
        (await db.execute(select(TenantMember.tenant_id, func.count(TenantMember.id)).group_by(TenantMember.tenant_id))).all()
    )
    branch_counts = dict(
        (await db.execute(select(Branch.tenant_id, func.count(Branch.id)).group_by(Branch.tenant_id))).all()
    )
    product_counts = dict(
        (
            await db.execute(
                select(Product.tenant_id, func.count(Product.id))
                .where(Product.is_active.is_(True))
                .group_by(Product.tenant_id)
            )
        ).all()
    )
    order_counts = dict(
        (await db.execute(select(CustomerOrder.tenant_id, func.count(CustomerOrder.id)).group_by(CustomerOrder.tenant_id))).all()
    )

    midtrans_ids = set(
        (
            await db.scalars(
                select(TenantPaymentGateway.tenant_id).where(
                    TenantPaymentGateway.provider == "midtrans",
                    TenantPaymentGateway.is_active.is_(True),
                    TenantPaymentGateway.connection_status == "CONNECTED",
                )
            )
        ).all()
    )
    wa_ids = set(
        (
            await db.scalars(
                select(WhatsAppConfig.tenant_id).where(
                    WhatsAppConfig.is_enabled.is_(True),
                    WhatsAppConfig.status == WASessionStatus.CONNECTED,
                )
            )
        ).all()
    )
    biteship_ids = set(
        (
            await db.scalars(
                select(TenantDeliveryConfig.tenant_id).where(
                    TenantDeliveryConfig.is_enabled.is_(True),
                )
            )
        ).all()
    )

    q = (search or "").strip().lower()
    st = (status_filter or "all").strip().lower()
    items = []
    for t in tenants:
        paid = _is_paid_active(t, now_utc)
        if st == "paid" and not (t.is_active and paid):
            continue
        if st == "free" and not (t.is_active and not paid):
            continue
        if st == "suspended" and t.is_active:
            continue

        owner_name = t.owner.name if t.owner else "-"
        owner_email = t.owner.email if t.owner else "-"
        if q:
            haystack = f"{t.business_name} {owner_name} {owner_email} {t.subscription_plan}".lower()
            if q not in haystack:
                continue

        items.append({
            "id": t.id,
            "business_name": t.business_name,
            "business_type": t.business_type,
            "owner_id": t.owner_id,
            "owner_name": owner_name,
            "owner_email": owner_email,
            "subscription_plan": (t.subscription_plan or "free").lower(),
            "has_active_subscription": paid,
            "subscription_expires_at": t.subscription_expires_at.isoformat() if t.subscription_expires_at else None,
            "is_active": t.is_active,
            "members_count": int(member_counts.get(t.id, 0)),
            "branches_count": int(branch_counts.get(t.id, 0)),
            "products_count": int(product_counts.get(t.id, 0)),
            "orders_count": int(order_counts.get(t.id, 0)),
            "midtrans_connected": t.id in midtrans_ids,
            "whatsapp_connected": t.id in wa_ids,
            "biteship_enabled": t.id in biteship_ids,
            "created_at": t.created_at.isoformat() if t.created_at else None,
        })

    return {"items": items, "total": len(items)}


@router.patch("/tenants/{tenant_id}", summary="Suspend/activate tenant or adjust subscription manually")
async def update_tenant_admin(
    tenant_id: str,
    data: AdminUpdateTenantRequest,
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    tenant = await db.scalar(
        select(Tenant).where(Tenant.id == tenant_id).with_for_update()
    )
    if not tenant:
        raise EntityNotFoundException("Toko", tenant_id)

    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if data.is_active is not None:
        tenant.is_active = data.is_active

    if data.clear_subscription:
        tenant.subscription_plan = "free"
        tenant.subscription_expires_at = None
    else:
        if data.subscription_plan is not None:
            plan_clean = data.subscription_plan.strip().lower()
            if plan_clean not in VALID_PLANS:
                raise ValidationException(f"Paket '{plan_clean}' tidak valid.")
            tenant.subscription_plan = plan_clean
            if plan_clean == "free":
                tenant.subscription_expires_at = None
            elif not tenant.subscription_started_at:
                tenant.subscription_started_at = now_utc

        if data.extend_days is not None and data.extend_days > 0:
            if (tenant.subscription_plan or "free").lower() == "free":
                tenant.subscription_plan = "pro"
            base = (
                tenant.subscription_expires_at
                if tenant.subscription_expires_at and tenant.subscription_expires_at > now_utc
                else now_utc
            )
            if not tenant.subscription_started_at:
                tenant.subscription_started_at = now_utc
            tenant.subscription_expires_at = base + timedelta(days=data.extend_days)

    await db.flush()
    return {
        "status": "ok",
        "id": tenant.id,
        "business_name": tenant.business_name,
        "is_active": tenant.is_active,
        "subscription_plan": tenant.subscription_plan,
        "has_active_subscription": _is_paid_active(tenant, now_utc),
        "subscription_expires_at": tenant.subscription_expires_at.isoformat() if tenant.subscription_expires_at else None,
        "message": f"Pengaturan toko '{tenant.business_name}' berhasil diperbarui.",
    }


@router.delete("/tenants/{tenant_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a test/inactive tenant")
async def delete_tenant_admin(
    tenant_id: str,
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    tenant = await db.scalar(select(Tenant).where(Tenant.id == tenant_id).with_for_update())
    if not tenant:
        raise EntityNotFoundException("Toko", tenant_id)
    await db.delete(tenant)
    await db.flush()
    return None


@router.get("/users", summary="List all registered users across platform")
async def list_all_users(
    search: Optional[str] = Query(None),
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    users = list((await db.scalars(select(User).order_by(User.created_at.desc()))).all())
    q = (search or "").strip().lower()
    items = []
    for u in users:
        tenant_names = [
            m.tenant.business_name
            for m in (u.memberships or [])
            if m.tenant is not None
        ]
        if q:
            haystack = f"{u.name} {u.email} {u.phone_number or ''} {' '.join(tenant_names)}".lower()
            if q not in haystack:
                continue
        is_owner = settings.is_superadmin_email(u.email)
        items.append({
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "phone_number": u.phone_number,
            "is_active": u.is_active,
            "is_email_verified": u.is_email_verified,
            "is_platform_owner": is_owner,
            "is_superadmin": bool(is_owner or getattr(u, "is_superadmin", False)),
            "token_version": int(getattr(u, "token_version", 1)),
            "tenants_count": len(tenant_names),
            "tenant_names": tenant_names,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        })
    return {"items": items, "total": len(items)}


@router.post("/admins", status_code=status.HTTP_201_CREATED, summary="Create or promote a Platform Admin (Platform Owner only)")
async def create_or_promote_platform_admin(
    data: AdminCreatePlatformAdminRequest,
    _: User = Depends(require_platform_owner),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    email_clean = str(data.email).strip().lower()
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)

    existing = await db.scalar(select(User).where(func.lower(User.email) == email_clean).with_for_update())
    if existing:
        existing.is_superadmin = True
        existing.is_active = True
        if not existing.is_email_verified:
            existing.is_email_verified = True
            existing.email_verified_at = now_utc
        if data.password:
            existing.password_hash = hash_password(data.password)
            existing.token_version = int(getattr(existing, "token_version", 1)) + 1
        await db.flush()
        is_owner = settings.is_superadmin_email(existing.email)
        return {
            "status": "ok",
            "promoted": True,
            "id": existing.id,
            "name": existing.name,
            "email": existing.email,
            "is_platform_owner": is_owner,
            "is_superadmin": True,
            "message": f"Akun '{existing.email}' berhasil diangkat menjadi Admin Platform.",
        }

    if not data.password or len(data.password.strip()) < 6:
        raise ValidationException(
            "Email belum terdaftar. Masukkan kata sandi awal minimal 6 karakter untuk membuat akun Admin Platform baru."
        )

    phone_clean = (data.phone_number or "").strip() or None
    if phone_clean:
        phone_exists = await db.scalar(select(User.id).where(User.phone_number == phone_clean))
        if phone_exists:
            raise ValidationException("Nomor telepon tersebut sudah digunakan oleh akun lain.")

    new_admin = User(
        id=str(uuid.uuid4()),
        name=data.name.strip(),
        email=email_clean,
        phone_number=phone_clean,
        password_hash=hash_password(data.password.strip()),
        is_active=True,
        is_email_verified=True,
        email_verified_at=now_utc,
        is_superadmin=True,
        token_version=1,
    )
    db.add(new_admin)
    await db.flush()
    return {
        "status": "ok",
        "promoted": False,
        "id": new_admin.id,
        "name": new_admin.name,
        "email": new_admin.email,
        "is_platform_owner": settings.is_superadmin_email(new_admin.email),
        "is_superadmin": True,
        "message": f"Akun Admin Platform baru '{new_admin.email}' berhasil dibuat dan siap login ke /admin.",
    }


@router.patch("/users/{user_id}", summary="Support actions: verify email, promote/revoke admin, suspend, force logout, or reset password")
async def update_user_admin(
    user_id: str,
    data: AdminUpdateUserRequest,
    admin_user: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    user = await db.scalar(select(User).where(User.id == user_id).with_for_update())
    if not user:
        raise EntityNotFoundException("Pengguna", user_id)

    actor_is_owner = settings.is_superadmin_email(admin_user.email)
    target_is_owner = settings.is_superadmin_email(user.email)

    if target_is_owner and not actor_is_owner:
        raise AuthorizationException("Anda tidak dapat mengubah akun Pemilik Platform.")

    if data.is_active is False and (user.id == admin_user.id or target_is_owner):
        raise ValidationException("Akun Pemilik Platform atau akun Anda sendiri tidak dapat dinonaktifkan.")

    if data.is_superadmin is not None:
        if not actor_is_owner:
            raise AuthorizationException(
                "Hanya Pemilik Platform (akun utama) yang dapat mengangkat atau mencabut hak Admin Platform."
            )
        if target_is_owner and data.is_superadmin is False:
            raise ValidationException("Hak akses Pemilik Platform tidak dapat dicabut dari panel.")
        user.is_superadmin = bool(data.is_superadmin)
        if not data.is_superadmin:
            user.token_version = int(getattr(user, "token_version", 1)) + 1

    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if data.is_active is not None:
        user.is_active = data.is_active
        if not data.is_active:
            user.token_version = int(getattr(user, "token_version", 1)) + 1

    if data.is_email_verified is not None:
        user.is_email_verified = data.is_email_verified
        user.email_verified_at = now_utc if data.is_email_verified else None

    if data.force_logout:
        user.token_version = int(getattr(user, "token_version", 1)) + 1

    if data.new_password:
        user.password_hash = hash_password(data.new_password)
        user.token_version = int(getattr(user, "token_version", 1)) + 1

    await db.flush()
    return {
        "status": "ok",
        "id": user.id,
        "email": user.email,
        "is_active": user.is_active,
        "is_email_verified": user.is_email_verified,
        "is_platform_owner": target_is_owner,
        "is_superadmin": bool(target_is_owner or user.is_superadmin),
        "token_version": user.token_version,
        "message": f"Akun '{user.email}' berhasil diperbarui.",
    }


@router.get("/payments", summary="List platform subscription payments across all tenants")
async def list_subscription_payments_admin(
    limit: int = Query(100, ge=1, le=300),
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    rows = list(
        (
            await db.scalars(
                select(MidtransPayment)
                .where(MidtransPayment.payment_type == "SUBSCRIPTION")
                .order_by(MidtransPayment.created_at.desc())
                .limit(limit)
            )
        ).all()
    )
    tenant_ids = {r.tenant_id for r in rows}
    tenant_map = {}
    if tenant_ids:
        t_rows = await db.scalars(select(Tenant).where(Tenant.id.in_(tenant_ids)))
        tenant_map = {t.id: t.business_name for t in t_rows.all()}

    items = [
        {
            "id": r.id,
            "order_id": r.order_id,
            "tenant_id": r.tenant_id,
            "business_name": tenant_map.get(r.tenant_id, "-"),
            "reference": r.business_reference_id or "-",
            "amount": float(r.amount or 0),
            "status": r.status,
            "payment_method": (
                f"Midtrans · {r.midtrans_transaction_id[:12]}"
                if r.midtrans_transaction_id
                else "Midtrans"
            ),
            "environment": r.environment,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
    return {"items": items, "total": len(items)}


@router.get("/ai-logs", summary="List recent AI Multi-Agent execution logs across platform")
async def list_ai_logs_admin(
    limit: int = Query(50, ge=1, le=200),
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    rows = list(
        (
            await db.scalars(
                select(AgentLog).order_by(AgentLog.created_at.desc()).limit(limit)
            )
        ).all()
    )
    tenant_ids = {r.tenant_id for r in rows}
    tenant_map = {}
    if tenant_ids:
        t_rows = await db.scalars(select(Tenant).where(Tenant.id.in_(tenant_ids)))
        tenant_map = {t.id: t.business_name for t in t_rows.all()}

    items = [
        {
            "id": r.id,
            "tenant_id": r.tenant_id,
            "business_name": tenant_map.get(r.tenant_id, "-"),
            "agent_name": r.agent_name,
            "intent": r.intent or "-",
            "input_summary": r.input_summary or "",
            "execution_status": r.execution_status,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
    return {"items": items, "total": len(items)}


@router.get("/plans", summary="Read editable subscription catalog from database")
async def get_plans_admin(
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    return await get_subscription_catalog_db(db, force_refresh=True)


@router.put("/plans/{plan_id}", summary="Update subscription plan pricing, limits, and live feature toggles")
async def update_plan_admin(
    plan_id: str,
    data: AdminUpdatePlanRequest,
    _: User = Depends(require_superadmin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_subscription_plans_seeded(db)
    pid = plan_id.strip().lower()
    row = await db.scalar(
        select(SubscriptionPlan).where(SubscriptionPlan.id == pid).with_for_update()
    )
    if not row:
        raise EntityNotFoundException("Paket Langganan", plan_id)

    if data.name is not None:
        row.name = data.name.strip()
    if data.description is not None:
        row.description = data.description.strip()
    if data.monthly_price is not None:
        row.monthly_price = int(data.monthly_price)
    if data.yearly_price is not None:
        row.yearly_price = int(data.yearly_price)

    if data.unlimited_branches is True:
        row.max_branches = None
    elif data.max_branches is not None:
        row.max_branches = int(data.max_branches)
    elif data.unlimited_branches is False and row.max_branches is None:
        row.max_branches = 1

    if data.entitlements is not None:
        current = normalize_entitlements(row.entitlements, row.id)
        for key in ALL_FEATURE_KEYS:
            if key in data.entitlements:
                current[key] = bool(data.entitlements[key])
        row.entitlements = current

    if data.features is not None:
        row.features = [f.strip() for f in data.features if f and f.strip()]

    await db.flush()
    invalidate_subscription_catalog_cache()

    return {
        "status": "ok",
        "plan": {
            "id": row.id,
            "name": row.name,
            "description": row.description,
            "prices": {"1": int(row.monthly_price), "12": int(row.yearly_price)},
            "max_branches": row.max_branches,
            "entitlements": normalize_entitlements(row.entitlements, row.id),
            "features": list(row.features or []),
        },
        "message": f"Paket '{row.name}' berhasil disimpan ke database dan langsung berlaku aktif.",
    }
