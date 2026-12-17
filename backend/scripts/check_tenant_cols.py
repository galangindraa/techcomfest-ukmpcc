import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database import get_engine
from sqlalchemy import inspect

async def main():
    engine = get_engine()
    async with engine.connect() as conn:
        def get_cols(sync_conn):
            insp = inspect(sync_conn)
            return [c["name"] for c in insp.get_columns("tenants")]
        cols = await conn.run_sync(get_cols)
        print("COLS:", cols)

if __name__ == "__main__":
    asyncio.run(main())
