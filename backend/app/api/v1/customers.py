from decimal import Decimal
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, require_role
from app.core.exceptions import EntityNotFoundException
from app.core.security import UserRole
from app.models.store_customer import StoreCustomer
from app.schemas.customer import StoreCustomerCreate, StoreCustomerResponse, StoreCustomerUpdate

router = APIRouter(prefix="/customers", tags=["Store Customers & Members"])


@router.post("", response_model=StoreCustomerResponse, status_code=status.HTTP_201_CREATED)
async def create_store_customer(
    data: StoreCustomerCreate,
    ctx: TenantContext = Depends(require_role(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """Register a new customer/member for the tenant."""
    clean_phone = data.phone_number.strip().replace(" ", "").replace("-", "")
    existing = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.tenant_id == ctx.tenant_id,
            StoreCustomer.phone_number == clean_phone,
        )
    )
    if existing:
        return existing

    customer = StoreCustomer(
        tenant_id=ctx.tenant_id,
        name=data.name.strip(),
        phone_number=clean_phone,
        email=data.email.strip() if data.email else None,
        membership_tier="Silver Member",
        points=100,
        total_orders=0,
        total_spent=Decimal("0.00"),
        is_active=True,
    )
    db.add(customer)
    await db.commit()
    await db.refresh(customer)
    return customer


@router.get("", response_model=List[StoreCustomerResponse])
async def list_store_customers(
    ctx: TenantContext = Depends(require_role(UserRole.CASHIER)),
    search: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """List all registered buyers/customers for the current tenant."""
    stmt = select(StoreCustomer).where(StoreCustomer.tenant_id == ctx.tenant_id)
    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                StoreCustomer.name.ilike(term),
                StoreCustomer.phone_number.ilike(term),
            )
        )
    stmt = stmt.order_by(StoreCustomer.total_spent.desc(), StoreCustomer.created_at.desc())
    rows = await db.scalars(stmt)
    return list(rows.all())


@router.get("/{customer_id}", response_model=StoreCustomerResponse)
async def get_store_customer(
    customer_id: str,
    ctx: TenantContext = Depends(require_role(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """Get customer details."""
    customer = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.id == customer_id,
            StoreCustomer.tenant_id == ctx.tenant_id,
        )
    )
    if not customer:
        raise EntityNotFoundException("Pelanggan", customer_id)
    return customer


@router.patch("/{customer_id}", response_model=StoreCustomerResponse)
async def update_store_customer(
    customer_id: str,
    data: StoreCustomerUpdate,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Update customer points or tier."""
    customer = await db.scalar(
        select(StoreCustomer).where(
            StoreCustomer.id == customer_id,
            StoreCustomer.tenant_id == ctx.tenant_id,
        )
    )
    if not customer:
        raise EntityNotFoundException("Pelanggan", customer_id)

    update_dict = data.model_dump(exclude_unset=True)
    for field, val in update_dict.items():
        setattr(customer, field, val)

    await db.commit()
    await db.refresh(customer)
    return customer
