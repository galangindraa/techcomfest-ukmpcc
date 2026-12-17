from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.purchase_order import PurchaseOrder, PurchaseOrderItem
from app.models.supplier import Supplier, SupplierProduct
from app.repositories.base import BaseRepository


class SupplierRepository(BaseRepository[Supplier]):
    """Data access repository for suppliers, supplier products, and purchase orders."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(Supplier, session)

    async def get_by_id_and_tenant(self, supplier_id: str, tenant_id: str) -> Optional[Supplier]:
        stmt = select(Supplier).where(
            Supplier.id == supplier_id,
            Supplier.tenant_id == tenant_id,
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_by_tenant(self, tenant_id: str) -> List[Supplier]:
        stmt = select(Supplier).where(Supplier.tenant_id == tenant_id).order_by(Supplier.name.asc())
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def add_supplier_product(self, sp: SupplierProduct) -> SupplierProduct:
        self.session.add(sp)
        await self.session.flush()
        return sp

    async def get_supplier_products(self, supplier_id: str, tenant_id: str) -> List[SupplierProduct]:
        stmt = select(SupplierProduct).where(
            SupplierProduct.supplier_id == supplier_id,
            SupplierProduct.tenant_id == tenant_id,
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_suppliers_for_product(self, product_id: str, tenant_id: str) -> List[SupplierProduct]:
        stmt = select(SupplierProduct).where(
            SupplierProduct.product_id == product_id,
            SupplierProduct.tenant_id == tenant_id,
        ).order_by(SupplierProduct.supplier_price.asc())
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def create_purchase_order(self, po: PurchaseOrder) -> PurchaseOrder:
        self.session.add(po)
        await self.session.flush()
        return po

    async def get_purchase_order(self, po_id: str, tenant_id: str) -> Optional[PurchaseOrder]:
        stmt = (
            select(PurchaseOrder)
            .options(
                selectinload(PurchaseOrder.items),
                selectinload(PurchaseOrder.supplier),
            )
            .where(
                PurchaseOrder.id == po_id,
                PurchaseOrder.tenant_id == tenant_id,
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_purchase_order_by_number(self, order_num: str, tenant_id: str) -> Optional[PurchaseOrder]:
        stmt = (
            select(PurchaseOrder)
            .options(
                selectinload(PurchaseOrder.items),
                selectinload(PurchaseOrder.supplier),
            )
            .where(
                PurchaseOrder.order_number == order_num,
                PurchaseOrder.tenant_id == tenant_id,
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_purchase_orders(
        self,
        tenant_id: str,
        status: Optional[str] = None,
        limit: int = 50,
    ) -> List[PurchaseOrder]:
        stmt = (
            select(PurchaseOrder)
            .options(
                selectinload(PurchaseOrder.items),
                selectinload(PurchaseOrder.supplier),
            )
            .where(PurchaseOrder.tenant_id == tenant_id)
        )
        if status:
            stmt = stmt.where(PurchaseOrder.status == status.upper())
        stmt = stmt.order_by(PurchaseOrder.created_at.desc()).limit(limit)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
