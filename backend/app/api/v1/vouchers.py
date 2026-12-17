from datetime import datetime, timedelta, timezone
from decimal import Decimal
import re
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, require_plan_feature
from app.core.exceptions import EntityNotFoundException, ValidationException
from app.core.security import UserRole
from app.models.product import Product
from app.models.tenant_voucher import TenantVoucher
from app.models.transaction import Transaction, TransactionItem
from app.schemas.voucher import VoucherCreate, VoucherResponse, VoucherUpdate
from app.utils.calendar_id import get_upcoming_demand_context

router = APIRouter(prefix="/vouchers", tags=["Vouchers & Promotions"])


@router.get("/recommendations", summary="Generate dynamic discount voucher recommendations from sales data")
async def get_dynamic_discount_recommendations(
    ctx: TenantContext = Depends(require_plan_feature("vouchers_promo", UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """
    Dynamic Discount Engine: analyzes the last 30 days of tenant sales, average order value,
    slow-moving menu items, and upcoming calendar demand to suggest ready-to-activate vouchers.
    """
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=30)

    existing_codes = set(
        (
            await db.scalars(
                select(TenantVoucher.code).where(TenantVoucher.tenant_id == ctx.tenant_id)
            )
        ).all()
    )

    tx_rows = (
        await db.scalars(
            select(Transaction).where(
                Transaction.tenant_id == ctx.tenant_id,
                Transaction.transaction_type == "income",
                Transaction.created_at >= since,
            )
        )
    ).all()

    total_tx = len(tx_rows)
    avg_order = (
        sum(float(t.total_amount or 0) for t in tx_rows) / total_tx
        if total_tx > 0
        else 35000.0
    )

    # Identify quiet hours (WIB = UTC+7)
    hour_counts: Dict[int, int] = {}
    for t in tx_rows:
        if t.created_at:
            wib_hour = (t.created_at.hour + 7) % 24
            hour_counts[wib_hour] = hour_counts.get(wib_hour, 0) + 1
    quiet_hour = min(
        range(13, 17),
        key=lambda h: hour_counts.get(h, 0),
    )

    # Identify slow-moving finished goods / retail menu items
    sold_rows = (
        await db.execute(
            select(TransactionItem.product_id, func.coalesce(func.sum(TransactionItem.quantity), 0))
            .join(Transaction, Transaction.id == TransactionItem.transaction_id)
            .where(
                Transaction.tenant_id == ctx.tenant_id,
                Transaction.transaction_type == "income",
                Transaction.created_at >= since,
                TransactionItem.product_id.is_not(None),
            )
            .group_by(TransactionItem.product_id)
        )
    ).all()
    sold_map = {row[0]: float(row[1] or 0) for row in sold_rows}

    saleable_products = (
        await db.scalars(
            select(Product).where(
                Product.tenant_id == ctx.tenant_id,
                Product.is_active.is_(True),
                Product.product_type.in_(["finished_good", "finished_goods", "retail"]),
            )
        )
    ).all()
    slow_product = None
    if saleable_products:
        slow_product = min(saleable_products, key=lambda p: sold_map.get(p.id, 0.0))

    demand_ctx = get_upcoming_demand_context(days_ahead=7)
    recommendations: List[Dict[str, Any]] = []

    # 1. Basket-size booster based on real AOV
    target_min = max(25000, int(round((avg_order * 1.25) / 5000.0) * 5000))
    basket_code = "UPSELL10" if "UPSELL10" not in existing_codes else f"UPSELL{int(target_min // 1000)}"
    recommendations.append(
        {
            "strategy": "Tingkatkan Nilai Keranjang (AOV)",
            "reason": (
                f"Rata-rata transaksi 30 hari terakhir Rp{int(avg_order):,} ({total_tx} transaksi). "
                f"Min. belanja Rp{target_min:,} mendorong pelanggan menambah 1 menu pendamping."
            ).replace(",", "."),
            "code": basket_code,
            "title": "Hemat 10% Belanja Lebih Banyak",
            "description": f"Diskon 10% untuk transaksi minimal Rp{target_min:,}".replace(",", "."),
            "discount_type": "PERCENT",
            "discount_value": 10,
            "min_order": target_min,
            "max_discount": 20000,
            "usage_limit": 50,
            "already_exists": basket_code in existing_codes,
        }
    )

    # 2. Slow-moving menu promotion
    if slow_product:
        clean_slug = re.sub(r"[^A-Z0-9]", "", slow_product.name.upper())[:6] or "MENU"
        slow_code = f"COBA{clean_slug}"
        sold_qty = int(sold_map.get(slow_product.id, 0))
        recommendations.append(
            {
                "strategy": "Dorong Menu Slow-Moving",
                "reason": (
                    f"Menu '{slow_product.name}' baru terjual {sold_qty}x dalam 30 hari terakhir. "
                    f"Potongan 15% membantu perputaran bahan baku."
                ),
                "code": slow_code,
                "title": f"Promo Spesial {slow_product.name}",
                "description": f"Diskon 15% untuk pembelian termasuk {slow_product.name}",
                "discount_type": "PERCENT",
                "discount_value": 15,
                "min_order": max(15000, int(float(slow_product.selling_price or 15000))),
                "max_discount": 15000,
                "usage_limit": 30,
                "already_exists": slow_code in existing_codes,
            }
        )

    # 3. Off-peak happy hour / calendar demand promo
    happy_code = f"SANTAI{quiet_hour:02d}"
    recommendations.append(
        {
            "strategy": "Promo Jam Sepi (Happy Hour)",
            "reason": (
                f"Jam {quiet_hour:02d}:00–{quiet_hour + 2:02d}:00 WIB tercatat paling sepi dalam 30 hari terakhir. "
                f"Konteks 7 hari ke depan: {demand_ctx['note']}."
            ),
            "code": happy_code,
            "title": f"Happy Hour {quiet_hour:02d}:00-{quiet_hour + 2:02d}:00",
            "description": f"Potongan Rp5.000 khusus pesanan di jam {quiet_hour:02d}:00-{quiet_hour + 2:02d}:00 WIB",
            "discount_type": "FIXED",
            "discount_value": 5000,
            "min_order": 25000,
            "max_discount": 5000,
            "usage_limit": 40,
            "already_exists": happy_code in existing_codes,
        }
    )

    return {
        "analyzed_transactions": total_tx,
        "average_order_value": round(avg_order, 0),
        "calendar_context": demand_ctx["note"],
        "recommendations": recommendations,
    }


@router.get("", response_model=List[VoucherResponse])
async def list_vouchers(
    ctx: TenantContext = Depends(require_plan_feature("vouchers_promo", UserRole.CASHIER)),
    is_active: Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """List all vouchers for the current tenant."""
    stmt = select(TenantVoucher).where(TenantVoucher.tenant_id == ctx.tenant_id)
    if is_active is not None:
        stmt = stmt.where(TenantVoucher.is_active.is_(is_active))
    stmt = stmt.order_by(TenantVoucher.created_at.desc())
    rows = await db.scalars(stmt)
    return list(rows.all())


@router.post("", response_model=VoucherResponse, status_code=status.HTTP_201_CREATED)
async def create_voucher(
    data: VoucherCreate,
    ctx: TenantContext = Depends(require_plan_feature("vouchers_promo", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Create a new promotional voucher for the current tenant."""
    code_upper = data.code.strip().upper()
    existing = await db.scalar(
        select(TenantVoucher).where(
            TenantVoucher.tenant_id == ctx.tenant_id,
            TenantVoucher.code == code_upper,
        )
    )
    if existing:
        raise ValidationException(f"Kode voucher '{code_upper}' sudah digunakan di toko ini.")

    voucher = TenantVoucher(
        tenant_id=ctx.tenant_id,
        code=code_upper,
        title=data.title.strip(),
        description=data.description.strip() if data.description else None,
        discount_type=data.discount_type.upper(),
        discount_value=data.discount_value,
        min_order=data.min_order,
        max_discount=data.max_discount,
        usage_limit=data.usage_limit,
        is_active=data.is_active,
        expires_at=data.expires_at,
    )
    db.add(voucher)
    await db.commit()
    await db.refresh(voucher)
    return voucher


@router.get("/{voucher_id}", response_model=VoucherResponse)
async def get_voucher(
    voucher_id: str,
    ctx: TenantContext = Depends(require_plan_feature("vouchers_promo", UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """Get voucher details by ID."""
    voucher = await db.scalar(
        select(TenantVoucher).where(
            TenantVoucher.id == voucher_id,
            TenantVoucher.tenant_id == ctx.tenant_id,
        )
    )
    if not voucher:
        raise EntityNotFoundException("Voucher", voucher_id)
    return voucher


@router.patch("/{voucher_id}", response_model=VoucherResponse)
async def update_voucher(
    voucher_id: str,
    data: VoucherUpdate,
    ctx: TenantContext = Depends(require_plan_feature("vouchers_promo", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Update voucher details."""
    voucher = await db.scalar(
        select(TenantVoucher).where(
            TenantVoucher.id == voucher_id,
            TenantVoucher.tenant_id == ctx.tenant_id,
        )
    )
    if not voucher:
        raise EntityNotFoundException("Voucher", voucher_id)

    update_dict = data.model_dump(exclude_unset=True)
    if "discount_type" in update_dict and update_dict["discount_type"]:
        update_dict["discount_type"] = update_dict["discount_type"].upper()

    for field, val in update_dict.items():
        setattr(voucher, field, val)

    await db.commit()
    await db.refresh(voucher)
    return voucher


@router.post("/{voucher_id}/toggle", response_model=VoucherResponse)
async def toggle_voucher_status(
    voucher_id: str,
    ctx: TenantContext = Depends(require_plan_feature("vouchers_promo", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Toggle voucher active status on or off."""
    voucher = await db.scalar(
        select(TenantVoucher).where(
            TenantVoucher.id == voucher_id,
            TenantVoucher.tenant_id == ctx.tenant_id,
        )
    )
    if not voucher:
        raise EntityNotFoundException("Voucher", voucher_id)

    voucher.is_active = not voucher.is_active
    await db.commit()
    await db.refresh(voucher)
    return voucher


@router.delete("/{voucher_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_voucher(
    voucher_id: str,
    ctx: TenantContext = Depends(require_plan_feature("vouchers_promo", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    """Delete a voucher."""
    voucher = await db.scalar(
        select(TenantVoucher).where(
            TenantVoucher.id == voucher_id,
            TenantVoucher.tenant_id == ctx.tenant_id,
        )
    )
    if not voucher:
        raise EntityNotFoundException("Voucher", voucher_id)

    await db.delete(voucher)
    await db.commit()
    return None
