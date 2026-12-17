import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database.connection import get_session_factory
from app.services.merchant_resolver import MerchantResolver
from app.integrations.midtrans.client import MidtransClient
import uuid

async def main():
    factory = get_session_factory()
    async with factory() as db:
        resolver = MerchantResolver(db)
        creds = await resolver.resolve("CAFE_ORDER", "2115b857-2407-4812-8f5f-cb0f618ebbce")
        client = MidtransClient(creds)
        
        # Test BCA VA
        test_order_id = f"TEST-BCA-{uuid.uuid4().hex[:12]}"
        payload = {
            "payment_type": "bank_transfer",
            "transaction_details": {
                "order_id": test_order_id,
                "gross_amount": 35000,
            },
            "bank_transfer": {
                "bank": "bca"
            }
        }
        res = await client._request("POST", f"{client.api_base}/v2/charge", json=payload)
        print("BCA VA RESULT:", res.get("status_code"), res.get("status_message"), res.get("va_numbers"))

if __name__ == "__main__":
    asyncio.run(main())
