import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database import get_engine
from sqlalchemy import text

async def main():
    engine = get_engine()
    async with engine.begin() as conn:
        # Check if column exists
        res = await conn.execute(text("SHOW COLUMNS FROM tenants LIKE 'store_text_color'"))
        col = res.fetchone()
        if not col:
            print("Adding store_text_color to tenants...")
            await conn.execute(text("ALTER TABLE tenants ADD COLUMN store_text_color VARCHAR(20) DEFAULT '#0f172a'"))
            print("Added store_text_color successfully.")
        else:
            print("store_text_color already exists.")
            
        # Update Kopi Kono tenant default if needed
        await conn.execute(text("UPDATE tenants SET store_accent_color = '#dc2626' WHERE store_accent_color IS NULL"))
        await conn.execute(text("UPDATE tenants SET store_page_bg = '#f8fafc' WHERE store_page_bg IS NULL OR store_page_bg = '#fbf9f5'"))
        await conn.execute(text("UPDATE tenants SET store_text_color = '#0f172a' WHERE store_text_color IS NULL"))
        print("Updated tenant color defaults.")

if __name__ == "__main__":
    asyncio.run(main())
