import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database import get_engine
from sqlalchemy import text

async def main():
    engine = get_engine()
    async with engine.connect() as conn:
        res = await conn.execute(text("SELECT id, order_number, customer_name, customer_phone, status, payment_status, total_amount, created_at FROM customer_orders ORDER BY created_at DESC LIMIT 5"))
        print("CUSTOMER ORDERS:")
        for r in res.fetchall():
            print("ORDER:", r)
            
        res2 = await conn.execute(text("SELECT id, business_reference_id, status, amount, transaction_id, created_at FROM midtrans_payments ORDER BY created_at DESC LIMIT 5"))
        print("\nMIDTRANS PAYMENTS:")
        for r in res2.fetchall():
            print("PAYMENT:", r)

if __name__ == "__main__":
    asyncio.run(main())
