from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, require_plan_feature
from app.core.security import UserRole
from app.schemas.supplier import (
    PurchaseOrderCreate,
    PurchaseOrderResponse,
    SupplierCreate,
    SupplierProductCreate,
    SupplierProductResponse,
    SupplierResponse,
)
from app.services.supplier_service import SupplierService

router = APIRouter(prefix="", tags=["Suppliers & Procurement"])


@router.get("/suppliers", response_model=List[SupplierResponse], summary="List suppliers")
async def list_suppliers(
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po")),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.list_suppliers(ctx.tenant_id)


@router.post("/suppliers", response_model=SupplierResponse, status_code=status.HTTP_201_CREATED, summary="Create a supplier")
async def create_supplier(
    data: SupplierCreate,
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.create_supplier(ctx.tenant_id, data)


@router.post("/suppliers/{supplier_id}/products", response_model=SupplierProductResponse, status_code=status.HTTP_201_CREATED, summary="Link product to supplier")
async def add_supplier_product(
    supplier_id: str,
    data: SupplierProductCreate,
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.add_supplier_product(ctx.tenant_id, supplier_id, data)


@router.post("/purchase-orders", response_model=PurchaseOrderResponse, status_code=status.HTTP_201_CREATED, summary="Create purchase order draft")
async def create_purchase_order(
    data: PurchaseOrderCreate,
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po")),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.create_purchase_order_draft(ctx.tenant_id, data, requested_by=ctx.user.id)


@router.get("/purchase-orders", response_model=List[PurchaseOrderResponse], summary="List purchase orders")
async def list_purchase_orders(
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=100),
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po")),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.list_purchase_orders(ctx.tenant_id, status=status, limit=limit)


@router.get("/purchase-orders/{purchase_order_id}", response_model=PurchaseOrderResponse, summary="Get purchase order details")
async def get_purchase_order(
    purchase_order_id: str,
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po")),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    po = await service.repo.get_purchase_order(purchase_order_id, ctx.tenant_id)
    if not po:
        from app.core.exceptions import EntityNotFoundException
        raise EntityNotFoundException("Purchase Order", purchase_order_id)
    return PurchaseOrderResponse.model_validate(po)


@router.post("/purchase-orders/{purchase_order_id}/approve", response_model=PurchaseOrderResponse, summary="Approve purchase order (Owner/Admin)")
async def approve_purchase_order(
    purchase_order_id: str,
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.approve_purchase_order(ctx.tenant_id, purchase_order_id, approved_by=ctx.user.id)


@router.post("/purchase-orders/{purchase_order_id}/reject", response_model=PurchaseOrderResponse, summary="Reject purchase order (Owner/Admin)")
async def reject_purchase_order(
    purchase_order_id: str,
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.reject_purchase_order(ctx.tenant_id, purchase_order_id)


@router.post("/purchase-orders/{purchase_order_id}/receive", response_model=PurchaseOrderResponse, summary="Receive goods and update inventory")
async def receive_purchase_order(
    purchase_order_id: str,
    ctx: TenantContext = Depends(require_plan_feature("suppliers_po", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = SupplierService(db)
    return await service.receive_purchase_order(ctx.tenant_id, purchase_order_id, received_by=ctx.user.id)
