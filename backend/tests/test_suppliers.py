import uuid
from decimal import Decimal
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_supplier_procurement_and_po_lifecycle(async_client: AsyncClient):
    """
    Tests:
    1. Supplier creation and product catalog mapping.
    2. Purchase order draft creation (PENDING_APPROVAL).
    3. Explicit Owner approval requirement before receipt.
    4. Receiving purchase order and verifying automatic inventory stock increment with audit trail.
    """
    # 1. Register owner & get tenant token
    email = f"procurement_owner_{uuid.uuid4().hex[:6]}@mitra.id"
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Procurement Head",
            "email": email,
            "password": "Password123!",
            "business_name": "Roastery Sumber Rejeki",
            "business_type": "coffee_shop",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # 2. Create raw material product with zero initial stock
    prod_res = await async_client.post(
        "/api/v1/inventory",
        headers=headers,
        json={
            "name": "Kopi Robusta Lampung",
            "sku": f"ROB-LMP-{uuid.uuid4().hex[:4].upper()}",
            "category": "raw_material",
            "product_type": "raw_material",
            "unit": "kg",
            "purchase_price": "55000.00",
            "initial_stock": "0.000",
            "minimum_stock": "5.000",
        },
    )
    product_id = prod_res.json()["id"]

    # 3. Create Supplier
    supplier_payload = {
        "name": "PT Mitra Kopi Nusantara",
        "contact_person": "Pak Hendra",
        "phone_number": "081987654321",
        "address": "Jl. Kopi No. 10, Bandar Lampung",
    }
    sup_res = await async_client.post("/api/v1/suppliers", headers=headers, json=supplier_payload)
    assert sup_res.status_code == 201
    supplier_id = sup_res.json()["id"]

    # 4. Link product to supplier
    link_res = await async_client.post(
        f"/api/v1/suppliers/{supplier_id}/products",
        headers=headers,
        json={
            "product_id": product_id,
            "supplier_price": "55000.00",
            "minimum_order_quantity": "5.000",
            "estimated_lead_time_days": 2,
        },
    )
    assert link_res.status_code == 201

    # 5. Create Purchase Order draft: 10 kg Kopi Robusta Lampung @ 55,000 = 550,000 IDR
    po_payload = {
        "supplier_id": supplier_id,
        "items": [
            {
                "product_id": product_id,
                "quantity": "10.000",
                "unit_price": "55000.00",
            }
        ],
        "notes": "Pemesanan restock rutin mingguan",
    }
    po_res = await async_client.post("/api/v1/purchase-orders", headers=headers, json=po_payload)
    assert po_res.status_code == 201
    po = po_res.json()
    po_id = po["id"]
    assert po["status"] == "PENDING_APPROVAL"
    assert Decimal(str(po["total_amount"])) == Decimal("550000.00")

    # 6. Attempting to receive unapproved PO must fail
    bad_rcv = await async_client.post(f"/api/v1/purchase-orders/{po_id}/receive", headers=headers)
    assert bad_rcv.status_code == 422
    assert "status" in bad_rcv.json()["error"]["message"]

    # 7. Owner approves purchase order
    approve_res = await async_client.post(f"/api/v1/purchase-orders/{po_id}/approve", headers=headers)
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "APPROVED"

    # 8. Receive goods upon physical delivery
    receive_res = await async_client.post(f"/api/v1/purchase-orders/{po_id}/receive", headers=headers)
    assert receive_res.status_code == 200
    assert receive_res.json()["status"] == "RECEIVED"

    # 9. CRITICAL VERIFICATION:
    # Product stock must have automatically increased from 0.000 to 10.000 kg!
    prod_check = await async_client.get(f"/api/v1/inventory/{product_id}", headers=headers)
    assert Decimal(str(prod_check.json()["current_stock"])) == Decimal("10.000")

    # Verify inventory movement record with type "PURCHASE"
    movements_res = await async_client.get(f"/api/v1/inventory/{product_id}/history", headers=headers)
    movements = movements_res.json()
    purchase_movement = next((m for m in movements if m["movement_type"] == "PURCHASE"), None)
    assert purchase_movement is not None
    assert Decimal(str(purchase_movement["quantity"])) == Decimal("10.000")
    assert Decimal(str(purchase_movement["new_stock"])) == Decimal("10.000")
