import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database import get_engine
from app.database.connection import get_session_factory
from app.models.payment_gateway import MidtransPayment
from app.models.customer_order import CustomerOrder
from app.services.midtrans_payment_service import MidtransPaymentService
from app.api.v1.store import _record_paid_order

async def main():
    factory = get_session_factory()
    async with factory() as db:
        payment = await db.get(MidtransPayment, '084ac01b-99bf-4bb4-86af-8512f2d39011')
        print("PAYMENT IN DB:", payment.id, payment.order_id, payment.status)
        
        service = MidtransPaymentService(db)
        res = await service.get_transaction_status(payment)
        print("STATUS FROM MIDTRANS API:", res.status, res.midtrans_transaction_id)
        
        order = await db.get(CustomerOrder, 'd9ac3898-5e8d-4484-82b9-3e50b44d8b7f')
        print("ORDER BEFORE:", order.id, order.status, order.payment_status)
        
        if res.status == "SUCCESS":
            await _record_paid_order(db, order, res)
            await db.commit()
            print("ORDER AFTER:", order.id, order.status, order.payment_status)

if __name__ == "__main__":
    asyncio.run(main())
