from datetime import datetime, timedelta, timezone
import uuid
from decimal import Decimal
from typing import Dict, List, Optional
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import EntityNotFoundException, InsufficientStockException, ValidationException
from app.models.inventory import InventoryMovement
from app.models.product import Product, Recipe, RecipeItem
from app.repositories.inventory_repo import InventoryRepository
from app.services.branch_service import (
    get_branch_stock_map,
    get_main_branch_id,
    get_or_create_branch_stock,
    sync_product_total_stock,
)
from app.schemas.inventory import (
    InventoryMovementResponse,
    ProductCreate,
    ProductResponse,
    ProductUpdate,
    RecipeCreate,
    RecipeResponse,
    StockAlertResponse,
    StockDepletionPrediction,
)


class InventoryService:
    """Manages product catalog, stock adjustments, recipe composition, and alert triggers."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = InventoryRepository(session)

    async def create_product(
        self,
        tenant_id: str,
        data: ProductCreate,
        branch_id: Optional[str] = None,
    ) -> ProductResponse:
        """Creates a new product in the tenant catalog."""
        # Check SKU uniqueness if provided
        if data.sku:
            existing_sku = await self.repo.get_by_sku_and_tenant(data.sku, tenant_id)
            if existing_sku:
                raise ValidationException(f"Product with SKU '{data.sku}' already exists.")

        product = Product(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            name=data.name.strip(),
            sku=data.sku.strip() if data.sku else None,
            category=data.category.strip(),
            description=data.description,
            image_url=data.image_url.strip() if data.image_url else None,
            product_type=data.product_type,
            unit=data.unit.strip(),
            selling_price=data.selling_price,
            purchase_price=data.purchase_price,
            current_stock=data.initial_stock,
            minimum_stock=data.minimum_stock,
            is_active=True,
            is_delivery_available=data.is_delivery_available,
        )
        product = await self.repo.create(product)

        target_branch_id = branch_id or await get_main_branch_id(self.session, tenant_id)
        if target_branch_id:
            bs = await get_or_create_branch_stock(self.session, tenant_id, target_branch_id, product)
            bs.current_stock = data.initial_stock
            await sync_product_total_stock(self.session, tenant_id, product)

        # Record initial stock movement if > 0
        if data.initial_stock > Decimal("0.000"):
            init_movement = InventoryMovement(
                id=str(uuid.uuid4()),
                tenant_id=tenant_id,
                product_id=product.id,
                branch_id=target_branch_id,
                movement_type="MANUAL_IN",
                quantity=data.initial_stock,
                previous_stock=Decimal("0.000"),
                new_stock=data.initial_stock,
                reference_type="initial_setup",
                notes="Initial stock upon product creation",
            )
            await self.repo.create_movement(init_movement)

        return ProductResponse.model_validate(product)

    async def get_product(
        self,
        product_id: str,
        tenant_id: str,
        branch_id: Optional[str] = None,
    ) -> ProductResponse:
        product = await self.repo.get_by_id_and_tenant(product_id, tenant_id)
        if not product:
            raise EntityNotFoundException("Product", product_id)
        resp = ProductResponse.model_validate(product)
        if branch_id:
            bmap = await get_branch_stock_map(self.session, tenant_id, branch_id)
            resp.current_stock = bmap.get(product.id, Decimal("0.000"))
        return resp

    async def list_products(
        self,
        tenant_id: str,
        category: Optional[str] = None,
        product_type: Optional[str] = None,
        branch_id: Optional[str] = None,
    ) -> List[ProductResponse]:
        products = await self.repo.list_by_tenant(tenant_id, category, product_type)
        bmap = await get_branch_stock_map(self.session, tenant_id, branch_id) if branch_id else None
        results: List[ProductResponse] = []
        for p in products:
            item = ProductResponse.model_validate(p)
            if bmap is not None:
                item.current_stock = bmap.get(p.id, Decimal("0.000"))
            results.append(item)
        return results

    async def update_product(
        self,
        product_id: str,
        tenant_id: str,
        data: ProductUpdate,
    ) -> ProductResponse:
        product = await self.session.scalar(
            select(Product)
            .where(Product.id == product_id, Product.tenant_id == tenant_id)
            .with_for_update()
        )
        if not product:
            raise EntityNotFoundException("Product", product_id)

        if data.name is not None:
            product.name = data.name.strip()
        if data.sku is not None:
            cleaned_sku = data.sku.strip()
            if cleaned_sku and cleaned_sku != (product.sku or ""):
                dup = await self.repo.get_by_sku_and_tenant(cleaned_sku, tenant_id)
                if dup and dup.id != product.id:
                    raise ValidationException(f"Kode SKU '{cleaned_sku}' sudah digunakan produk lain.")
            product.sku = cleaned_sku or None
        if data.category is not None:
            product.category = data.category.strip()
        if data.description is not None:
            product.description = data.description
        if data.image_url is not None:
            product.image_url = data.image_url.strip() if data.image_url else None
        if data.unit is not None and data.unit.strip():
            product.unit = data.unit.strip()
        if data.selling_price is not None:
            product.selling_price = data.selling_price
        if data.purchase_price is not None:
            product.purchase_price = data.purchase_price
        if data.minimum_stock is not None:
            product.minimum_stock = data.minimum_stock
        if data.is_active is not None:
            product.is_active = data.is_active
        if data.is_delivery_available is not None:
            product.is_delivery_available = data.is_delivery_available

        await self.session.flush()
        return ProductResponse.model_validate(product)

    async def delete_product(self, product_id: str, tenant_id: str) -> None:
        """Soft-deletes (archives) a product so historical orders & transactions stay intact."""
        product = await self.session.scalar(
            select(Product)
            .where(Product.id == product_id, Product.tenant_id == tenant_id)
            .with_for_update()
        )
        if not product:
            raise EntityNotFoundException("Product", product_id)
        product.is_active = False
        await self.session.flush()

    async def add_stock(
        self,
        product_id: str,
        tenant_id: str,
        quantity: Decimal,
        user_id: Optional[str] = None,
        notes: Optional[str] = None,
        movement_type: str = "MANUAL_IN",
        reference_type: Optional[str] = "manual",
        reference_id: Optional[str] = None,
        branch_id: Optional[str] = None,
    ) -> InventoryMovementResponse:
        """Adds stock to a product (per-branch when branch_id or main branch exists) and creates an audit movement."""
        if quantity <= Decimal("0.000"):
            raise ValidationException("Added quantity must be strictly greater than 0.")

        product = await self.session.scalar(
            select(Product)
            .where(Product.id == product_id, Product.tenant_id == tenant_id)
            .with_for_update()
        )
        if not product:
            raise EntityNotFoundException("Product", product_id)

        target_branch_id = branch_id or await get_main_branch_id(self.session, tenant_id)
        if target_branch_id:
            bs = await get_or_create_branch_stock(self.session, tenant_id, target_branch_id, product)
            previous_stock = Decimal(str(bs.current_stock or 0))
            new_stock = previous_stock + quantity
            bs.current_stock = new_stock
            await sync_product_total_stock(self.session, tenant_id, product)
        else:
            previous_stock = product.current_stock
            new_stock = previous_stock + quantity
            product.current_stock = new_stock

        movement = InventoryMovement(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            product_id=product.id,
            branch_id=target_branch_id,
            movement_type=movement_type.upper(),
            quantity=quantity,
            previous_stock=previous_stock,
            new_stock=new_stock,
            reference_type=reference_type,
            reference_id=reference_id,
            notes=notes,
            created_by=user_id,
        )
        movement = await self.repo.create_movement(movement)
        movement_res = InventoryMovementResponse.model_validate(movement)
        movement_res.product_name = product.name
        return movement_res

    async def reduce_stock(
        self,
        product_id: str,
        tenant_id: str,
        quantity: Decimal,
        user_id: Optional[str] = None,
        notes: Optional[str] = None,
        movement_type: str = "MANUAL_OUT",
        reference_type: Optional[str] = "manual",
        reference_id: Optional[str] = None,
        branch_id: Optional[str] = None,
    ) -> InventoryMovementResponse:
        """Reduces stock with strict validation against negative balance (per-branch aware)."""
        if quantity <= Decimal("0.000"):
            raise ValidationException("Reduced quantity must be strictly greater than 0.")

        product = await self.session.scalar(
            select(Product)
            .where(Product.id == product_id, Product.tenant_id == tenant_id)
            .with_for_update()
        )
        if not product:
            raise EntityNotFoundException("Product", product_id)

        target_branch_id = branch_id or await get_main_branch_id(self.session, tenant_id)
        if target_branch_id:
            bs = await get_or_create_branch_stock(self.session, tenant_id, target_branch_id, product)
            previous_stock = Decimal(str(bs.current_stock or 0))
            if previous_stock < quantity:
                raise InsufficientStockException(
                    product_name=product.name,
                    requested_qty=float(quantity),
                    available_qty=float(previous_stock),
                )
            new_stock = previous_stock - quantity
            bs.current_stock = new_stock
            await sync_product_total_stock(self.session, tenant_id, product)
        else:
            if product.current_stock < quantity:
                raise InsufficientStockException(
                    product_name=product.name,
                    requested_qty=float(quantity),
                    available_qty=float(product.current_stock),
                )
            previous_stock = product.current_stock
            new_stock = previous_stock - quantity
            dec_res = await self.session.execute(
                update(Product)
                .where(
                    Product.id == product.id,
                    Product.tenant_id == tenant_id,
                    Product.current_stock >= quantity,
                )
                .values(current_stock=Product.current_stock - quantity)
            )
            if (dec_res.rowcount or 0) != 1:
                raise InsufficientStockException(
                    product_name=product.name,
                    requested_qty=float(quantity),
                    available_qty=float(product.current_stock),
                )
            product.current_stock = new_stock

        movement = InventoryMovement(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            product_id=product.id,
            branch_id=target_branch_id,
            movement_type=movement_type.upper(),
            quantity=quantity,
            previous_stock=previous_stock,
            new_stock=new_stock,
            reference_type=reference_type,
            reference_id=reference_id,
            notes=notes,
            created_by=user_id,
        )
        movement = await self.repo.create_movement(movement)
        movement_res = InventoryMovementResponse.model_validate(movement)
        movement_res.product_name = product.name

        # Proactive low-stock notification + best-effort WhatsApp alert when crossing threshold
        if new_stock <= product.minimum_stock and (
            previous_stock > product.minimum_stock or new_stock <= Decimal("0.000")
        ):
            await self._notify_low_stock_proactively(
                tenant_id=tenant_id,
                product=product,
                new_stock=new_stock,
            )

        return movement_res

    async def _notify_low_stock_proactively(
        self,
        tenant_id: str,
        product: Product,
        new_stock: Decimal,
    ) -> None:
        """Creates a low/critical stock Notification and sends a best-effort WhatsApp alert."""
        from app.core.logging import logger
        from app.models.notification import Notification
        from app.models.tenant import Tenant
        from app.models.whatsapp_config import WASessionStatus, WhatsAppConfig
        from app.services.whatsapp_service import WhatsAppService

        is_depleted = new_stock <= Decimal("0.000")
        notif_type = "critical_stock" if is_depleted else "low_stock"
        title = (
            f"Stok Habis: {product.name}"
            if is_depleted
            else f"Stok Menipis: {product.name}"
        )
        body = (
            f"Stok {product.name} tersisa {float(new_stock):g} {product.unit} "
            f"(batas minimum: {float(product.minimum_stock):g} {product.unit})."
        )

        # Deduplicate unread notifications for the same product within 6 hours
        six_hours_ago = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=6)
        recent_notif = await self.session.scalar(
            select(Notification)
            .where(
                Notification.tenant_id == tenant_id,
                Notification.title == title,
                Notification.created_at >= six_hours_ago,
            )
            .limit(1)
        )
        if recent_notif:
            return

        notif = Notification(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            notification_type=notif_type,
            title=title,
            message=body,
            channel="whatsapp",
            status="pending",
        )
        self.session.add(notif)
        await self.session.flush()

        # Best-effort proactive WhatsApp alert via tenant's connected WAHA gateway
        try:
            wa_cfg = await self.session.scalar(
                select(WhatsAppConfig).where(
                    WhatsAppConfig.tenant_id == tenant_id,
                    WhatsAppConfig.is_enabled.is_(True),
                    WhatsAppConfig.status == WASessionStatus.CONNECTED,
                )
            )
            if not wa_cfg:
                return
            tenant = await self.session.get(Tenant, tenant_id)
            target_phone = (
                (tenant.store_whatsapp if tenant else None)
                or (tenant.owner.phone_number if tenant and tenant.owner else None)
                or wa_cfg.phone_number
            )
            if not target_phone:
                return

            biz_name = tenant.business_name if tenant else "Toko Anda"
            icon = "🚨" if is_depleted else "⚠️"
            wa_text = (
                f"{icon} *Peringatan Stok — {biz_name}*\n"
                f"Produk: *{product.name}*\n"
                f"Sisa stok: *{float(new_stock):g} {product.unit}* "
                f"(minimum: {float(product.minimum_stock):g} {product.unit})\n\n"
                f"Ketik *'pesan stok {product.name}'* untuk menyiapkan Purchase Order ke supplier."
            )
            client = WhatsAppService(self.session)._get_tenant_client(wa_cfg)
            sent = await client.send_text(target_phone, wa_text)
            if sent:
                notif.status = "sent"
                notif.sent_at = datetime.now(timezone.utc).replace(tzinfo=None)
                await self.session.flush()
        except Exception as exc:
            logger.warning(f"Proactive WhatsApp low-stock alert skipped for {product.name}: {exc}")

    async def adjust_stock(
        self,
        product_id: str,
        tenant_id: str,
        target_quantity: Decimal,
        user_id: Optional[str] = None,
        notes: Optional[str] = None,
        branch_id: Optional[str] = None,
    ) -> InventoryMovementResponse:
        """Performs stock opname / manual count adjustment (per-branch aware)."""
        if target_quantity < Decimal("0.000"):
            raise ValidationException("Target stock cannot be negative.")

        product = await self.session.scalar(
            select(Product)
            .where(Product.id == product_id, Product.tenant_id == tenant_id)
            .with_for_update()
        )
        if not product:
            raise EntityNotFoundException("Product", product_id)

        target_branch_id = branch_id or await get_main_branch_id(self.session, tenant_id)
        if target_branch_id:
            bs = await get_or_create_branch_stock(self.session, tenant_id, target_branch_id, product)
            previous_stock = Decimal(str(bs.current_stock or 0))
            delta = target_quantity - previous_stock
            bs.current_stock = target_quantity
            await sync_product_total_stock(self.session, tenant_id, product)
        else:
            previous_stock = product.current_stock
            delta = target_quantity - previous_stock
            product.current_stock = target_quantity

        movement = InventoryMovement(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            product_id=product.id,
            branch_id=target_branch_id,
            movement_type="ADJUSTMENT",
            quantity=delta,
            previous_stock=previous_stock,
            new_stock=target_quantity,
            reference_type="stock_opname",
            notes=notes,
            created_by=user_id,
        )
        movement = await self.repo.create_movement(movement)
        movement_res = InventoryMovementResponse.model_validate(movement)
        movement_res.product_name = product.name
        if target_quantity <= product.minimum_stock and previous_stock > product.minimum_stock:
            await self._notify_low_stock_proactively(
                tenant_id=tenant_id,
                product=product,
                new_stock=target_quantity,
            )
        return movement_res

    async def list_movements(
        self,
        tenant_id: str,
        product_id: Optional[str] = None,
        limit: int = 50,
        branch_id: Optional[str] = None,
    ) -> List[InventoryMovementResponse]:
        if branch_id:
            stmt = select(InventoryMovement).where(
                InventoryMovement.tenant_id == tenant_id,
                InventoryMovement.branch_id == branch_id,
            )
            if product_id:
                stmt = stmt.where(InventoryMovement.product_id == product_id)
            stmt = stmt.order_by(InventoryMovement.created_at.desc()).limit(limit)
            movements = list((await self.session.scalars(stmt)).all())
        else:
            movements = await self.repo.list_movements(tenant_id, product_id, limit)
        results = []
        for m in movements:
            res = InventoryMovementResponse.model_validate(m)
            res.product_name = m.product.name if m.product else None
            results.append(res)
        return results

    async def check_stock_alerts(self, tenant_id: str) -> List[StockAlertResponse]:
        """Detects products at or below their configured minimum threshold."""
        products = await self.repo.get_low_stock_products(tenant_id)
        alerts: List[StockAlertResponse] = []
        for p in products:
            if p.current_stock <= Decimal("0.000"):
                level = "out_of_stock"
                msg = f"Stok {p.name} habis ({p.current_stock} {p.unit}). Batas minimum: {p.minimum_stock} {p.unit}."
            elif p.current_stock <= (p.minimum_stock * Decimal("0.5")):
                level = "critical"
                msg = f"Stok {p.name} sangat kritis, tersisa {p.current_stock} {p.unit} (minimum: {p.minimum_stock} {p.unit})."
            else:
                level = "low"
                msg = f"Stok {p.name} di bawah batas minimum ({p.current_stock} {p.unit} <= {p.minimum_stock} {p.unit})."

            alerts.append(
                StockAlertResponse(
                    product_id=p.id,
                    product_name=p.name,
                    current_stock=p.current_stock,
                    minimum_stock=p.minimum_stock,
                    unit=p.unit,
                    alert_level=level,
                    message=msg,
                )
            )
        return alerts

    async def get_recipe(
        self,
        product_id: str,
        tenant_id: str,
    ) -> Optional[RecipeResponse]:
        """Gets raw material BOM for a finished product."""
        product = await self.session.scalar(
            select(Product)
            .where(Product.id == product_id, Product.tenant_id == tenant_id)
            .with_for_update()
        )
        if not product:
            raise EntityNotFoundException("Product", product_id)
        recipe = await self.repo.get_recipe(product_id, tenant_id)
        if not recipe:
            return None
        return RecipeResponse.model_validate(recipe)

    async def create_recipe(
        self,
        product_id: str,
        tenant_id: str,
        data: RecipeCreate,
    ) -> RecipeResponse:
        """Sets up raw material BOM (Bill of Materials) for a finished product."""
        product = await self.session.scalar(
            select(Product)
            .where(Product.id == product_id, Product.tenant_id == tenant_id)
            .with_for_update()
        )
        if not product:
            raise EntityNotFoundException("Product", product_id)

        # If a recipe already exists, remove it first to allow clean update
        existing_recipe = await self.repo.get_recipe(product_id, tenant_id)
        if existing_recipe:
            await self.repo.delete_recipe(existing_recipe)

        recipe = Recipe(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            product_id=product.id,
            name=data.name.strip(),
            description=data.description,
        )
        recipe = await self.repo.create_recipe(recipe)

        from app.utils.units import convert_quantity

        total_bom_cost = Decimal("0.00")
        for item_data in data.items:
            ingredient = await self.repo.get_by_id_and_tenant(item_data.ingredient_id, tenant_id)
            if not ingredient:
                raise EntityNotFoundException("Ingredient Product", item_data.ingredient_id)

            item = RecipeItem(
                id=str(uuid.uuid4()),
                recipe_id=recipe.id,
                ingredient_id=ingredient.id,
                quantity_required=item_data.quantity_required,
                unit=item_data.unit,
            )
            self.session.add(item)

            # Accumulate HPP modal cost
            qty_in_mat_unit = convert_quantity(item_data.quantity_required, item_data.unit, ingredient.unit)
            total_bom_cost += (ingredient.purchase_price or Decimal("0.00")) * qty_in_mat_unit

        product.purchase_price = total_bom_cost
        await self.session.flush()
        loaded_recipe = await self.repo.get_recipe(product_id, tenant_id)
        return RecipeResponse.model_validate(loaded_recipe)

    async def deduct_recipe_ingredients_for_sale(
        self,
        tenant_id: str,
        product_id: str,
        quantity_sold: Decimal,
        transaction_id: str,
        user_id: Optional[str] = None,
        branch_id: Optional[str] = None,
    ) -> None:
        """Deducts raw materials based on recipe when a finished product is sold."""
        from app.utils.units import convert_quantity

        recipe = await self.repo.get_recipe(product_id, tenant_id)
        if recipe and recipe.items:
            for item in recipe.items:
                ingredient = await self.repo.get_by_id_and_tenant(item.ingredient_id, tenant_id)
                total_needed = item.quantity_required * quantity_sold
                if ingredient:
                    # Convert needed recipe amount into the raw material stock unit (e.g. gram -> kg)
                    qty_in_stock_unit = convert_quantity(total_needed, item.unit, ingredient.unit)
                else:
                    qty_in_stock_unit = total_needed

                await self.reduce_stock(
                    product_id=item.ingredient_id,
                    tenant_id=tenant_id,
                    quantity=qty_in_stock_unit,
                    user_id=user_id,
                    notes=f"Auto-deduction for sale of {quantity_sold}x {recipe.name}",
                    movement_type="SALE",
                    reference_type="transaction",
                    reference_id=transaction_id,
                    branch_id=branch_id,
                )
        else:
            # Finished and retail products are stock tracked. Do not silently
            # record a sale without deducting stock when the balance is zero.
            product = await self.repo.get_by_id_and_tenant(product_id, tenant_id)
            if product and product.product_type in {"finished_good", "finished_goods", "retail"}:
                await self.reduce_stock(
                    product_id=product.id,
                    tenant_id=tenant_id,
                    quantity=quantity_sold,
                    user_id=user_id,
                    notes=f"Direct stock deduction for sale",
                    movement_type="SALE",
                    reference_type="transaction",
                    reference_id=transaction_id,
                    branch_id=branch_id,
                )

    async def predict_depletion(
        self,
        tenant_id: str,
        days_ahead: int = 7,
        branch_id: Optional[str] = None,
    ) -> List[StockDepletionPrediction]:
        """
        Analyzes historical consumption rate to predict depletion of stock within N days
        and calculates recommended restock orders (per-branch when branch_id is provided).
        """
        from app.utils.calendar_id import get_upcoming_demand_context

        # Look back 14 days (or at least 7 days) to estimate average daily consumption
        lookback_days = max(7, days_ahead * 2)
        since_time = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=lookback_days)
        demand_ctx = get_upcoming_demand_context(days_ahead)
        demand_multiplier = Decimal(str(demand_ctx["multiplier"]))
        calendar_note = str(demand_ctx["note"])

        all_products = await self.repo.list_by_tenant(tenant_id)
        bmap = await get_branch_stock_map(self.session, tenant_id, branch_id) if branch_id else None
        outflows = await self.repo.get_outflow_movements_since(
            tenant_id, since_time, branch_id=branch_id
        )

        # Aggregate total consumption by product_id
        consumption_map: Dict[str, Decimal] = {}
        for m in outflows:
            consumed = abs(m.quantity)
            consumption_map[m.product_id] = consumption_map.get(m.product_id, Decimal("0.000")) + consumed

        predictions: List[StockDepletionPrediction] = []
        for p in all_products:
            total_consumed = consumption_map.get(p.id, Decimal("0.000"))
            base_daily = total_consumed / Decimal(str(lookback_days))
            avg_daily = base_daily * demand_multiplier

            if bmap is not None:
                current_stock = Decimal(str(bmap.get(p.id, Decimal("0.000"))))
                minimum_stock = p.minimum_stock
            else:
                current_stock = p.current_stock
                minimum_stock = p.minimum_stock

            if avg_daily > Decimal("0.000"):
                days_left = float(current_stock / avg_daily)
                will_deplete = days_left <= float(days_ahead)
                needed_for_window = avg_daily * Decimal(str(days_ahead))
                needed_with_safety = (needed_for_window + minimum_stock) - current_stock
                reorder_qty = max(Decimal("0.000"), needed_with_safety)
            else:
                # No consumption records yet
                if current_stock <= minimum_stock:
                    days_left = 0.0 if current_stock <= Decimal("0.000") else 1.0
                    will_deplete = True
                    reorder_qty = max(Decimal("0.000"), (minimum_stock * Decimal("2.0")) - current_stock)
                else:
                    days_left = None
                    will_deplete = False
                    reorder_qty = Decimal("0.000")

            cal_suffix = (
                f" (memperhitungkan {calendar_note}, faktor {demand_multiplier}x)"
                if demand_multiplier > Decimal("1.00")
                else ""
            )

            # Determine alert level
            if current_stock <= Decimal("0.000"):
                alert_level = "depleted"
                msg = f"Stok {p.name} sudah habis! Segera pesan minimal {reorder_qty:.2f} {p.unit}{cal_suffix}."
            elif will_deplete and days_left is not None and days_left <= 2.0:
                alert_level = "critical"
                msg = f"Stok {p.name} tersisa {current_stock:.2f} {p.unit}, diprediksi habis dalam {days_left:.1f} hari{cal_suffix}. Segera pesan {reorder_qty:.2f} {p.unit}."
            elif will_deplete:
                alert_level = "warning"
                msg = f"Stok {p.name} tersisa {current_stock:.2f} {p.unit}, diprediksi habis dalam {days_left:.1f} hari{cal_suffix}. Disarankan restock {reorder_qty:.2f} {p.unit}."
            else:
                alert_level = "healthy"
                msg = f"Stok {p.name} aman ({current_stock:.2f} {p.unit}). Cukup untuk lebih dari {days_ahead} hari."

            predictions.append(
                StockDepletionPrediction(
                    product_id=p.id,
                    product_name=p.name,
                    current_stock=current_stock,
                    minimum_stock=minimum_stock,
                    unit=p.unit,
                    average_daily_consumption=avg_daily.quantize(Decimal("0.001")),
                    estimated_days_left=round(days_left, 1) if days_left is not None else None,
                    will_deplete_in_window=will_deplete,
                    recommended_reorder_quantity=reorder_qty.quantize(Decimal("0.001")),
                    alert_level=alert_level,
                    message=msg,
                )
            )

        # Sort so that depleted / critical come first
        severity_order = {"depleted": 0, "critical": 1, "warning": 2, "healthy": 3}
        predictions.sort(key=lambda x: severity_order.get(x.alert_level, 99))
        return predictions
