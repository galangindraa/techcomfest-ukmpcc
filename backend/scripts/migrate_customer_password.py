import asyncio
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database.connection import get_engine
from sqlalchemy import text

async def main():
    engine = get_engine()
    async with engine.begin() as conn:
        # Check if password_hash exists
        res = await conn.execute(text("SHOW COLUMNS FROM store_customers LIKE 'password_hash'"))
        row = res.fetchone()
        if not row:
            print("Adding password_hash column to store_customers...")
            await conn.execute(text("ALTER TABLE store_customers ADD COLUMN password_hash VARCHAR(255) NULL AFTER email"))
            print("Column password_hash added successfully.")
        else:
            print("Column password_hash already exists.")

if __name__ == "__main__":
    asyncio.run(main())
