import asyncio
import uuid
from decimal import Decimal
from app.database.connection import get_session_factory
from sqlalchemy import select
from app.models.product import Product, Recipe, RecipeItem

TENANT_ID = 'd61784c6-3965-4d7f-af11-13790900a144'

async def seed_recipes():
    session_factory = get_session_factory()
    async with session_factory() as db:
        prods = (await db.scalars(select(Product).where(Product.tenant_id == TENANT_ID))).all()
        by_name = {p.name: p for p in prods}

        def g(name):
            if name not in by_name:
                raise Exception(f'Product {name} not found!')
            return by_name[name]

        recipe_defs = [
            {
                'product': g('Americano'),
                'recipe_name': 'Resep Standar Americano',
                'items': [
                    (g('Biji Kopi Arabika'), Decimal('0.018'), 'kg'),
                    (g('Cup 8oz'), Decimal('1.000'), 'pcs'),
                ]
            },
            {
                'product': g('Cappuccino'),
                'recipe_name': 'Resep Standar Cappuccino',
                'items': [
                    (g('Biji Kopi Arabika'), Decimal('0.018'), 'kg'),
                    (g('Susu Full Cream'), Decimal('0.150'), 'liter'),
                    (g('Cup 8oz'), Decimal('1.000'), 'pcs'),
                ]
            },
            {
                'product': g('Latte'),
                'recipe_name': 'Resep Standar Latte',
                'items': [
                    (g('Biji Kopi Arabika'), Decimal('0.018'), 'kg'),
                    (g('Susu Full Cream'), Decimal('0.200'), 'liter'),
                    (g('Cup 8oz'), Decimal('1.000'), 'pcs'),
                ]
            },
            {
                'product': g('Hazelnut Latte'),
                'recipe_name': 'Resep Standar Hazelnut Latte',
                'items': [
                    (g('Biji Kopi Arabika'), Decimal('0.018'), 'kg'),
                    (g('Susu Full Cream'), Decimal('0.180'), 'liter'),
                    (g('Sirup Hazelnut'), Decimal('0.020'), 'liter'),
                    (g('Cup 8oz'), Decimal('1.000'), 'pcs'),
                ]
            },
            {
                'product': g('Matcha Latte'),
                'recipe_name': 'Resep Standar Matcha Latte',
                'items': [
                    (g('Matcha Powder'), Decimal('0.015'), 'kg'),
                    (g('Susu Full Cream'), Decimal('0.180'), 'liter'),
                    (g('Gula Pasir'), Decimal('0.015'), 'kg'),
                    (g('Cup 8oz'), Decimal('1.000'), 'pcs'),
                ]
            },
            {
                'product': g('Coklat Panas'),
                'recipe_name': 'Resep Standar Coklat Panas',
                'items': [
                    (g('Coklat Bubuk'), Decimal('0.025'), 'kg'),
                    (g('Susu Full Cream'), Decimal('0.180'), 'liter'),
                    (g('Gula Pasir'), Decimal('0.015'), 'kg'),
                    (g('Cup 8oz'), Decimal('1.000'), 'pcs'),
                ]
            },
            {
                'product': g('Es Kopi Susu'),
                'recipe_name': 'Resep Standar Es Kopi Susu',
                'items': [
                    (g('Biji Kopi Robusta'), Decimal('0.018'), 'kg'),
                    (g('Susu Full Cream'), Decimal('0.120'), 'liter'),
                    (g('Gula Pasir'), Decimal('0.020'), 'kg'),
                    (g('Cup 16oz'), Decimal('1.000'), 'pcs'),
                ]
            },
            {
                'product': g('Cold Brew'),
                'recipe_name': 'Resep Standar Cold Brew',
                'items': [
                    (g('Biji Kopi Arabika'), Decimal('0.025'), 'kg'),
                    (g('Cup 16oz'), Decimal('1.000'), 'pcs'),
                ]
            },
        ]

        for r_def in recipe_defs:
            prod = r_def['product']
            existing_recipes = (await db.scalars(
                select(Recipe).where(Recipe.product_id == prod.id, Recipe.tenant_id == TENANT_ID)
            )).all()
            if existing_recipes:
                print(f'Recipe already exists for {prod.name}, skipping')
                continue

            r = Recipe(
                id=str(uuid.uuid4()),
                tenant_id=TENANT_ID,
                product_id=prod.id,
                name=r_def['recipe_name'],
                description=f'BOM composition for {prod.name}',
            )
            db.add(r)
            for ing, qty, unit in r_def['items']:
                ri = RecipeItem(
                    id=str(uuid.uuid4()),
                    recipe_id=r.id,
                    ingredient_id=ing.id,
                    quantity_required=qty,
                    unit=unit,
                )
                db.add(ri)
            print(f'Created recipe for {prod.name}')

        await db.commit()
        print('Recipes successfully seeded and committed!')

if __name__ == '__main__':
    asyncio.run(seed_recipes())
