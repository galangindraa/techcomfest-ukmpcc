import sys
sys.path.insert(0, ".")
import os
import uuid
import io
import asyncio
import httpx
from PIL import Image
from sqlalchemy import select

from app.database.connection import get_session_factory
from app.models.product import Product

TENANT_ID = "2115b857-2407-4812-8f5f-cb0f618ebbce"

# Unsplash high-resolution food & beverage photography
PRODUCT_IMAGE_SOURCES = {
    "Americano": "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80",
    "Es Kopi Susu Kono": "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?w=600&auto=format&fit=crop&q=80",
    "Caffe Latte": "https://images.unsplash.com/photo-1570968915860-54d5c301fa9f?w=600&auto=format&fit=crop&q=80",
    "Cappuccino": "https://images.unsplash.com/photo-1534778101976-62847782c213?w=600&auto=format&fit=crop&q=80",
    "Kopi Tubruk Robusta": "https://images.unsplash.com/photo-1497636577773-f1231844b336?w=600&auto=format&fit=crop&q=80",
    "Susu Aren Legit": "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=600&auto=format&fit=crop&q=80",
    "Croissant Butter Artisan": "https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&auto=format&fit=crop&q=80",
    "Pain au Chocolat": "https://images.unsplash.com/photo-1608198093002-ad4e005484ec?w=600&auto=format&fit=crop&q=80",
    "Roti Bakar Kaya Butter": "https://images.unsplash.com/photo-1584776296944-ab6fb57b0bdd?w=600&auto=format&fit=crop&q=80",
    "Kentang Goreng Truffle": "https://images.unsplash.com/photo-1541592106381-b31e9677c0e5?w=600&auto=format&fit=crop&q=80",
}

def crop_to_square(image: Image.Image, size: int = 600) -> Image.Image:
    """Center crops an image to a square and resizes it to size x size."""
    width, height = image.size
    min_dim = min(width, height)
    left = (width - min_dim) // 2
    top = (height - min_dim) // 2
    right = left + min_dim
    bottom = top + min_dim
    cropped = image.crop((left, top, right, bottom))
    return cropped.resize((size, size), Image.Resampling.LANCZOS)

async def main():
    os.makedirs("storage/products", exist_ok=True)
    factory = get_session_factory()

    async with factory() as db:
        res = await db.execute(
            select(Product).where(
                Product.tenant_id == TENANT_ID,
                Product.product_type.in_(["finished_good", "finished_goods", "retail", "service"])
            )
        )
        products = res.scalars().all()
        print(f"Processing images for {len(products)} products in Kopi Kono...")

        async with httpx.AsyncClient(timeout=15.0) as client:
            for p in products:
                source_url = PRODUCT_IMAGE_SOURCES.get(p.name)
                if not source_url:
                    print(f"No source image configured for {p.name}, skipping.")
                    continue

                # Check if product already has an existing valid image file on disk
                if p.image_url and os.path.exists(p.image_url.lstrip("/")):
                    print(f"Product {p.name} already has image on disk: {p.image_url}")
                    continue

                slug = p.name.lower().replace(" ", "_").replace("(", "").replace(")", "")
                filename = f"prod_{TENANT_ID}_{slug}.jpg"
                filepath = os.path.join("storage", "products", filename)

                try:
                    resp = await client.get(source_url)
                    if resp.status_code == 200:
                        raw_img = Image.open(io.BytesIO(resp.content))
                        if raw_img.mode != "RGB":
                            raw_img = raw_img.convert("RGB")
                        square_img = crop_to_square(raw_img, size=600)
                        square_img.save(filepath, format="JPEG", quality=85)

                        image_url = f"/storage/products/{filename}"
                        p.image_url = image_url
                        print(f"Saved & linked image for {p.name}: {image_url}")
                    else:
                        print(f"Failed to download image for {p.name}: HTTP {resp.status_code}")
                except Exception as e:
                    print(f"Error processing image for {p.name}: {e}")

        await db.commit()
        print("\nAll product images successfully saved and updated in DB!")

if __name__ == "__main__":
    asyncio.run(main())
