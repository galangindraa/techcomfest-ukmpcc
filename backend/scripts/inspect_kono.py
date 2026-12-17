import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database import get_engine
from sqlalchemy import text

async def main():
    engine = get_engine()
    async with engine.connect() as conn:
        res = await conn.execute(text("SELECT id, business_name, store_accent_color, store_page_bg, store_text_color FROM tenants WHERE business_name LIKE '%kono%' OR business_name LIKE '%kopi%'"))
        rows = res.fetchall()
        for r in rows:
            print("TENANT:", r)

if __name__ == "__main__":
    asyncio.run(main())
