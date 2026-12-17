from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.inventory import InventoryMovement
from app.models.product import Product, Recipe, RecipeItem
from app.repositories.base import BaseRepository


class InventoryRepository(BaseRepository[Product]):
    """Data access repository for products, recipes, and inventory movements."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(Product, session)

    async def get_by_id_and_tenant(self, product_id: str, tenant_id: str) -> Optional[Product]:
        stmt = select(Product).where(
            Product.id == product_id,
            Product.tenant_id == tenant_id,
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_sku_and_tenant(self, sku: str, tenant_id: str) -> Optional[Product]:
        stmt = select(Product).where(
            Product.sku == sku,
            Product.tenant_id == tenant_id,
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_name_and_tenant(self, name: str, tenant_id: str) -> Optional[Product]:
        stmt = select(Product).where(
            Product.name.ilike(name.strip()),
            Product.tenant_id == tenant_id,
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_by_tenant(
        self,
        tenant_id: str,
        category: Optional[str] = None,
        product_type: Optional[str] = None,
        is_active: Optional[bool] = True,
    ) -> List[Product]:
        stmt = select(Product).where(Product.tenant_id == tenant_id)
        if category:
            stmt = stmt.where(Product.category == category)
        if product_type:
            stmt = stmt.where(Product.product_type == product_type)
        if is_active is not None:
            stmt = stmt.where(Product.is_active == is_active)
        stmt = stmt.order_by(Product.name.asc())
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_low_stock_products(self, tenant_id: str) -> List[Product]:
        """Returns products whose current stock is less than or equal to minimum stock."""
        stmt = select(Product).where(
            Product.tenant_id == tenant_id,
            Product.is_active == True,
            Product.current_stock <= Product.minimum_stock,
        ).order_by(Product.current_stock.asc())
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def create_movement(self, movement: InventoryMovement) -> InventoryMovement:
        self.session.add(movement)
        await self.session.flush()
        return movement

    async def list_movements(
        self,
        tenant_id: str,
        product_id: Optional[str] = None,
        limit: int = 50,
    ) -> List[InventoryMovement]:
        stmt = select(InventoryMovement).where(InventoryMovement.tenant_id == tenant_id)
        if product_id:
            stmt = stmt.where(InventoryMovement.product_id == product_id)
        stmt = stmt.order_by(InventoryMovement.created_at.desc()).limit(limit)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_recipe(self, product_id: str, tenant_id: str) -> Optional[Recipe]:
        stmt = (
            select(Recipe)
            .options(selectinload(Recipe.items).selectinload(RecipeItem.ingredient))
            .where(
                Recipe.product_id == product_id,
                Recipe.tenant_id == tenant_id,
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def create_recipe(self, recipe: Recipe) -> Recipe:
        self.session.add(recipe)
        await self.session.flush()
        return recipe

    async def delete_recipe(self, recipe: Recipe) -> None:
        await self.session.delete(recipe)
        await self.session.flush()

    async def get_outflow_movements_since(
        self,
        tenant_id: str,
        since_datetime: datetime,
        branch_id: Optional[str] = None,
    ) -> List[InventoryMovement]:
        """Returns stock outflow movements (sales, manual out, waste) since given datetime."""
        conditions = [
            InventoryMovement.tenant_id == tenant_id,
            InventoryMovement.movement_type.in_(["SALE", "MANUAL_OUT", "WASTE"]),
            InventoryMovement.created_at >= since_datetime,
        ]
        if branch_id:
            conditions.append(InventoryMovement.branch_id == branch_id)
        stmt = select(InventoryMovement).where(*conditions)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
