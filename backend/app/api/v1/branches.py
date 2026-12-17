import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context, require_role
from app.core.exceptions import EntityNotFoundException, ValidationException
from app.core.security import UserRole
from app.models.branch import Branch
from app.models.transaction import Transaction
from app.schemas.branch import BranchCreate, BranchResponse, BranchUpdate
from app.services.branch_service import ensure_main_branch
from app.services.subscription_service import get_tenant_entitlements

router = APIRouter(prefix="/branches", tags=["Branch Management"])


@router.get("", response_model=list[BranchResponse])
async def list_branches(ctx: TenantContext = Depends(get_tenant_context), db: AsyncSession = Depends(get_db)):
    await ensure_main_branch(db, ctx.tenant)
    rows = list(
        (
            await db.scalars(
                select(Branch)
                .where(Branch.tenant_id == ctx.tenant_id)
                .order_by(Branch.is_main.desc(), Branch.name.asc())
            )
        ).all()
    )
    stats_rows = (
        await db.execute(
            select(
                Transaction.branch_id,
                func.count(Transaction.id).label("tx_count"),
                func.coalesce(func.sum(Transaction.total_amount), 0).label("revenue"),
            )
            .where(
                Transaction.tenant_id == ctx.tenant_id,
                Transaction.transaction_type == "income",
                Transaction.branch_id.is_not(None),
            )
            .group_by(Transaction.branch_id)
        )
    ).all()
    stats_map = {
        r.branch_id: (int(r.tx_count or 0), float(r.revenue or 0))
        for r in stats_rows
    }

    result: list[BranchResponse] = []
    for b in rows:
        item = BranchResponse.model_validate(b)
        tx_count, rev = stats_map.get(b.id, (0, 0.0))
        item.transactions_count = tx_count
        item.total_revenue = rev
        result.append(item)
    return result


@router.post("", response_model=BranchResponse, status_code=status.HTTP_201_CREATED)
async def create_branch(data: BranchCreate, ctx: TenantContext = Depends(require_role(UserRole.ADMIN)), db: AsyncSession = Depends(get_db)):
    ent = await get_tenant_entitlements(db, ctx.tenant)
    max_branches = ent.get("max_branches")
    plan_label = ent.get("plan_name") or (ctx.tenant.subscription_plan or "free").title()
    if max_branches is not None:
        current_count = int(
            await db.scalar(
                select(func.count(Branch.id)).where(Branch.tenant_id == ctx.tenant_id)
            )
            or 0
        )
        if current_count >= max_branches:
            raise ValidationException(
                f"Paket langganan Anda ({plan_label}) mendukung maksimal {max_branches} cabang. Upgrade paket untuk menambah cabang lagi."
            )

    name = data.name.strip()
    exists = await db.scalar(select(Branch.id).where(Branch.tenant_id == ctx.tenant_id, Branch.name == name))
    if exists:
        raise ValidationException("Nama cabang sudah digunakan pada bisnis ini.")
    branch = Branch(
        id=str(uuid.uuid4()),
        tenant_id=ctx.tenant_id,
        name=name,
        code=data.code.strip() if data.code else None,
        address=data.address,
        postal_code=data.postal_code.strip() if data.postal_code else None,
        latitude=data.latitude,
        longitude=data.longitude,
        phone_number=data.phone_number,
    )
    db.add(branch)
    await db.flush()
    return branch


@router.patch("/{branch_id}", response_model=BranchResponse)
async def update_branch(branch_id: str, data: BranchUpdate, ctx: TenantContext = Depends(require_role(UserRole.ADMIN)), db: AsyncSession = Depends(get_db)):
    branch = await db.scalar(select(Branch).where(Branch.id == branch_id, Branch.tenant_id == ctx.tenant_id).with_for_update())
    if not branch:
        raise EntityNotFoundException("Cabang", branch_id)
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes:
        changes["name"] = changes["name"].strip()
        duplicate = await db.scalar(select(Branch.id).where(Branch.tenant_id == ctx.tenant_id, Branch.name == changes["name"], Branch.id != branch_id))
        if duplicate:
            raise ValidationException("Nama cabang sudah digunakan pada bisnis ini.")
    if "code" in changes and changes["code"]:
        changes["code"] = changes["code"].strip()
    for key, value in changes.items():
        setattr(branch, key, value)
    await db.flush()
    return branch


@router.get("/{branch_id}", response_model=BranchResponse)
async def get_branch(
    branch_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    branch = await db.scalar(
        select(Branch).where(Branch.id == branch_id, Branch.tenant_id == ctx.tenant_id)
    )
    if not branch:
        raise EntityNotFoundException("Cabang", branch_id)
    return branch


@router.delete("/{branch_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_branch(
    branch_id: str,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    branch = await db.scalar(
        select(Branch).where(Branch.id == branch_id, Branch.tenant_id == ctx.tenant_id).with_for_update()
    )
    if not branch:
        raise EntityNotFoundException("Cabang", branch_id)
    if branch.is_main:
        raise ValidationException("Cabang Utama (Pusat) tidak dapat dihapus.")
    await db.delete(branch)
    await db.flush()

