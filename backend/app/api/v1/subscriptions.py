from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context, require_role
from app.core.exceptions import EntityNotFoundException, ValidationException
from app.core.security import UserRole
from app.models.payment_gateway import MidtransPayment
from app.schemas.midtrans import MidtransPaymentResponse
from app.schemas.customer_order import SubscriptionCheckoutRequest
from app.services.midtrans_payment_service import MidtransPaymentService
from app.services.subscription_service import (
    FEATURE_DEFINITIONS,
    apply_verified_subscription,
    get_subscription_catalog_db,
    get_tenant_entitlements,
    platform_payment_ready,
)

router = APIRouter(prefix="/subscriptions", tags=["MITRA Subscription"])


def _payment_response(payment: MidtransPayment) -> MidtransPaymentResponse:
    return MidtransPaymentResponse(
        payment_id=payment.id,
        reference_id=payment.business_reference_id or payment.order_id,
        order_id=payment.order_id,
        snap_token=payment.snap_token,
        client_key=payment.client_key_used,
        environment=payment.environment,
        payment_status=payment.status,
        payment_type=payment.payment_type,
        redirect_url=payment.redirect_url,
        amount=payment.amount,
        created_at=payment.created_at,
    )


@router.get("/plans")
async def list_subscription_plans(db: AsyncSession = Depends(get_db)):
    catalog = await get_subscription_catalog_db(db)
    from app.config import get_settings
    settings = get_settings()
    return {
        "currency": catalog.get("currency", "IDR"),
        "plans": catalog["plans"],
        "feature_definitions": catalog.get("feature_definitions", FEATURE_DEFINITIONS),
        "payment_ready": platform_payment_ready(),
        "client_key": settings.MIDTRANS_PLATFORM_CLIENT_KEY,
        "environment": settings.MIDTRANS_PLATFORM_ENVIRONMENT,
    }


@router.get("/status")
async def subscription_status(ctx: TenantContext = Depends(get_tenant_context), db: AsyncSession = Depends(get_db)):
    # Auto-sync any recent pending subscription payment
    pending = await db.scalar(select(MidtransPayment).where(
        MidtransPayment.tenant_id == ctx.tenant_id,
        MidtransPayment.payment_type == "SUBSCRIPTION",
        MidtransPayment.status == "PENDING",
    ).order_by(MidtransPayment.created_at.desc()))
    if pending:
        try:
            await MidtransPaymentService(db).get_transaction_status(pending)
            await apply_verified_subscription(db, pending)
            await db.refresh(ctx.tenant)
        except Exception:
            pass

    entitlement_info = await get_tenant_entitlements(db, ctx.tenant)
    current_plan_id = entitlement_info["plan_id"]
    has_active = entitlement_info["has_active_subscription"]

    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    expires_at = ctx.tenant.subscription_expires_at
    days_left = max(0, (expires_at - now).days) if expires_at and expires_at > now else 0

    return {
        "plan_id": current_plan_id.upper(),
        "tier": current_plan_id.upper(),
        "plan_name": entitlement_info["plan_name"],
        "status": "ACTIVE" if has_active else "INACTIVE",
        "has_active_subscription": has_active,
        "max_branches": entitlement_info["max_branches"],
        "entitlements": entitlement_info["entitlements"],
        "feature_definitions": FEATURE_DEFINITIONS,
        "started_at": ctx.tenant.subscription_started_at,
        "expires_at": expires_at.isoformat() if expires_at else None,
        "end_date": expires_at.isoformat() if expires_at else None,
        "days_remaining": days_left,
        "payment_ready": platform_payment_ready(),
    }


@router.post("/checkout", response_model=MidtransPaymentResponse)
async def create_subscription_checkout(
    data: SubscriptionCheckoutRequest,
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    plan_id = data.plan_id.strip()
    months = data.duration_months
    catalog = await get_subscription_catalog_db(db)
    plan = next((item for item in catalog["plans"] if item["id"].lower() == plan_id.lower()), None)
    if not plan or str(months) not in plan.get("prices", {}):
        raise ValidationException("Paket atau durasi tidak tersedia.")
    resolved_plan_id = plan["id"]
    amount = Decimal(str(plan["prices"][str(months)]))
    if amount <= 0 or amount != amount.to_integral_value():
        raise ValidationException("Harga paket harus berupa Rupiah bulat yang lebih besar dari nol.")
    reference = f"{resolved_plan_id}|{months}"
    method = (data.payment_method or "qris").strip().lower()
    charge = await MidtransPaymentService(db).create_core_api_charge(
        tenant_id=ctx.tenant_id,
        payment_type="SUBSCRIPTION",
        payment_method=method,
        amount=amount,
        description=f"Langganan MITRA {plan['name']} {months} bulan",
        business_reference_id=reference,
        item_details=[{"id": resolved_plan_id, "price": int(amount), "quantity": 1, "name": f"MITRA {plan['name']} ({months} bulan)"}],
        customer_details={"first_name": ctx.user.name, "email": ctx.user.email},
    )
    return MidtransPaymentResponse(
        payment_id=charge["payment_id"],
        reference_id=reference,
        order_id=charge["order_id"],
        snap_token=None,
        client_key=charge["client_key"],
        environment=charge["environment"],
        payment_status=charge["status"],
        payment_type=charge["payment_type"],
        payment_method=charge["payment_method"],
        redirect_url=None,
        amount=Decimal(charge["amount"]),
        currency=charge["currency"],
        qr_code_url=charge.get("qr_code_url"),
        qr_string=charge.get("qr_string"),
        va_numbers=charge.get("va_numbers") or [],
        bill_key=charge.get("bill_key"),
        biller_code=charge.get("biller_code"),
        expiry_time=charge.get("expiry_time"),
        actions=charge.get("actions") or [],
        created_at=charge.get("created_at"),
    )


@router.get("/payments", response_model=list[MidtransPaymentResponse])
async def subscription_payment_history(ctx: TenantContext = Depends(get_tenant_context), db: AsyncSession = Depends(get_db)):
    payments = await db.scalars(select(MidtransPayment).where(
        MidtransPayment.tenant_id == ctx.tenant_id,
        MidtransPayment.payment_type == "SUBSCRIPTION",
    ).order_by(MidtransPayment.created_at.desc()).limit(100))
    all_payments = payments.all()
    for p in all_payments:
        if p.status == "PENDING":
            try:
                await MidtransPaymentService(db).get_transaction_status(p)
                await apply_verified_subscription(db, p)
            except Exception:
                pass
    return [_payment_response(payment) for payment in all_payments]


@router.post("/payments/{payment_id}/refresh", response_model=MidtransPaymentResponse)
async def refresh_subscription_payment(payment_id: str, ctx: TenantContext = Depends(require_role(UserRole.OWNER)), db: AsyncSession = Depends(get_db)):
    payment = await db.scalar(select(MidtransPayment).where(
        MidtransPayment.id == payment_id,
        MidtransPayment.tenant_id == ctx.tenant_id,
        MidtransPayment.payment_type == "SUBSCRIPTION",
    ).with_for_update())
    if not payment:
        raise EntityNotFoundException("Pembayaran langganan", payment_id)
    payment = await MidtransPaymentService(db).get_transaction_status(payment)
    await apply_verified_subscription(db, payment)
    return _payment_response(payment)
