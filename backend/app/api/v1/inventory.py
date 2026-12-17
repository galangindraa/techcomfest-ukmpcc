from decimal import Decimal
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context, require_role
from app.core.security import UserRole
from app.schemas.inventory import (
    InventoryMovementResponse,
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    RecipeCreate,
    RecipeResponse,
    StockAdjustmentRequest,
    StockAlertResponse,
    StockDepletionPrediction,
)
from app.services.inventory_service import InventoryService

router = APIRouter(prefix="/inventory", tags=["Inventory Management"])


@router.get("", response_model=List[ProductResponse], summary="List inventory products")
async def list_products(
    category: Optional[str] = Query(None),
    product_type: Optional[str] = Query(None),
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.list_products(ctx.tenant_id, category, product_type, branch_id=ctx.branch_id)


@router.post("", response_model=ProductResponse, status_code=status.HTTP_201_CREATED, summary="Create a new product")
async def create_product(
    data: ProductCreate,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.create_product(ctx.tenant_id, data, branch_id=ctx.branch_id)


@router.get("/alerts", response_model=List[StockAlertResponse], summary="Get low stock alerts")
async def get_stock_alerts(
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.check_stock_alerts(ctx.tenant_id)


@router.get("/predictions", response_model=List[StockDepletionPrediction], summary="Predict stock depletion and restock needs")
async def get_stock_predictions(
    days_ahead: int = Query(7, ge=1, le=90, description="Forecast window in days"),
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.predict_depletion(ctx.tenant_id, days_ahead)


@router.get("/{product_id}", response_model=ProductResponse, summary="Get product details")
async def get_product(
    product_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.get_product(product_id, ctx.tenant_id, branch_id=ctx.branch_id)


@router.put("/{product_id}", response_model=ProductResponse, summary="Update product details")
async def update_product(
    product_id: str,
    data: ProductUpdate,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.update_product(product_id, ctx.tenant_id, data)


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete (archive) a product")
async def delete_product(
    product_id: str,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    await service.delete_product(product_id, ctx.tenant_id)
    return None


@router.post("/{product_id}/add", response_model=InventoryMovementResponse, summary="Add stock to product")
async def add_stock(
    product_id: str,
    data: StockAdjustmentRequest,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.add_stock(
        product_id=product_id,
        tenant_id=ctx.tenant_id,
        quantity=data.quantity,
        user_id=ctx.user.id,
        notes=data.notes,
        movement_type="MANUAL_IN",
        reference_type=data.reference_type,
        reference_id=data.reference_id,
        branch_id=ctx.branch_id,
    )


@router.post("/{product_id}/reduce", response_model=InventoryMovementResponse, summary="Reduce stock from product")
async def reduce_stock(
    product_id: str,
    data: StockAdjustmentRequest,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.reduce_stock(
        product_id=product_id,
        tenant_id=ctx.tenant_id,
        quantity=data.quantity,
        user_id=ctx.user.id,
        notes=data.notes,
        movement_type="MANUAL_OUT",
        reference_type=data.reference_type,
        reference_id=data.reference_id,
        branch_id=ctx.branch_id,
    )


@router.post("/{product_id}/adjust", response_model=InventoryMovementResponse, summary="Stock opname count adjustment")
async def adjust_stock(
    product_id: str,
    data: StockAdjustmentRequest,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.adjust_stock(
        product_id=product_id,
        tenant_id=ctx.tenant_id,
        target_quantity=data.quantity,
        user_id=ctx.user.id,
        notes=data.notes,
        branch_id=ctx.branch_id,
    )


@router.get("/{product_id}/history", response_model=List[InventoryMovementResponse], summary="Get inventory audit history")
async def get_product_movements(
    product_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.list_movements(ctx.tenant_id, product_id, branch_id=ctx.branch_id)


@router.get("/{product_id}/recipe", response_model=Optional[RecipeResponse], summary="Get recipe composition for a product")
async def get_recipe(
    product_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.get_recipe(product_id, ctx.tenant_id)


@router.post("/{product_id}/recipe", response_model=RecipeResponse, status_code=status.HTTP_201_CREATED, summary="Create recipe composition")
async def create_recipe(
    product_id: str,
    data: RecipeCreate,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = InventoryService(db)
    return await service.create_recipe(product_id, ctx.tenant_id, data)
