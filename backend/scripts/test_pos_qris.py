import sys
sys.path.insert(0, "backend")
import asyncio
from decimal import Decimal
from app.database.connection import get_engine
from sqlalchemy.ext.asyncio import AsyncSession
from app.services.midtrans_payment_service import MidtransPaymentService

async def test_qris():
    engine = get_engine()
    async with AsyncSession(engine) as session:
        svc = MidtransPaymentService(session)
        res = await svc.create_core_api_charge(
            tenant_id="ea3deab9-0c31-4bee-82ee-6f85de7f70fd",
            payment_type="POS_ORDER",
            payment_method="qris",
            amount=Decimal("25000"),
            description="Test POS QRIS MITRA Resto",
            customer_details={"first_name": "Test Customer"}
        )
        print("QRIS SUCCESS!")
        print("Order ID:", res["order_id"])
        print("QR Code URL:", res.get("qr_code_url"))
        print("Status:", res["status"])

asyncio.run(test_qris())
