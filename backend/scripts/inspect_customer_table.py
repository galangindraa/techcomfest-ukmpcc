import asyncio
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database.connection import get_engine
from sqlalchemy import text

async def main():
    engine = get_engine()
    async with engine.connect() as conn:
        res = await conn.execute(text("DESCRIBE store_customers"))
        for row in res.fetchall():
            print(row)

if __name__ == "__main__":
    asyncio.run(main())
