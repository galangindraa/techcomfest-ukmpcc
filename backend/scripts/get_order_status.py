import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database.connection import get_session_factory
from app.models.customer_order import CustomerOrder

async def main():
    factory = get_session_factory()
    async with factory() as db:
        order = await db.get(CustomerOrder, 'd9ac3898-5e8d-4484-82b9-3e50b44d8b7f')
        if order:
            print(f"ORDER {order.order_number}: status={order.status}, payment_status={order.payment_status}")
        else:
            print("Order not found")

if __name__ == "__main__":
    asyncio.run(main())
