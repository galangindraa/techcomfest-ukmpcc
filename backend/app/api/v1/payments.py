from typing import Any

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context, require_role
from app.core.exceptions import NotFoundException
from app.core.security import UserRole
from app.models.payment_gateway import MidtransPayment
from app.schemas.midtrans import MidtransConnectionStatus, MidtransCredentialsIn, MidtransPaymentResponse, MidtransRefundIn
from app.services.midtrans_payment_service import MidtransPaymentService
from app.services.payment_gateway_service import PaymentGatewayService

router = APIRouter(tags=["Midtrans Payments"])


def _connection_status(gateway) -> MidtransConnectionStatus:
    if gateway is None:
        return MidtransConnectionStatus(is_connected=False, connection_status="DISCONNECTED")

    masked_key = None
    if gateway.client_key:
        prefix = gateway.client_key[:14] if len(gateway.client_key) >= 14 else gateway.client_key[:6]
        masked_key = f"{prefix}••••••••"

    is_connected = bool(gateway.connection_status == "CONNECTED" and gateway.is_active)
    return MidtransConnectionStatus(
        provider=gateway.provider,
        merchant_id=gateway.merchant_id,
        client_key_masked=masked_key,
        environment=gateway.environment,
        connection_status=gateway.connection_status,
        is_active=gateway.is_active,
        is_connected=is_connected,
        verified_at=gateway.verified_at,
    )


def _payment_response(payment: MidtransPayment) -> MidtransPaymentResponse:
    return MidtransPaymentResponse(
        payment_id=payment.id,
        reference_id=payment.business_reference_id or payment.order_id,
        snap_token=payment.snap_token,
        client_key=payment.client_key_used,
        environment=payment.environment,
        payment_status=payment.status,
        redirect_url=payment.redirect_url,
        amount=payment.amount,
        created_at=payment.created_at,
    )


@router.post("/payment-gateways/midtrans/connect", response_model=MidtransConnectionStatus, status_code=status.HTTP_201_CREATED)
async def connect_midtrans(
    data: MidtransCredentialsIn,
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    gateway = await PaymentGatewayService(db).connect(ctx.tenant_id, data)
    return _connection_status(gateway)


@router.get("/payment-gateways/midtrans/status", response_model=MidtransConnectionStatus)
async def midtrans_status(
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    return _connection_status(await PaymentGatewayService(db).status(ctx.tenant_id))


@router.post("/payment-gateways/midtrans/verify", response_model=MidtransConnectionStatus)
async def verify_midtrans(
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    return _connection_status(await PaymentGatewayService(db).verify(ctx.tenant_id))


@router.put("/payment-gateways/midtrans/credentials", response_model=MidtransConnectionStatus)
async def rotate_midtrans_credentials(
    data: MidtransCredentialsIn,
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    # Re-validates the replacement keys before atomically replacing the current account data.
    gateway = await PaymentGatewayService(db).connect(ctx.tenant_id, data)
    return _connection_status(gateway)


@router.delete("/payment-gateways/midtrans/disconnect", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect_midtrans(
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    await PaymentGatewayService(db).disconnect(ctx.tenant_id)


@router.get("/payments/{payment_id}", response_model=MidtransPaymentResponse)
async def get_payment(
    payment_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.scalar(
        select(MidtransPayment).where(
            MidtransPayment.id == payment_id,
            MidtransPayment.tenant_id == ctx.tenant_id,
        )
    )
    if not payment:
        raise NotFoundException("Pembayaran tidak ditemukan.")
    payment = await MidtransPaymentService(db).get_transaction_status(payment)
    return _payment_response(payment)


@router.post("/payments/{payment_id}/cancel", response_model=MidtransPaymentResponse)
async def cancel_payment(
    payment_id: str,
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.scalar(
        select(MidtransPayment).where(
            MidtransPayment.id == payment_id,
            MidtransPayment.tenant_id == ctx.tenant_id,
        ).with_for_update()
    )
    if not payment:
        raise NotFoundException("Pembayaran tidak ditemukan.")
    return _payment_response(await MidtransPaymentService(db).cancel_transaction(payment))


@router.post("/payments/{payment_id}/refund", response_model=MidtransPaymentResponse)
async def refund_payment(
    payment_id: str,
    data: MidtransRefundIn,
    ctx: TenantContext = Depends(require_role(UserRole.OWNER)),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.scalar(
        select(MidtransPayment).where(
            MidtransPayment.id == payment_id,
            MidtransPayment.tenant_id == ctx.tenant_id,
        ).with_for_update()
    )
    if not payment:
        raise NotFoundException("Pembayaran tidak ditemukan.")
    return _payment_response(await MidtransPaymentService(db).refund_transaction(payment, data.amount, data.reason))


@router.post("/webhooks/midtrans", summary="Midtrans payment notification")
async def midtrans_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception:
        return {"status": "ignored", "reason": "invalid_json"}
    if not isinstance(body, dict):
        return {"status": "ignored", "reason": "invalid_payload"}
    return await MidtransPaymentService(db).verify_notification(body)
