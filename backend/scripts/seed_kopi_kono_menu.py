import sys
sys.path.insert(0, ".")
import os
import uuid
import asyncio
from decimal import Decimal
from sqlalchemy import select

from app.database.connection import get_session_factory
from app.models.tenant import Tenant
from app.models.product import Product, Recipe, RecipeItem

TENANT_ID = "2115b857-2407-4812-8f5f-cb0f618ebbce"

async def main():
    factory = get_session_factory()
    async with factory() as db:
        tenant = await db.get(Tenant, TENANT_ID)
        if not tenant:
            print("Tenant Kopi Kono not found!")
            return

        print(f"Seeding menus for tenant: {tenant.business_name} ({tenant.id})")

        # Get existing raw materials
        raw_res = await db.execute(
            select(Product).where(
                Product.tenant_id == TENANT_ID,
                Product.product_type == "raw_material"
            )
        )
        raw_materials = {p.name.strip(): p for p in raw_res.scalars().all()}
        print("Found raw materials:", list(raw_materials.keys()))

        arabika = raw_materials.get("Biji Kopi Arabika")
        robusta = raw_materials.get("Biji Kopi Robusta")
        susu = raw_materials.get("Susu UHT Full Cream")
        aren = raw_materials.get("Gula Aren Cair")
        cup = raw_materials.get("Cup Kopi 16oz")

        # Check / update existing Americano
        amer_res = await db.execute(
            select(Product).where(
                Product.tenant_id == TENANT_ID,
                Product.name.ilike("%americano%")
            )
        )
        americano = amer_res.scalars().first()
        if americano:
            americano.name = "Americano"
            americano.category = "Kopi"
            americano.selling_price = Decimal("18000")
            americano.purchase_price = Decimal("4000")
            americano.description = "Espresso shot ganda Arabika dengan air mineral segar, nikmat disajikan panas atau dingin."
            print("Updated Americano product info.")

            # Update recipe if needed
            rec_res = await db.execute(select(Recipe).where(Recipe.product_id == americano.id))
            rec = rec_res.scalars().first()
            if not rec:
                rec = Recipe(
                    id=str(uuid.uuid4()),
                    tenant_id=TENANT_ID,
                    product_id=americano.id,
                    name="Resep Standar Americano",
                    description="Komposisi BOM Americano",
                )
                db.add(rec)
                await db.flush()
                if arabika:
                    db.add(RecipeItem(
                        id=str(uuid.uuid4()),
                        recipe_id=rec.id,
                        ingredient_id=arabika.id,
                        quantity_required=Decimal("0.018"),
                        unit="kg",
                    ))
                if cup:
                    db.add(RecipeItem(
                        id=str(uuid.uuid4()),
                        recipe_id=rec.id,
                        ingredient_id=cup.id,
                        quantity_required=Decimal("1.000"),
                        unit="pcs",
                    ))

        # Additional Finished Goods
        new_items = [
            {
                "name": "Es Kopi Susu Kono",
                "sku": "KONO-ESKS",
                "category": "Kopi",
                "selling_price": Decimal("20000"),
                "purchase_price": Decimal("6000"),
                "unit": "cup",
                "description": "Signature kopi susu Kopi Kono: racikan Robusta harum, susu segar, dan gula aren legit.",
                "recipe": [
                    (robusta, Decimal("0.015"), "kg"),
                    (susu, Decimal("0.120"), "liter"),
                    (aren, Decimal("0.025"), "liter"),
                    (cup, Decimal("1.000"), "pcs"),
                ],
            },
            {
                "name": "Caffe Latte",
                "sku": "KONO-LATTE",
                "category": "Kopi",
                "selling_price": Decimal("24000"),
                "purchase_price": Decimal("7000"),
                "unit": "cup",
                "description": "Espresso Arabika dipadu susu segar steamed halus dengan lapisan microfoam lembut.",
                "recipe": [
                    (arabika, Decimal("0.018"), "kg"),
                    (susu, Decimal("0.180"), "liter"),
                    (cup, Decimal("1.000"), "pcs"),
                ],
            },
            {
                "name": "Cappuccino",
                "sku": "KONO-CAPP",
                "category": "Kopi",
                "selling_price": Decimal("24000"),
                "purchase_price": Decimal("7000"),
                "unit": "cup",
                "description": "Espresso Arabika klasik dengan busa susu tebal dan sentuhan cocoa powder aromatik.",
                "recipe": [
                    (arabika, Decimal("0.018"), "kg"),
                    (susu, Decimal("0.150"), "liter"),
                    (cup, Decimal("1.000"), "pcs"),
                ],
            },
            {
                "name": "Kopi Tubruk Robusta",
                "sku": "KONO-TUBRUK",
                "category": "Kopi",
                "selling_price": Decimal("14000"),
                "purchase_price": Decimal("2500"),
                "unit": "cup",
                "description": "Kopi tubruk khas tradisional dari biji Robusta sangrai medium, bold dan mantap.",
                "recipe": [
                    (robusta, Decimal("0.015"), "kg"),
                    (cup, Decimal("1.000"), "pcs"),
                ],
            },
            {
                "name": "Susu Aren Legit",
                "sku": "KONO-SUAR",
                "category": "Non-Kopi",
                "selling_price": Decimal("18000"),
                "purchase_price": Decimal("5000"),
                "unit": "cup",
                "description": "Minuman non-kopi segar: susu UHT creamy dengan sirup gula aren murni.",
                "recipe": [
                    (susu, Decimal("0.200"), "liter"),
                    (aren, Decimal("0.030"), "liter"),
                    (cup, Decimal("1.000"), "pcs"),
                ],
            },
            {
                "name": "Croissant Butter Artisan",
                "sku": "KONO-CROIS",
                "category": "Makanan",
                "selling_price": Decimal("25000"),
                "purchase_price": Decimal("12000"),
                "unit": "pcs",
                "stock": Decimal("25"),
                "description": "Pastry croissant butter Prancis renyah di luar, lembut di dalam, dipanggang harian.",
                "recipe": None,
            },
            {
                "name": "Pain au Chocolat",
                "sku": "KONO-PAIN",
                "category": "Makanan",
                "selling_price": Decimal("28000"),
                "purchase_price": Decimal("14000"),
                "unit": "pcs",
                "stock": Decimal("18"),
                "description": "Pastry renyah berlapis dengan isian dark chocolate premium meleleh.",
                "recipe": None,
            },
            {
                "name": "Roti Bakar Kaya Butter",
                "sku": "KONO-ROTI",
                "category": "Makanan",
                "selling_price": Decimal("22000"),
                "purchase_price": Decimal("8000"),
                "unit": "porsi",
                "stock": Decimal("25"),
                "description": "Roti brioche panggang garing isi selai srikaya wangi pandan dan butter dingin lezat.",
                "recipe": None,
            },
            {
                "name": "Kentang Goreng Truffle",
                "sku": "KONO-FRIES",
                "category": "Snack",
                "selling_price": Decimal("22000"),
                "purchase_price": Decimal("9000"),
                "unit": "porsi",
                "stock": Decimal("30"),
                "description": "French fries kentang renyah dengan aroma truffle harum dan cocolan saus spesial.",
                "recipe": None,
            },
        ]

        for item in new_items:
            existing = await db.scalar(
                select(Product).where(
                    Product.tenant_id == TENANT_ID,
                    Product.name == item["name"]
                )
            )
            if existing:
                print(f"Product {item['name']} already exists, skipping creation.")
                prod = existing
            else:
                prod = Product(
                    id=str(uuid.uuid4()),
                    tenant_id=TENANT_ID,
                    name=item["name"],
                    sku=item["sku"],
                    category=item["category"],
                    product_type="finished_goods",
                    unit=item["unit"],
                    selling_price=item["selling_price"],
                    purchase_price=item["purchase_price"],
                    current_stock=item.get("stock", Decimal("0")),
                    minimum_stock=Decimal("5"),
                    description=item["description"],
                    is_active=True,
                )
                db.add(prod)
                await db.flush()
                print(f"Created product: {prod.name}")

            # Add recipe if specified
            if item.get("recipe"):
                existing_recipe = await db.scalar(
                    select(Recipe).where(
                        Recipe.product_id == prod.id,
                        Recipe.tenant_id == TENANT_ID
                    )
                )
                if not existing_recipe:
                    r = Recipe(
                        id=str(uuid.uuid4()),
                        tenant_id=TENANT_ID,
                        product_id=prod.id,
                        name=f"Resep Standar {prod.name}",
                        description=f"BOM composition for {prod.name}",
                    )
                    db.add(r)
                    await db.flush()
                    for ing, qty, unit in item["recipe"]:
                        if ing:
                            db.add(RecipeItem(
                                id=str(uuid.uuid4()),
                                recipe_id=r.id,
                                ingredient_id=ing.id,
                                quantity_required=qty,
                                unit=unit,
                            ))
                    print(f"  Added recipe for: {prod.name}")

        await db.commit()
        print("\nAll Kopi Kono cafe menu items and recipes successfully seeded!")

if __name__ == "__main__":
    asyncio.run(main())
