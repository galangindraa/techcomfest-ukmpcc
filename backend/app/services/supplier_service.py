import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import EntityNotFoundException, ValidationException
from app.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from app.models.supplier import Supplier, SupplierProduct
from app.repositories.supplier_repo import SupplierRepository
from app.repositories.inventory_repo import InventoryRepository
from app.schemas.supplier import (
    PurchaseOrderCreate,
    PurchaseOrderResponse,
    SupplierCreate,
    SupplierProductCreate,
    SupplierProductResponse,
    SupplierResponse,
)
from app.services.inventory_service import InventoryService


class SupplierService:
    """Handles procurement, supplier catalog mappings, purchase orders, and goods receiving."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = SupplierRepository(session)
        self.inv_repo = InventoryRepository(session)
        self.inventory_service = InventoryService(session)

    async def create_supplier(self, tenant_id: str, data: SupplierCreate) -> SupplierResponse:
        supplier = Supplier(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            name=data.name.strip(),
            contact_person=data.contact_person,
            phone_number=data.phone_number,
            address=data.address,
            notes=data.notes,
        )
        supplier = await self.repo.create(supplier)
        return SupplierResponse.model_validate(supplier)

    async def list_suppliers(self, tenant_id: str) -> List[SupplierResponse]:
        suppliers = await self.repo.list_by_tenant(tenant_id)
        return [SupplierResponse.model_validate(s) for s in suppliers]

    async def add_supplier_product(
        self,
        tenant_id: str,
        supplier_id: str,
        data: SupplierProductCreate,
    ) -> SupplierProductResponse:
        supplier = await self.repo.get_by_id_and_tenant(supplier_id, tenant_id)
        if not supplier:
            raise EntityNotFoundException("Supplier", supplier_id)

        product = await self.inv_repo.get_by_id_and_tenant(data.product_id, tenant_id)
        if not product:
            raise EntityNotFoundException("Product", data.product_id)

        sp = SupplierProduct(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            supplier_id=supplier_id,
            product_id=data.product_id,
            supplier_price=data.supplier_price,
            minimum_order_quantity=data.minimum_order_quantity,
            estimated_lead_time_days=data.estimated_lead_time_days,
        )
        sp = await self.repo.add_supplier_product(sp)
        res = SupplierProductResponse.model_validate(sp)
        res.product_name = product.name
        return res

    async def create_purchase_order_draft(
        self,
        tenant_id: str,
        data: PurchaseOrderCreate,
        requested_by: str,
    ) -> PurchaseOrderResponse:
        """Creates a purchase order draft awaiting owner approval."""
        supplier = await self.repo.get_by_id_and_tenant(data.supplier_id, tenant_id)
        if not supplier:
            raise EntityNotFoundException("Supplier", data.supplier_id)

        date_str = datetime.now(timezone.utc).strftime("%Y%m%d")
        order_num = f"PO-{date_str}-{uuid.uuid4().hex[:6].upper()}"

        total_amount = Decimal("0.00")
        items_to_create = []

        for item_data in data.items:
            product = await self.inv_repo.get_by_id_and_tenant(item_data.product_id, tenant_id)
            if not product:
                raise EntityNotFoundException("Product", item_data.product_id)

            unit_price = item_data.unit_price or product.purchase_price
            subtotal = item_data.quantity * unit_price
            total_amount += subtotal
            items_to_create.append((item_data.product_id, item_data.quantity, unit_price, subtotal))

        po = PurchaseOrder(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            supplier_id=supplier.id,
            order_number=order_num,
            status="PENDING_APPROVAL",
            total_amount=total_amount,
            requested_by=requested_by,
        )
        po = await self.repo.create_purchase_order(po)

        for prod_id, qty, price, subtotal in items_to_create:
            po_item = PurchaseOrderItem(
                id=str(uuid.uuid4()),
                purchase_order_id=po.id,
                product_id=prod_id,
                quantity=qty,
                unit_price=price,
                subtotal=subtotal,
            )
            self.session.add(po_item)

        await self.session.flush()
        po_loaded = await self.repo.get_purchase_order(po.id, tenant_id)
        res = PurchaseOrderResponse.model_validate(po_loaded)
        res.supplier_name = supplier.name
        return res

    async def _serialize_po(self, po: PurchaseOrder, tenant_id: str) -> PurchaseOrderResponse:
        res = PurchaseOrderResponse.model_validate(po)
        if po.supplier:
            res.supplier_name = po.supplier.name
        else:
            sup = await self.repo.get_by_id_and_tenant(po.supplier_id, tenant_id)
            res.supplier_name = sup.name if sup else None
        for item_res in res.items:
            if not item_res.product_name:
                prod = await self.inv_repo.get_by_id_and_tenant(item_res.product_id, tenant_id)
                if prod:
                    item_res.product_name = prod.name
        return res

    async def list_purchase_orders(
        self,
        tenant_id: str,
        status: Optional[str] = None,
        limit: int = 50,
    ) -> List[PurchaseOrderResponse]:
        pos = await self.repo.list_purchase_orders(tenant_id, status=status, limit=limit)
        return [await self._serialize_po(po, tenant_id) for po in pos]

    async def approve_purchase_order(
        self,
        tenant_id: str,
        purchase_order_id: str,
        approved_by: str,
    ) -> PurchaseOrderResponse:
        """Explicit human owner approval of a purchase order + auto WhatsApp dispatch to supplier."""
        from sqlalchemy import select
        from app.core.logging import logger
        from app.models.tenant import Tenant
        from app.models.whatsapp_config import WASessionStatus, WhatsAppConfig
        from app.services.whatsapp_service import WhatsAppService

        from sqlalchemy import select
        from sqlalchemy.orm import selectinload
        from app.models.purchase_order import PurchaseOrder

        po = await self.session.scalar(
            select(PurchaseOrder)
            .options(selectinload(PurchaseOrder.items))
            .where(
                PurchaseOrder.id == purchase_order_id,
                PurchaseOrder.tenant_id == tenant_id,
            )
            .with_for_update()
        )
        if not po:
            raise EntityNotFoundException("Purchase Order", purchase_order_id)

        if po.status != "PENDING_APPROVAL":
            raise ValidationException(f"Cannot approve purchase order with status '{po.status}'.")

        now = datetime.now(timezone.utc).replace(tzinfo=None)
        po.status = "APPROVED"
        po.approved_by = approved_by
        po.approved_at = now
        await self.session.flush()
        po_loaded = await self.repo.get_purchase_order(po.id, tenant_id)

        # Best-effort auto-dispatch Purchase Order via tenant WhatsApp gateway if supplier has phone
        supplier = po_loaded.supplier if po_loaded else None
        if not supplier:
            supplier = await self.repo.get_by_id_and_tenant(po.supplier_id, tenant_id)
        if supplier and supplier.phone_number:
            try:
                wa_cfg = await self.session.scalar(
                    select(WhatsAppConfig).where(
                        WhatsAppConfig.tenant_id == tenant_id,
                        WhatsAppConfig.is_enabled.is_(True),
                        WhatsAppConfig.status == WASessionStatus.CONNECTED,
                    )
                )
                if wa_cfg:
                    tenant = await self.session.get(Tenant, tenant_id)
                    biz_name = tenant.business_name if tenant else "MITRA"
                    item_lines = []
                    for it in po_loaded.items:
                        prod = await self.inv_repo.get_by_id_and_tenant(it.product_id, tenant_id)
                        p_name = prod.name if prod else it.product_id
                        p_unit = prod.unit if prod else "pcs"
                        item_lines.append(f"• {p_name}: {float(it.quantity):g} {p_unit}")
                    tot_fmt = f"Rp{int(po_loaded.total_amount):,}".replace(",", ".")
                    po_msg = (
                        f"📦 *Purchase Order Baru — {biz_name}*\n"
                        f"No. PO: `{po_loaded.order_number}`\n"
                        f"Kepada: *{supplier.name}*\n\n"
                        f"*Daftar Pesanan:*\n" + "\n".join(item_lines) + "\n\n"
                        f"Perkiraan Total: *{tot_fmt}*\n"
                        f"Mohon konfirmasi ketersediaan & jadwal pengiriman. Terima kasih."
                    )
                    client = WhatsAppService(self.session)._get_tenant_client(wa_cfg)
                    sent = await client.send_text(supplier.phone_number, po_msg)
                    if sent:
                        po_loaded.status = "ORDERED"
                        po_loaded.ordered_at = now
                        await self.session.flush()
            except Exception as exc:
                logger.warning(f"Auto-send WhatsApp PO {po.order_number} to supplier failed: {exc}")

        return await self._serialize_po(po_loaded, tenant_id)

    async def reject_purchase_order(
        self,
        tenant_id: str,
        purchase_order_id: str,
    ) -> PurchaseOrderResponse:
        """Rejects or cancels a purchase order draft."""
        from sqlalchemy import select
        from sqlalchemy.orm import selectinload
        from app.models.purchase_order import PurchaseOrder

        po = await self.session.scalar(
            select(PurchaseOrder)
            .options(selectinload(PurchaseOrder.items))
            .where(
                PurchaseOrder.id == purchase_order_id,
                PurchaseOrder.tenant_id == tenant_id,
            )
            .with_for_update()
        )
        if not po:
            raise EntityNotFoundException("Purchase Order", purchase_order_id)

        if po.status not in ("DRAFT", "PENDING_APPROVAL"):
            raise ValidationException(
                f"Purchase Order {po.order_number} berstatus '{po.status}' sehingga tidak dapat dibatalkan."
            )

        po.status = "REJECTED"
        await self.session.flush()
        po_loaded = await self.repo.get_purchase_order(po.id, tenant_id)
        res = PurchaseOrderResponse.model_validate(po_loaded)
        res.supplier_name = po_loaded.supplier.name if po_loaded.supplier else None
        return res

    async def receive_purchase_order(
        self,
        tenant_id: str,
        purchase_order_id: str,
        received_by: str,
    ) -> PurchaseOrderResponse:
        """
        Confirms receipt of ordered items.
        Automatically increments inventory stock and logs PURCHASE movements.
        """
        from sqlalchemy import select
        from sqlalchemy.orm import selectinload
        from app.models.purchase_order import PurchaseOrder

        po = await self.session.scalar(
            select(PurchaseOrder)
            .options(selectinload(PurchaseOrder.items))
            .where(
                PurchaseOrder.id == purchase_order_id,
                PurchaseOrder.tenant_id == tenant_id,
            )
            .with_for_update()
        )
        if not po:
            raise EntityNotFoundException("Purchase Order", purchase_order_id)

        if po.status not in ("APPROVED", "ORDERED"):
            raise ValidationException(f"Cannot receive purchase order with status '{po.status}'. Must be APPROVED or ORDERED.")

        po.status = "RECEIVED"
        po.received_at = datetime.now(timezone.utc).replace(tzinfo=None)

        # Increase stock for each line item
        for item in po.items:
            await self.inventory_service.add_stock(
                product_id=item.product_id,
                tenant_id=tenant_id,
                quantity=item.quantity,
                user_id=received_by,
                notes=f"Goods received from PO {po.order_number}",
                movement_type="PURCHASE",
                reference_type="purchase_order",
                reference_id=po.id,
            )

        await self.session.flush()
        po_loaded = await self.repo.get_purchase_order(po.id, tenant_id)
        res = PurchaseOrderResponse.model_validate(po_loaded)
        res.supplier_name = po_loaded.supplier.name if po_loaded.supplier else None
        return res
