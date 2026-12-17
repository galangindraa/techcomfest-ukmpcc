import sys
sys.path.insert(0, ".")
import os
import asyncio
from sqlalchemy import select

async def main():
    from app.database.connection import get_session_factory
    from app.models.product import Product

    factory = get_session_factory()
    async with factory() as session:
        res = await session.execute(select(Product))
        prods = res.scalars().all()
        with_img = [p for p in prods if p.image_url]
        print(f"Total products: {len(prods)}, with image_url: {len(with_img)}")
        for p in with_img:
            print(f"  [{p.tenant_id}] {p.name}: {p.image_url}")

if __name__ == "__main__":
    asyncio.run(main())
