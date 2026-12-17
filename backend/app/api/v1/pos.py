import hashlib
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional, Tuple

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import (
    TenantContext,
    get_db,
    get_tenant_context,
    require_paid_subscription,
    require_role,
)
from app.config import get_settings
from app.core.exceptions import EntityNotFoundException, ValidationException
from app.core.security import UserRole
from app.models.customer_order import CustomerOrder, CustomerOrderItem
from app.models.payment_gateway import MidtransPayment, TenantPaymentGateway
from app.models.product import Product
from app.models.store_customer import StoreCustomer
from app.models.tenant_voucher import CustomerVoucherUsage, TenantVoucher
from app.schemas.finance import TransactionCreate, TransactionItemCreate
from app.schemas.pos import (
    POSCheckoutRequest,
    POSCheckoutResponse,
    POSCoreApiChargeResponse,
    POSPaymentGatewayStatus,
    POSProductItem,
    POSReceiptItem,
    POSSnapPaymentRequest,
    POSSnapPaymentResponse,
    POSVerifyPaymentRequest,
)
from app.services.finance_service import FinanceService
from app.services.midtrans_payment_service import MidtransPaymentService
from app.utils.units import convert_quantity

router = APIRouter(prefix="/pos", tags=["Point of Sale (POS)"])
POINT_VALUE_IDR = Decimal("100")


@router.get("/products", response_model=List[POSProductItem], summary="Get product catalog for POS terminal")
async def get_pos_products(
    ctx: TenantContext = Depends(require_paid_subscription()),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves all active finished goods, retail items, and services ready for POS sale with real stock & recipe availability."""
    all_rows = await db.scalars(
        select(Product)
        .where(Product.tenant_id == ctx.tenant_id, Product.is_active.is_(True))
        .order_by(Product.name.asc())
    )
    all_products = all_rows.all()
    if ctx.branch_id:
        from app.services.branch_service import get_branch_stock_map
        branch_map = await get_branch_stock_map(db, ctx.tenant_id, ctx.branch_id)
        stock_map = {p.id: branch_map.get(p.id, Decimal("0.000")) for p in all_products}
    else:
        stock_map = {p.id: p.current_stock for p in all_products}

    saleable_products = [
        p for p in all_products
        if p.product_type in ["finished_good", "finished_goods", "retail", "service"]
    ]

    results = []
    for p in saleable_products:
        effective_stock = stock_map.get(p.id, Decimal("0.000"))
        has_recipe = bool(p.recipes)
        max_producible = 0
        if p.product_type == "service":
            is_avail = True
            max_producible = 999
        elif has_recipe:
            recipe = p.recipes[0]
            if recipe.items:
                portion_limits = []
                for item in recipe.items:
                    avail_stock = stock_map.get(item.ingredient_id, Decimal("0"))
                    ingredient_obj = next((x for x in all_products if x.id == item.ingredient_id), None)
                    ingredient_unit = ingredient_obj.unit if ingredient_obj else item.unit
                    converted_stock = convert_quantity(avail_stock, ingredient_unit, item.unit)
                    if item.quantity_required > Decimal("0"):
                        portions = int(converted_stock // item.quantity_required)
                        portion_limits.append(max(0, portions))
                    else:
                        portion_limits.append(0)
                max_producible = min(portion_limits) if portion_limits else 0
            else:
                max_producible = max(0, int(effective_stock))
            is_avail = max_producible > 0
        else:
            max_producible = max(0, int(effective_stock))
            is_avail = max_producible > 0

        results.append(
            POSProductItem(
                id=p.id,
                name=p.name,
                sku=p.sku,
                category=p.category,
                product_type=p.product_type,
                unit=p.unit,
                selling_price=p.selling_price,
                current_stock=effective_stock,
                has_recipe=has_recipe,
                is_available=is_avail,
                max_producible=max_producible,
                image_url=p.image_url,
            )
        )
    return results


async def _resolve_and_apply_pos_points(
    db: AsyncSession,
    tenant_id: str,
    total: Decimal,
    redeem_points: int,
    customer_id: Optional[str] = None,
    customer_phone: Optional[str] = None,
    min_payable: Decimal = Decimal("0.00"),
    deduct: bool = True,
) -> Tuple[int, Decimal]:
    """
    Validates and optionally deducts loyalty points for a POS sale (1 poin = Rp 100).
    Returns (points_used, points_discount_idr).
    """
    if not redeem_points or redeem_points <= 0:
        return 0, Decimal("0.00")

    clean_phone = customer_phone.strip().replace(" ", "").replace("-", "") if customer_phone else None
    customer: Optional[StoreCustomer] = None
    if customer_id:
        stmt = select(StoreCustomer).where(
            StoreCustomer.id == customer_id,
            StoreCustomer.tenant_id == tenant_id,
        )
        customer = await db.scalar(stmt.with_for_update() if deduct else stmt)
    if not customer and clean_phone:
        stmt = select(StoreCustomer).where(
            StoreCustomer.phone_number == clean_phone,
            StoreCustomer.tenant_id == tenant_id,
        )
        customer = await db.scalar(stmt.with_for_update() if deduct else stmt)

    if not customer:
        raise ValidationException("Pilih atau hubungkan member terlebih dahulu untuk menukarkan poin.")
    if customer.points <= 0:
        raise ValidationException("Saldo poin member tidak mencukupi untuk ditukarkan.")

    max_disc = max(Decimal("0.00"), total - min_payable)
    max_pts = int(max_disc // POINT_VALUE_IDR)
    pts_used = min(int(redeem_points), int(customer.points), max_pts)
    if pts_used <= 0:
        return 0, Decimal("0.00")

    pts_disc = (Decimal(pts_used) * POINT_VALUE_IDR).quantize(Decimal("0.01"))
    if deduct:
        customer.points -= pts_used
        await db.flush()
    return pts_used, pts_disc


async def _award_customer_points(
    db: AsyncSession,
    tenant_id: str,
    total: Decimal,
    customer_id: Optional[str] = None,
    customer_phone: Optional[str] = None,
    customer_name: Optional[str] = None,
) -> Tuple[Optional[int], Optional[int], Optional[str]]:
    """
    Awards loyalty points to the member:
    - 1 point for every Rp 1.000 spent.
    - If customer_id or customer_phone is provided, looks up or creates StoreCustomer.
    - Updates points, total_orders, total_spent.
    Returns (points_earned, customer_total_points, customer_phone_used).
    """
    clean_phone = customer_phone.strip().replace(" ", "").replace("-", "") if customer_phone else None
    customer: Optional[StoreCustomer] = None

    if customer_id:
        customer = await db.scalar(
            select(StoreCustomer).where(
                StoreCustomer.id == customer_id,
                StoreCustomer.tenant_id == tenant_id,
            )
        )

    if not customer and clean_phone:
        customer = await db.scalar(
            select(StoreCustomer).where(
                StoreCustomer.phone_number == clean_phone,
                StoreCustomer.tenant_id == tenant_id,
            )
        )

    # Auto-register member if phone number provided and not registered yet
    if not customer and clean_phone and len(clean_phone) >= 8:
        resolved_name = (
            customer_name.strip()
            if customer_name and customer_name != "Pelanggan Walk-in"
            else f"Member {clean_phone[-4:]}"
        )
        customer = StoreCustomer(
            tenant_id=tenant_id,
            name=resolved_name,
            phone_number=clean_phone,
            membership_tier="MEMBER_REGULER",
            points=100,
            total_orders=0,
            total_spent=Decimal("0.00"),
            is_active=True,
        )
        db.add(customer)
        await db.flush()

    if customer:
        points_earned = int(total // 1000) if total >= Decimal("1000.00") else 0
        customer.points += points_earned
        customer.total_orders += 1
        customer.total_spent += total

        if customer.total_spent >= Decimal("1000000"):
            customer.membership_tier = "PLATINUM_MEMBER"
        elif customer.total_spent >= Decimal("500000"):
            customer.membership_tier = "GOLD_MEMBER"
        elif customer.total_spent >= Decimal("200000"):
            customer.membership_tier = "SILVER_MEMBER"

        await db.flush()
        return points_earned, customer.points, customer.phone_number

    return None, None, None


async def _validate_and_prepare_pos_items(
    db: AsyncSession,
    tenant_id: str,
    items: list,
    branch_id: Optional[str] = None,
):
    """Validates cart items (including manual items and aggregated shared recipe ingredients, per-branch aware)."""
    branch_stock_map: Optional[dict[str, Decimal]] = None
    if branch_id:
        from app.services.branch_service import get_branch_stock_map
        branch_stock_map = await get_branch_stock_map(db, tenant_id, branch_id)
    total = Decimal("0.00")
    tx_items = []
    receipt_items = []
    item_details = []

    ingredient_needs: dict[str, dict] = {}
    direct_needs: dict[str, dict] = {}

    for idx, item in enumerate(items):
        if not item.product_id or not str(item.product_id).strip():
            manual_name = (item.name or item.notes or "").strip()
            if not manual_name:
                raise ValidationException("Nama item manual wajib diisi.")
            manual_price = Decimal(str(item.unit_price))
            subtotal = (item.quantity * manual_price).quantize(Decimal("0.01"))
            total += subtotal
            tx_items.append(
                TransactionItemCreate(
                    product_id=None,
                    item_name=manual_name,
                    quantity=item.quantity,
                    unit="pcs",
                    unit_price=manual_price,
                )
            )
            receipt_items.append(
                POSReceiptItem(
                    product_id=None,
                    product_name=manual_name,
                    quantity=item.quantity,
                    unit="pcs",
                    unit_price=manual_price,
                    subtotal=subtotal,
                    notes=item.notes,
                )
            )
            item_details.append({
                "id": f"manual-{idx + 1}",
                "price": int(manual_price),
                "quantity": int(item.quantity),
                "name": manual_name[:50],
            })
            continue

        prod = await db.scalar(
            select(Product).where(
                Product.id == item.product_id,
                Product.tenant_id == tenant_id,
                Product.is_active.is_(True),
            )
        )
        if not prod:
            raise EntityNotFoundException("Product", item.product_id)

        if prod.product_type != "service":
            if prod.recipes and prod.recipes[0].items:
                for r_item in prod.recipes[0].items:
                    ing = await db.scalar(
                        select(Product).where(
                            Product.id == r_item.ingredient_id,
                            Product.tenant_id == tenant_id,
                        )
                    )
                    needed_recipe_unit = r_item.quantity_required * item.quantity
                    if not ing:
                        raise ValidationException(
                            f"Bahan baku untuk menu '{prod.name}' tidak ditemukan di inventori."
                        )
                    needed_in_ing_unit = convert_quantity(needed_recipe_unit, r_item.unit, ing.unit)
                    entry = ingredient_needs.get(ing.id)
                    if entry is None:
                        ingredient_needs[ing.id] = {
                            "ing": ing,
                            "needed": needed_in_ing_unit,
                        }
                    else:
                        entry["needed"] += needed_in_ing_unit
            else:
                entry = direct_needs.get(prod.id)
                if entry is None:
                    direct_needs[prod.id] = {"prod": prod, "needed": item.quantity}
                else:
                    entry["needed"] += item.quantity

        authoritative_price = prod.selling_price
        subtotal = (item.quantity * authoritative_price).quantize(Decimal("0.01"))
        total += subtotal

        tx_items.append(
            TransactionItemCreate(
                product_id=prod.id,
                item_name=prod.name,
                quantity=item.quantity,
                unit=prod.unit,
                unit_price=authoritative_price,
            )
        )
        receipt_items.append(
            POSReceiptItem(
                product_id=prod.id,
                product_name=prod.name,
                quantity=item.quantity,
                unit=prod.unit,
                unit_price=authoritative_price,
                subtotal=subtotal,
                notes=item.notes,
            )
        )
        item_details.append({
            "id": prod.id,
            "price": int(authoritative_price),
            "quantity": int(item.quantity),
            "name": prod.name[:50],
        })

    for entry in ingredient_needs.values():
        ing = entry["ing"]
        needed = entry["needed"]
        avail = branch_stock_map.get(ing.id, Decimal("0.000")) if branch_stock_map is not None else ing.current_stock
        if avail < needed:
            raise ValidationException(
                f"Total kebutuhan bahan '{ing.name}' ({needed:.2f} {ing.unit}) melebihi sisa stok cabang ({avail} {ing.unit})."
            )

    for entry in direct_needs.values():
        prod = entry["prod"]
        needed = entry["needed"]
        avail = branch_stock_map.get(prod.id, Decimal("0.000")) if branch_stock_map is not None else prod.current_stock
        if avail < needed:
            raise ValidationException(
                f"Stok '{prod.name}' cabang ini tidak mencukupi. Sisa stok: {avail} {prod.unit}, diminta: {needed} {prod.unit}."
            )

    return total, tx_items, receipt_items, item_details


async def _resolve_and_apply_pos_voucher(
    db: AsyncSession,
    tenant_id: str,
    total: Decimal,
    voucher_code: Optional[str],
    customer_phone: Optional[str],
    min_payable: Decimal,
    apply_usage: bool,
) -> Tuple[Optional[str], Decimal]:
    if not voucher_code or not voucher_code.strip():
        return None, Decimal("0.00")

    code_upper = voucher_code.strip().upper()
    stmt = select(TenantVoucher).where(
        TenantVoucher.tenant_id == tenant_id,
        TenantVoucher.code == code_upper,
    )
    if apply_usage:
        stmt = stmt.with_for_update()
    v_rec = await db.scalar(stmt)

    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if not v_rec or not v_rec.is_active:
        raise ValidationException(f"Voucher {code_upper} tidak ditemukan atau tidak aktif.")
    if v_rec.expires_at and v_rec.expires_at < now_utc:
        raise ValidationException(f"Voucher {code_upper} sudah kedaluwarsa.")
    if v_rec.usage_limit is not None and v_rec.usage_count >= v_rec.usage_limit:
        raise ValidationException(f"Kuota voucher {code_upper} sudah habis.")
    if total < v_rec.min_order:
        raise ValidationException(
            f"Minimal belanja untuk voucher {code_upper} adalah Rp{v_rec.min_order:,.0f}."
        )

    if v_rec.discount_type.upper() == "PERCENT":
        discount = (total * v_rec.discount_value / Decimal("100")).quantize(Decimal("1"))
        if v_rec.max_discount is not None and discount > v_rec.max_discount:
            discount = v_rec.max_discount.quantize(Decimal("1"))
    else:
        discount = v_rec.discount_value.quantize(Decimal("1"))

    max_allowed = max(Decimal("0.00"), total - min_payable)
    discount = min(discount, max_allowed).quantize(Decimal("0.01"))

    if apply_usage:
        v_rec.usage_count += 1
        if customer_phone and customer_phone.strip() and customer_phone.strip() != "-":
            db.add(
                CustomerVoucherUsage(
                    tenant_id=tenant_id,
                    customer_phone=customer_phone.strip(),
                    voucher_id=v_rec.id,
                    voucher_code=code_upper,
                    discount_amount=discount,
                )
            )
    return code_upper, discount


@router.post("/checkout", response_model=POSCheckoutResponse, status_code=status.HTTP_201_CREATED, summary="Process POS Sale Checkout")
async def pos_checkout(
    data: POSCheckoutRequest,
    ctx: TenantContext = Depends(require_paid_subscription(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """
    Processes an in-store POS transaction:
    - Validates real stock and raw material availability against recipes
    - Calculates total, cash change (if cash)
    - Records financial income transaction
    - Automatically deducts inventory (recipes for beverages/food, direct stock for retail)
    - Returns structured receipt data for printing
    """
    total, tx_items, receipt_items, _ = await _validate_and_prepare_pos_items(
        db=db,
        tenant_id=ctx.tenant_id,
        items=data.items,
        branch_id=ctx.branch_id,
    )

    # Apply promo voucher if provided
    applied_voucher_code, voucher_discount = await _resolve_and_apply_pos_voucher(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        voucher_code=data.voucher_code,
        customer_phone=data.customer_phone,
        min_payable=Decimal("0.00"),
        apply_usage=True,
    )
    if voucher_discount > Decimal("0.00"):
        total = max(Decimal("0.00"), total - voucher_discount)

    # Apply loyalty points redemption if requested (1 poin = Rp 100)
    points_redeemed, points_discount = await _resolve_and_apply_pos_points(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        redeem_points=data.redeem_points,
        customer_id=data.customer_id,
        customer_phone=data.customer_phone,
        min_payable=Decimal("0.00"),
        deduct=True,
    )
    if points_discount > Decimal("0.00"):
        total = max(Decimal("0.00"), total - points_discount)

    # Calculate change if cash
    change_amount = None
    if data.payment_method.lower() == "cash":
        if data.cash_received is not None:
            if data.cash_received < total:
                raise ValidationException(
                    f"Nominal uang yang diterima (Rp{data.cash_received:,.0f}) kurang dari total belanja (Rp{total:,.0f})."
                )
            change_amount = data.cash_received - total

    # Record financial transaction (triggers automatic stock deduction)
    finance_svc = FinanceService(db)
    tx_desc = f"POS Kasir: {data.customer_name or 'Pelanggan Walk-in'}"
    if applied_voucher_code:
        tx_desc += f" [Voucher: {applied_voucher_code} (-Rp{voucher_discount:,.0f})]"
    if points_redeemed > 0:
        tx_desc += f" [Poin: -{points_redeemed} poin (-Rp{points_discount:,.0f})]"
    tx = await finance_svc.record_transaction(
        tenant_id=ctx.tenant_id,
        data=TransactionCreate(
            transaction_type="income",
            category="pos_sales",
            total_amount=total,
            transaction_date=datetime.now(timezone.utc).replace(tzinfo=None),
            payment_method=data.payment_method.lower(),
            description=tx_desc,
            source="pos",
            items=tx_items,
        ),
        user_id=ctx.user.id,
        trusted_total=total,
        branch_id=ctx.branch_id,
    )

    # Award loyalty points if member phone or ID is provided
    points_earned, customer_points, phone_used = await _award_customer_points(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        customer_id=data.customer_id,
        customer_phone=data.customer_phone,
        customer_name=data.customer_name,
    )

    # Record in customer_orders so POS order enters the active kitchen queue (KDS TV & POS queue)
    order_id = str(uuid.uuid4())
    pos_notes = data.notes or "Pesanan Kasir POS"
    if points_redeemed > 0:
        pos_notes = f"{pos_notes} [Poin: -{points_redeemed} poin (-Rp{points_discount:,.0f})]"
    pos_order = CustomerOrder(
        id=order_id,
        tenant_id=ctx.tenant_id,
        order_number=tx.transaction_number,
        access_token_hash=hashlib.sha256(tx.id.encode()).hexdigest(),
        customer_name=data.customer_name or "Pelanggan POS Kasir",
        customer_phone=phone_used or data.customer_phone or "-",
        notes=pos_notes,
        status="CONFIRMED",
        payment_status="PAID",
        total_amount=total,
        points_redeemed=points_redeemed,
        points_discount=points_discount,
        financial_transaction_id=tx.id,
    )
    db.add(pos_order)
    for it in receipt_items:
        db.add(
            CustomerOrderItem(
                id=str(uuid.uuid4()),
                order_id=order_id,
                product_id=it.product_id,
                product_name=it.product_name,
                quantity=it.quantity,
                unit=it.unit,
                unit_price=it.unit_price,
                subtotal=it.subtotal,
            )
        )
    await db.flush()

    msg = "Transaksi kasir berhasil disimpan."
    if points_redeemed and points_earned:
        msg = f"Transaksi berhasil. Tukar {points_redeemed} poin (-Rp{points_discount:,.0f}) & dapat +{points_earned} poin!"
    elif points_redeemed:
        msg = f"Transaksi berhasil. Tukar {points_redeemed} poin (-Rp{points_discount:,.0f})!"
    elif points_earned:
        msg = f"Transaksi tunai berhasil. Member memperoleh +{points_earned} poin loyalty!"

    return POSCheckoutResponse(
        transaction_id=tx.id,
        transaction_number=tx.transaction_number,
        transaction_date=tx.transaction_date.isoformat(),
        total_amount=total,
        cash_received=data.cash_received,
        change_amount=change_amount,
        payment_method=data.payment_method.lower(),
        customer_name=data.customer_name,
        customer_phone=phone_used or data.customer_phone,
        points_earned=points_earned,
        points_redeemed=points_redeemed,
        points_discount=points_discount,
        voucher_code=applied_voucher_code,
        voucher_discount=voucher_discount,
        customer_points=customer_points,
        cashier_name=ctx.user.name,
        items=receipt_items,
        message=msg,
    )


@router.get("/payment-gateway/status", response_model=POSPaymentGatewayStatus, summary="Check tenant Midtrans status for POS")
async def get_pos_payment_gateway_status(
    ctx: TenantContext = Depends(require_paid_subscription()),
    db: AsyncSession = Depends(get_db),
):
    gateway = await db.scalar(
        select(TenantPaymentGateway).where(
            TenantPaymentGateway.tenant_id == ctx.tenant_id,
            TenantPaymentGateway.provider == "midtrans",
            TenantPaymentGateway.is_active.is_(True),
            TenantPaymentGateway.connection_status == "CONNECTED",
        )
    )
    if not gateway:
        settings = get_settings()
        if all((settings.MIDTRANS_PLATFORM_MERCHANT_ID, settings.MIDTRANS_PLATFORM_CLIENT_KEY, settings.MIDTRANS_PLATFORM_SERVER_KEY)):
            return POSPaymentGatewayStatus(
                is_connected=True,
                provider="midtrans",
                environment=(settings.MIDTRANS_PLATFORM_ENVIRONMENT or "SANDBOX").upper(),
                merchant_id=settings.MIDTRANS_PLATFORM_MERCHANT_ID,
                client_key=settings.MIDTRANS_PLATFORM_CLIENT_KEY,
            )
        return POSPaymentGatewayStatus(is_connected=False)
    return POSPaymentGatewayStatus(
        is_connected=True,
        provider="midtrans",
        environment=gateway.environment,
        merchant_id=gateway.merchant_id,
        client_key=gateway.client_key,
    )


@router.post("/payment/snap", response_model=POSSnapPaymentResponse, summary="Generate Midtrans Snap token for POS QRIS / E-Wallet")
async def pos_create_snap_payment(
    data: POSSnapPaymentRequest,
    ctx: TenantContext = Depends(require_paid_subscription(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """
    Creates a Midtrans Snap transaction for QRIS or E-Wallet using the tenant's connected merchant account.
    Validates item availability against raw material recipes before generating the transaction.
    """
    total, _, _, item_details = await _validate_and_prepare_pos_items(
        db=db,
        tenant_id=ctx.tenant_id,
        items=data.items,
        branch_id=ctx.branch_id,
    )

    _, voucher_disc = await _resolve_and_apply_pos_voucher(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        voucher_code=data.voucher_code,
        customer_phone=data.customer_phone,
        min_payable=Decimal("1000.00"),
        apply_usage=False,
    )
    if voucher_disc > Decimal("0.00"):
        total = max(Decimal("1000.00"), total - voucher_disc)

    _, pts_disc = await _resolve_and_apply_pos_points(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        redeem_points=data.redeem_points,
        customer_id=data.customer_id,
        customer_phone=data.customer_phone,
        min_payable=Decimal("1000.00"),
        deduct=False,
    )
    if pts_disc > Decimal("0.00"):
        total = max(Decimal("1000.00"), total - pts_disc)

    if total <= 0 or total != total.to_integral_value():
        raise ValidationException("Total belanja harus berupa nominal Rupiah bulat yang lebih besar dari nol.")

    # Call MidtransPaymentService to create snap transaction using tenant's credentials
    midtrans_svc = MidtransPaymentService(db)
    payment = await midtrans_svc.create_snap_transaction(
        tenant_id=ctx.tenant_id,
        payment_type="POS_ORDER",
        amount=total,
        description=f"POS Kasir ({data.payment_method.upper()}): {data.customer_name or 'Pelanggan Walk-in'}",
        item_details=item_details,
        customer_details={"first_name": data.customer_name or "Pelanggan POS"},
    )

    return POSSnapPaymentResponse(
        payment_id=payment.id,
        order_id=payment.order_id,
        snap_token=payment.snap_token or "",
        client_key=payment.client_key_used,
        environment=payment.environment,
        total_amount=payment.amount,
    )


@router.post("/payment/core-qris", response_model=POSCoreApiChargeResponse, summary="Create seamless native Midtrans QRIS charge for POS Kasir")
@router.post("/checkout/core-qris", response_model=POSCoreApiChargeResponse, include_in_schema=False)
async def pos_create_core_qris_payment(
    data: POSSnapPaymentRequest,
    ctx: TenantContext = Depends(require_paid_subscription(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """
    Creates a native Midtrans Core API QRIS transaction for POS cashier.
    Generates a direct QR code image and raw QR string without any external Snap iframe or redirect.
    """
    total, _, _, item_details = await _validate_and_prepare_pos_items(
        db=db,
        tenant_id=ctx.tenant_id,
        items=data.items,
        branch_id=ctx.branch_id,
    )

    _, voucher_disc = await _resolve_and_apply_pos_voucher(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        voucher_code=data.voucher_code,
        customer_phone=data.customer_phone,
        min_payable=Decimal("1000.00"),
        apply_usage=False,
    )
    if voucher_disc > Decimal("0.00"):
        total = max(Decimal("1000.00"), total - voucher_disc)

    _, pts_disc = await _resolve_and_apply_pos_points(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        redeem_points=data.redeem_points,
        customer_id=data.customer_id,
        customer_phone=data.customer_phone,
        min_payable=Decimal("1000.00"),
        deduct=False,
    )
    if pts_disc > Decimal("0.00"):
        total = max(Decimal("1000.00"), total - pts_disc)

    if total <= 0 or total != total.to_integral_value():
        raise ValidationException("Total belanja harus berupa nominal Rupiah bulat yang lebih besar dari nol.")

    midtrans_svc = MidtransPaymentService(db)
    charge_result = await midtrans_svc.create_core_api_charge(
        tenant_id=ctx.tenant_id,
        payment_type="POS_ORDER",
        payment_method="qris",
        amount=total,
        description=f"POS Kasir QRIS: {data.customer_name or 'Pelanggan Walk-in'}",
        item_details=item_details,
        customer_details={"first_name": data.customer_name or "Pelanggan POS"},
    )

    return POSCoreApiChargeResponse(
        payment_id=charge_result["payment_id"],
        order_id=charge_result["order_id"],
        payment_type=charge_result["payment_type"],
        payment_method=charge_result["payment_method"],
        status=charge_result["status"],
        amount=Decimal(charge_result["amount"]),
        currency=charge_result["currency"],
        qr_code_url=charge_result.get("qr_code_url"),
        qr_string=charge_result.get("qr_string"),
        expiry_time=charge_result.get("expiry_time"),
    )


@router.get("/payment/{payment_id}/status", summary="Check live payment status from Midtrans")
@router.get("/checkout/{payment_id}/status", include_in_schema=False)
async def pos_check_payment_status(
    payment_id: str,
    ctx: TenantContext = Depends(require_paid_subscription(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.scalar(
        select(MidtransPayment)
        .where(
            MidtransPayment.id == payment_id,
            MidtransPayment.tenant_id == ctx.tenant_id,
        )
        .with_for_update()
    )
    if not payment:
        raise EntityNotFoundException("MidtransPayment", payment_id)

    midtrans_svc = MidtransPaymentService(db)
    payment = await midtrans_svc.get_transaction_status(payment)
    await db.commit()
    return {
        "payment_id": payment.id,
        "order_id": payment.order_id,
        "status": payment.status,
        "is_paid": payment.status == "SUCCESS",
    }


@router.post("/payment/verify", response_model=POSCheckoutResponse, summary="Verify Midtrans payment and complete POS sale")
@router.post("/checkout/verify", response_model=POSCheckoutResponse, include_in_schema=False)
async def pos_verify_payment(
    data: POSVerifyPaymentRequest,
    ctx: TenantContext = Depends(require_paid_subscription(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    """
    Verifies that the customer's QRIS / E-Wallet payment with Midtrans succeeded,
    then automatically records the financial income and deducts inventory.
    """
    payment = await db.scalar(
        select(MidtransPayment)
        .where(
            MidtransPayment.id == data.payment_id,
            MidtransPayment.tenant_id == ctx.tenant_id,
            MidtransPayment.payment_type == "POS_ORDER",
        )
        .with_for_update()
    )
    if not payment:
        raise EntityNotFoundException("MidtransPayment", data.payment_id)

    # Check live status from Midtrans
    midtrans_svc = MidtransPaymentService(db)
    payment = await midtrans_svc.get_transaction_status(payment)

    if payment.status != "SUCCESS":
        raise ValidationException(
            f"Pembayaran Midtrans belum selesai (Status: {payment.status}). Silakan selesaikan pembayaran QRIS / E-Wallet pada aplikasi atau coba beberapa saat lagi."
        )

    # If already linked to a transaction, return existing receipt (idempotent)
    if payment.business_reference_id:
        finance_svc = FinanceService(db)
        tx = await finance_svc.get_transaction(payment.business_reference_id, ctx.tenant_id)
        if tx:
            receipt_items = [
                POSReceiptItem(
                    product_id=it.product_id or "",
                    product_name=it.item_name,
                    quantity=it.quantity,
                    unit=it.unit or "pcs",
                    unit_price=it.unit_price,
                    subtotal=it.subtotal,
                    notes=None,
                )
                for it in tx.items
            ]
            return POSCheckoutResponse(
                transaction_id=tx.id,
                transaction_number=tx.transaction_number,
                transaction_date=tx.transaction_date.isoformat(),
                total_amount=tx.total_amount,
                cash_received=tx.total_amount,
                change_amount=Decimal("0.00"),
                payment_method=tx.payment_method,
                customer_name=data.customer_name,
                cashier_name=ctx.user.name,
                items=receipt_items,
                message="Pembayaran QRIS / E-Wallet berhasil dikonfirmasi.",
            )

    # Validate stock availability & prepare transaction items
    total, tx_items, receipt_items, _ = await _validate_and_prepare_pos_items(
        db=db,
        tenant_id=ctx.tenant_id,
        items=data.items,
        branch_id=ctx.branch_id,
    )

    applied_voucher_code, voucher_discount = await _resolve_and_apply_pos_voucher(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        voucher_code=data.voucher_code,
        customer_phone=data.customer_phone,
        min_payable=Decimal("1000.00"),
        apply_usage=True,
    )
    if voucher_discount > Decimal("0.00"):
        total = max(Decimal("1000.00"), total - voucher_discount)

    points_redeemed, points_discount = await _resolve_and_apply_pos_points(
        db=db,
        tenant_id=ctx.tenant_id,
        total=total,
        redeem_points=data.redeem_points,
        customer_id=data.customer_id,
        customer_phone=data.customer_phone,
        min_payable=Decimal("1000.00"),
        deduct=True,
    )
    if points_discount > Decimal("0.00"):
        total = max(Decimal("1000.00"), total - points_discount)

    if total.quantize(Decimal("0.01")) != Decimal(str(payment.amount)).quantize(Decimal("0.01")):
        raise ValidationException(
            "Total nominal item pesanan POS tidak cocok dengan nominal pembayaran yang terverifikasi."
        )

    # Record financial transaction (income) & trigger automated inventory deduction
    finance_svc = FinanceService(db)
    tx_desc = f"POS Kasir: {data.customer_name or 'Pelanggan Walk-in'} (Midtrans {payment.order_id})"
    if applied_voucher_code:
        tx_desc += f" [Voucher: {applied_voucher_code} (-Rp{voucher_discount:,.0f})]"
    if points_redeemed > 0:
        tx_desc += f" [Poin: -{points_redeemed} poin (-Rp{points_discount:,.0f})]"
    tx = await finance_svc.record_transaction(
        tenant_id=ctx.tenant_id,
        data=TransactionCreate(
            transaction_type="income",
            category="pos_sales",
            total_amount=payment.amount,
            transaction_date=datetime.now(timezone.utc).replace(tzinfo=None),
            payment_method=data.payment_method.lower(),
            description=tx_desc,
            source="pos",
            items=tx_items,
        ),
        user_id=ctx.user.id,
        trusted_total=payment.amount,
        branch_id=ctx.branch_id,
    )

    payment.business_reference_id = tx.id

    # Award loyalty points if member phone or ID is provided
    points_earned, customer_points, phone_used = await _award_customer_points(
        db=db,
        tenant_id=ctx.tenant_id,
        total=payment.amount,
        customer_id=data.customer_id,
        customer_phone=data.customer_phone,
        customer_name=data.customer_name,
    )

    # Record in customer_orders so POS order enters the active kitchen queue (KDS TV & POS queue)
    order_id = str(uuid.uuid4())
    pos_notes = data.notes or "Pesanan Kasir POS (QRIS)"
    if points_redeemed > 0:
        pos_notes = f"{pos_notes} [Poin: -{points_redeemed} poin (-Rp{points_discount:,.0f})]"
    pos_order = CustomerOrder(
        id=order_id,
        tenant_id=ctx.tenant_id,
        order_number=tx.transaction_number,
        access_token_hash=hashlib.sha256(tx.id.encode()).hexdigest(),
        customer_name=data.customer_name or "Pelanggan POS Kasir",
        customer_phone=phone_used or data.customer_phone or "-",
        notes=pos_notes,
        status="CONFIRMED",
        payment_status="PAID",
        total_amount=payment.amount,
        points_redeemed=points_redeemed,
        points_discount=points_discount,
        financial_transaction_id=tx.id,
    )
    db.add(pos_order)
    for it in receipt_items:
        db.add(
            CustomerOrderItem(
                id=str(uuid.uuid4()),
                order_id=order_id,
                product_id=it.product_id,
                product_name=it.product_name,
                quantity=it.quantity,
                unit=it.unit,
                unit_price=it.unit_price,
                subtotal=it.subtotal,
            )
        )
    await db.flush()

    msg = "Pembayaran QRIS / E-Wallet berhasil dikonfirmasi dan stok telah disesuaikan."
    if points_redeemed and points_earned:
        msg = f"Pembayaran QRIS dikonfirmasi! Tukar {points_redeemed} poin (-Rp{points_discount:,.0f}) & dapat +{points_earned} poin."
    elif points_redeemed:
        msg = f"Pembayaran QRIS dikonfirmasi! Tukar {points_redeemed} poin (-Rp{points_discount:,.0f})."
    elif points_earned:
        msg = f"Pembayaran QRIS berhasil dikonfirmasi! Member memperoleh +{points_earned} poin loyalty."

    return POSCheckoutResponse(
        transaction_id=tx.id,
        transaction_number=tx.transaction_number,
        transaction_date=tx.transaction_date.isoformat(),
        total_amount=tx.total_amount,
        cash_received=tx.total_amount,
        change_amount=Decimal("0.00"),
        payment_method=data.payment_method.lower(),
        customer_name=data.customer_name,
        customer_phone=phone_used or data.customer_phone,
        points_earned=points_earned,
        points_redeemed=points_redeemed,
        points_discount=points_discount,
        voucher_code=applied_voucher_code,
        voucher_discount=voucher_discount,
        customer_points=customer_points,
        cashier_name=ctx.user.name,
        items=receipt_items,
        message=msg,
    )

