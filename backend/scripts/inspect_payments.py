import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database import get_engine
from sqlalchemy import text

async def main():
    engine = get_engine()
    async with engine.connect() as conn:
        res = await conn.execute(text("SHOW COLUMNS FROM midtrans_payments"))
        print("COLS:", [r[0] for r in res.fetchall()])
        
        res2 = await conn.execute(text("SELECT id, order_id, business_reference_id, status, amount, snap_token FROM midtrans_payments WHERE business_reference_id = 'd9ac3898-5e8d-4484-82b9-3e50b44d8b7f'"))
        rows = res2.fetchall()
        print("PAYMENTS FOR ORDER:", rows)

if __name__ == "__main__":
    asyncio.run(main())
