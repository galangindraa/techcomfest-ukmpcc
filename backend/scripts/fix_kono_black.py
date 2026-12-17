import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database import get_engine
from sqlalchemy import text

async def main():
    engine = get_engine()
    async with engine.begin() as conn:
        await conn.execute(text("UPDATE tenants SET store_accent_color = '#dc2626' WHERE business_name = 'Kopi Kono' OR store_accent_color = '#000000'"))
        print("Updated Kopi Kono accent color to #dc2626")

if __name__ == "__main__":
    asyncio.run(main())
