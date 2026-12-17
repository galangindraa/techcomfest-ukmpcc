import io
import random
import uuid
from decimal import Decimal
from PIL import Image
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_multi_agent_system_and_ai_endpoints(async_client: AsyncClient):
    """
    Tests:
    1. Orchestrator intent classification and agent routing (Finance, Inventory, Reporting, Supplier).
    2. LangGraph state transitions and execution.
    3. AI Chat endpoint (/api/v1/ai/chat).
    4. Receipt OCR image upload (/api/v1/ai/chat/image) and confirmation workflow.
    5. WAHA WhatsApp webhook inbound processing.
    """
    # 1. Register owner & get tenant token
    email = f"agent_owner_{uuid.uuid4().hex[:6]}@mitra.id"
    phone = f"0812{random.randint(10000000, 99999999)}"
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Operator Owner",
            "email": email,
            "password": "Password123!",
            "phone_number": phone,
            "business_name": "Kopi AI Juara",
            "business_type": "coffee_shop",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # Seed product: Biji Kopi
    await async_client.post(
        "/api/v1/inventory",
        headers=headers,
        json={
            "name": "Biji Kopi",
            "sku": f"BEANS-{uuid.uuid4().hex[:4].upper()}",
            "category": "raw_material",
            "product_type": "raw_material",
            "unit": "kg",
            "purchase_price": "85000.00",
            "initial_stock": "5.000",
            "minimum_stock": "2.000",
        },
    )

    # 2. Test AI Chat: Expense Intent ("Beli biji kopi 2 kg seharga 170 ribu")
    chat_exp = await async_client.post(
        "/api/v1/ai/chat",
        headers=headers,
        json={"message": "Beli biji kopi 2 kg seharga 170 ribu"},
    )
    assert chat_exp.status_code == 200
    exp_reply = chat_exp.json()
    assert exp_reply["intent"] == "finance_expense"
    assert exp_reply["agent"] == "finance_agent"
    assert "Pengeluaran" in exp_reply["response"]
    assert "170.000" in exp_reply["response"]

    # 3. Test AI Chat: Inventory Stock Query ("Berapa stok biji kopi sekarang?")
    chat_stock = await async_client.post(
        "/api/v1/ai/chat",
        headers=headers,
        json={"message": "Berapa stok biji kopi sekarang?"},
    )
    assert chat_stock.status_code == 200
    stock_reply = chat_stock.json()
    assert stock_reply["intent"] == "inventory_inquiry"
    assert stock_reply["agent"] == "inventory_agent"
    assert "Biji Kopi" in stock_reply["response"]

    # 4. Test AI Chat: Reporting Intent ("Berapa pemasukan minggu ini?")
    chat_rep = await async_client.post(
        "/api/v1/ai/chat",
        headers=headers,
        json={"message": "Berapa pemasukan minggu ini?"},
    )
    assert chat_rep.status_code == 200
    rep_reply = chat_rep.json()
    assert rep_reply["intent"] == "reporting_summary"
    assert rep_reply["agent"] == "reporting_agent"
    assert "Laporan" in rep_reply["response"]

    # 4b. Test AI Chat: Inventory Prediction Intent ("Coba prediksi bahan baku apa yang akan habis minggu depan")
    chat_pred = await async_client.post(
        "/api/v1/ai/chat",
        headers=headers,
        json={"message": "Coba prediksi bahan baku apa yang akan habis minggu depan"},
    )
    assert chat_pred.status_code == 200
    pred_reply = chat_pred.json()
    assert pred_reply["intent"] == "inventory_prediction"
    assert pred_reply["agent"] == "inventory_agent"
    assert "Prediksi" in pred_reply["response"] or "aman" in pred_reply["response"]

    # 5. Test AI Chat: Supplier PO Draft ("Tolong siapkan pemesanan stok ke supplier")
    # First seed supplier
    await async_client.post(
        "/api/v1/suppliers",
        headers=headers,
        json={"name": "Supplier Utama Kopi", "phone_number": "08123456789"},
    )

    chat_po = await async_client.post(
        "/api/v1/ai/chat",
        headers=headers,
        json={"message": "Tolong siapkan pemesanan stok ke supplier"},
    )
    assert chat_po.status_code == 200
    po_reply = chat_po.json()
    assert po_reply["intent"] == "procurement_inquiry"
    assert po_reply["agent"] == "supplier_agent"
    assert po_reply["requires_approval"] is True
    assert "Purchase Order" in po_reply["response"]

    # 6. Test Receipt Image OCR Upload & Confirmation
    # Create a small valid test image in memory with Pillow
    img = Image.new("RGB", (200, 200), color="white")
    img_byte_arr = io.BytesIO()
    img.save(img_byte_arr, format="JPEG")
    img_bytes = img_byte_arr.getvalue()

    files = {"file": ("nota_belanja.jpg", img_bytes, "image/jpeg")}
    ocr_res = await async_client.post("/api/v1/ai/chat/image", headers=headers, files=files)
    assert ocr_res.status_code == 200
    ocr_data = ocr_res.json()
    assert "receipt_id" in ocr_data
    assert "total_amount" in ocr_data
    receipt_id = ocr_data["receipt_id"]

    # Confirm receipt expense
    confirm_res = await async_client.post(f"/api/v1/ai/chat/image/{receipt_id}/confirm", headers=headers)
    assert confirm_res.status_code == 200
    assert confirm_res.json()["status"] == "confirmed"

    # 7. Test WAHA WhatsApp Webhook Inbound (requires webhook secret)
    from app.config import get_settings
    settings = get_settings()
    wh_secret = (
        settings.WHATSAPP_APP_SECRET
        or settings.WAHA_API_KEY
        or settings.WHATSAPP_VERIFY_TOKEN
    )
    wa_webhook_payload = {
        "event": "message",
        "payload": {
            "id": f"msg_{uuid.uuid4().hex}",
            "from": f"{phone}@c.us",
            "body": "Berapa stok biji kopi sekarang?",
            "hasMedia": False,
        },
    }
    unauth_wa = await async_client.post("/api/v1/integrations/whatsapp/webhook", json=wa_webhook_payload)
    assert unauth_wa.status_code == 401

    wa_res = await async_client.post(
        "/api/v1/integrations/whatsapp/webhook",
        json=wa_webhook_payload,
        headers={"X-Webhook-Secret": wh_secret},
    )
    assert wa_res.status_code == 200
    wa_data = wa_res.json()
    assert wa_data["status"] == "success"
    assert wa_data["intent"] == "inventory_inquiry"
    assert "reply" not in wa_data
