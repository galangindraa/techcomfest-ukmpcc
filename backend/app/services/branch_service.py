import uuid
from decimal import Decimal
from typing import Dict, Optional

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.attendance import Attendance
from app.models.branch import Branch
from app.models.branch_stock import BranchStock
from app.models.customer_order import CustomerOrder
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.tenant import Tenant
from app.models.transaction import Transaction


async def ensure_main_branch(db: AsyncSession, tenant: Tenant) -> Branch:
    """
    Guarantees every tenant has a permanent 'Cabang Utama (Pusat)' (`is_main=True`)
    and backfills any legacy unbranched records + initial per-branch stocks into it.
    """
    main_branch = await db.scalar(
        select(Branch).where(
            Branch.tenant_id == tenant.id,
            Branch.is_main.is_(True),
        )
    )
    if main_branch:
        return main_branch

    # Default name for the main branch (editable by owner in /pos/cabang)
    base_name = "Cabang Utama"
    existing_same = await db.scalar(
        select(Branch).where(Branch.tenant_id == tenant.id, Branch.name == base_name)
    )
    if existing_same:
        existing_same.is_main = True
        existing_same.is_active = True
        main_branch = existing_same
    else:
        main_branch = Branch(
            id=str(uuid.uuid4()),
            tenant_id=tenant.id,
            name=base_name,
            code="PUSAT",
            address=tenant.business_address,
            phone_number=tenant.store_whatsapp,
            is_main=True,
            is_active=True,
        )
        db.add(main_branch)
    await db.flush()

    # Backfill all legacy rows with branch_id IS NULL into the main branch
    await db.execute(
        update(Transaction)
        .where(Transaction.tenant_id == tenant.id, Transaction.branch_id.is_(None))
        .values(branch_id=main_branch.id)
    )
    await db.execute(
        update(Attendance)
        .where(Attendance.tenant_id == tenant.id, Attendance.branch_id.is_(None))
        .values(branch_id=main_branch.id)
    )
    await db.execute(
        update(CustomerOrder)
        .where(CustomerOrder.tenant_id == tenant.id, CustomerOrder.branch_id.is_(None))
        .values(branch_id=main_branch.id)
    )
    await db.execute(
        update(InventoryMovement)
        .where(InventoryMovement.tenant_id == tenant.id, InventoryMovement.branch_id.is_(None))
        .values(branch_id=main_branch.id)
    )

    # Seed main branch stocks from current Product.current_stock so no existing stock is lost
    products = list((await db.scalars(select(Product).where(Product.tenant_id == tenant.id))).all())
    existing_stock_pids = set(
        (
            await db.scalars(
                select(BranchStock.product_id).where(BranchStock.branch_id == main_branch.id)
            )
        ).all()
    )
    for prod in products:
        if prod.id not in existing_stock_pids:
            db.add(
                BranchStock(
                    id=str(uuid.uuid4()),
                    tenant_id=tenant.id,
                    branch_id=main_branch.id,
                    product_id=prod.id,
                    current_stock=prod.current_stock or Decimal("0.000"),
                )
            )
    await db.flush()
    return main_branch


async def get_main_branch_id(db: AsyncSession, tenant_id: str) -> Optional[str]:
    bid = await db.scalar(
        select(Branch.id).where(Branch.tenant_id == tenant_id, Branch.is_main.is_(True))
    )
    if bid:
        return bid
    tenant = await db.get(Tenant, tenant_id)
    if not tenant:
        return None
    main = await ensure_main_branch(db, tenant)
    return main.id


async def get_branch_stock_map(
    db: AsyncSession,
    tenant_id: str,
    branch_id: str,
) -> Dict[str, Decimal]:
    rows = (
        await db.execute(
            select(BranchStock.product_id, BranchStock.current_stock).where(
                BranchStock.tenant_id == tenant_id,
                BranchStock.branch_id == branch_id,
            )
        )
    ).all()
    return {r.product_id: Decimal(str(r.current_stock or 0)) for r in rows}


async def get_or_create_branch_stock(
    db: AsyncSession,
    tenant_id: str,
    branch_id: str,
    product: Product,
) -> BranchStock:
    bs = await db.scalar(
        select(BranchStock)
        .where(
            BranchStock.tenant_id == tenant_id,
            BranchStock.branch_id == branch_id,
            BranchStock.product_id == product.id,
        )
        .with_for_update()
    )
    if bs:
        return bs

    # Check if this product has ANY branch_stock yet; if none and this is main branch, inherit product.current_stock
    has_any = await db.scalar(
        select(BranchStock.id).where(
            BranchStock.tenant_id == tenant_id,
            BranchStock.product_id == product.id,
        ).limit(1)
    )
    initial_qty = Decimal("0.000")
    if not has_any:
        is_main = await db.scalar(
            select(Branch.is_main).where(Branch.id == branch_id, Branch.tenant_id == tenant_id)
        )
        if is_main:
            initial_qty = product.current_stock or Decimal("0.000")

    bs = BranchStock(
        id=str(uuid.uuid4()),
        tenant_id=tenant_id,
        branch_id=branch_id,
        product_id=product.id,
        current_stock=initial_qty,
    )
    db.add(bs)
    await db.flush()
    return bs


async def sync_product_total_stock(
    db: AsyncSession,
    tenant_id: str,
    product: Product,
) -> Decimal:
    total = await db.scalar(
        select(func.coalesce(func.sum(BranchStock.current_stock), Decimal("0.000"))).where(
            BranchStock.tenant_id == tenant_id,
            BranchStock.product_id == product.id,
        )
    )
    total_dec = Decimal(str(total or 0))
    product.current_stock = total_dec
    await db.flush()
    return total_dec
