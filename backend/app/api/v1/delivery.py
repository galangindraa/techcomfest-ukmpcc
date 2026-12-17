from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, require_plan_feature
from app.core.exceptions import EntityNotFoundException
from app.core.logging import logger
from app.core.security import UserRole
from app.models.customer_order import CustomerOrder
from app.schemas.customer_order import StoreOrderResponse
from app.services.biteship_service import BiteshipService

router = APIRouter(prefix="/delivery", tags=["Delivery & Biteship Courier"])


class BiteshipConnectRequest(BaseModel):
    api_key: Optional[str] = Field(default=None, max_length=255)
    origin_contact_name: Optional[str] = Field(default=None, max_length=150)
    origin_contact_phone: Optional[str] = Field(default=None, max_length=50)
    origin_address: Optional[str] = Field(default=None, max_length=1000)
    origin_area_id: Optional[str] = Field(default=None, max_length=120)
    origin_area_name: Optional[str] = Field(default=None, max_length=255)
    origin_postal_code: Optional[str] = Field(default=None, max_length=20)
    origin_latitude: Optional[float] = None
    origin_longitude: Optional[float] = None
    enabled_couriers: str = Field(default="gojek,grab", max_length=255)
    is_enabled: bool = True


@router.get("/biteship/status", summary="Get tenant Biteship delivery configuration status")
async def get_biteship_status(
    ctx: TenantContext = Depends(require_plan_feature("delivery_biteship", UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    return await BiteshipService(db).get_status(ctx.tenant_id)


@router.post("/biteship/connect", summary="Validate and save Biteship API key and pickup origin")
async def connect_biteship(
    data: BiteshipConnectRequest,
    ctx: TenantContext = Depends(require_plan_feature("delivery_biteship", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    svc = BiteshipService(db)
    res = await svc.connect(
        ctx.tenant_id,
        api_key=data.api_key,
        origin_contact_name=data.origin_contact_name,
        origin_contact_phone=data.origin_contact_phone,
        origin_address=data.origin_address,
        origin_area_id=data.origin_area_id,
        origin_area_name=data.origin_area_name,
        origin_postal_code=data.origin_postal_code,
        origin_latitude=data.origin_latitude,
        origin_longitude=data.origin_longitude,
        enabled_couriers=data.enabled_couriers,
        is_enabled=data.is_enabled,
    )
    await db.commit()
    return res


@router.delete("/biteship", summary="Disconnect Biteship delivery integration")
async def disconnect_biteship(
    ctx: TenantContext = Depends(require_plan_feature("delivery_biteship", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    await BiteshipService(db).disconnect(ctx.tenant_id)
    await db.commit()
    return {"status": "disconnected"}


@router.get("/areas", summary="Search Biteship area IDs for store origin setup")
async def search_delivery_areas(
    q: str = Query(..., min_length=2, max_length=120),
    api_key: Optional[str] = Query(default=None, max_length=255),
    ctx: TenantContext = Depends(require_plan_feature("delivery_biteship", UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    if api_key and "••••" not in api_key:
        from app.integrations.biteship.client import BiteshipClient

        client = BiteshipClient(api_key=api_key)
        raw = await client.search_areas(q)
        return {
            "areas": [
                {
                    "id": a.get("id"),
                    "name": a.get("name"),
                    "postal_code": str(a.get("postal_code") or ""),
                }
                for a in raw
                if a.get("id")
            ]
        }
    areas = await BiteshipService(db).search_areas(ctx.tenant_id, q)
    return {"areas": areas}


@router.post(
    "/orders/{order_id}/dispatch",
    response_model=StoreOrderResponse,
    summary="Dispatch a delivery order to Biteship and request driver pickup",
)
async def dispatch_order_to_biteship(
    order_id: str,
    ctx: TenantContext = Depends(require_plan_feature("delivery_biteship", UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(
        select(CustomerOrder)
        .where(CustomerOrder.id == order_id, CustomerOrder.tenant_id == ctx.tenant_id)
        .with_for_update()
    )
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    updated = await BiteshipService(db).dispatch_order(ctx.tenant_id, order)
    await db.commit()
    return updated


@router.post(
    "/orders/{order_id}/sync-tracking",
    response_model=StoreOrderResponse,
    summary="Refresh live driver & shipment tracking status from Biteship",
)
async def sync_order_delivery_tracking(
    order_id: str,
    ctx: TenantContext = Depends(require_plan_feature("delivery_biteship", UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(
        select(CustomerOrder)
        .where(CustomerOrder.id == order_id, CustomerOrder.tenant_id == ctx.tenant_id)
        .with_for_update()
    )
    if not order:
        raise EntityNotFoundException("Pesanan", order_id)
    updated = await BiteshipService(db).sync_order_tracking(ctx.tenant_id, order)
    await db.commit()
    return updated


@router.post("/webhook", summary="Biteship delivery status webhook")
async def biteship_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Treats inbound webhook as a trigger and verifies authoritative state directly from Biteship API."""
    try:
        body: Dict[str, Any] = await request.json()
    except Exception:
        return {"ok": True, "ignored": "invalid_json"}

    order_id_bs = body.get("order_id")
    if not order_id_bs:
        return {"ok": True, "ignored": "no_order_id"}

    order = await db.scalar(
        select(CustomerOrder).where(CustomerOrder.biteship_order_id == str(order_id_bs)).with_for_update()
    )
    if not order:
        logger.info(f"Biteship webhook for unknown order_id={order_id_bs}")
        return {"ok": True, "ignored": "unknown_order"}

    try:
        updated = await BiteshipService(db).sync_order_tracking(order.tenant_id, order)
        await db.commit()
        return {"ok": True, "order_number": updated.order_number, "delivery_status": updated.delivery_status}
    except Exception as exc:
        logger.warning(f"Biteship webhook authoritative sync failed for {order.order_number}: {exc}")
        return {"ok": True, "verified": False}
