import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database.connection import get_session_factory
from app.services.merchant_resolver import MerchantResolver
from app.integrations.midtrans.client import MidtransClient

async def main():
    factory = get_session_factory()
    async with factory() as db:
        resolver = MerchantResolver(db)
        # Resolve for Kopi Kono tenant
        creds = await resolver.resolve("CAFE_ORDER", "2115b857-2407-4812-8f5f-cb0f618ebbce")
        print("Resolved creds:", creds.environment, creds.merchant_id, creds.client_key[:10])
        
        client = MidtransClient(creds)
        
        # Test QRIS charge
        import uuid
        test_order_id = f"TEST-QRIS-{uuid.uuid4().hex[:12]}"
        payload = {
            "payment_type": "qris",
            "transaction_details": {
                "order_id": test_order_id,
                "gross_amount": 25000,
            },
            "qris": {
                "acquirer": "gopay"
            }
        }
        res = await client._request("POST", f"{client.api_base}/v2/charge", json=payload)
        print("QRIS CHARGE RESULT:", res.get("status_code"), res.get("status_message"), res.get("transaction_id"))
        print("ACTIONS:", res.get("actions"))
        print("QR STRING:", res.get("qr_string")[:30] if res.get("qr_string") else None)

if __name__ == "__main__":
    asyncio.run(main())
