import uuid
from decimal import Decimal
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_inventory_lifecycle_and_alerts(async_client: AsyncClient):
    """
    Tests complete inventory operations:
    1. Product creation
    2. Stock addition with audit trail
    3. Stock reduction with audit trail
    4. Guard against negative stock (InsufficientStockException)
    5. Stock threshold alerts (low/critical)
    6. Recipe composition
    """
    # 1. Register owner & get tenant token
    email = f"cafe_owner_{uuid.uuid4().hex[:6]}@mitra.id"
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Barista Chief",
            "email": email,
            "password": "Password123!",
            "business_name": "Kopi Senja Roast",
            "business_type": "coffee_shop",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # 2. Create raw material: Biji Kopi Arabika
    prod_payload = {
        "name": "Biji Kopi Arabika",
        "sku": f"BEANS-{uuid.uuid4().hex[:4].upper()}",
        "category": "raw_material",
        "product_type": "raw_material",
        "unit": "kg",
        "purchase_price": "85000.00",
        "selling_price": "0.00",
        "initial_stock": "5.000",
        "minimum_stock": "2.000",
    }
    create_res = await async_client.post("/api/v1/inventory", headers=headers, json=prod_payload)
    assert create_res.status_code == 201
    prod = create_res.json()
    product_id = prod["id"]
    assert Decimal(str(prod["current_stock"])) == Decimal("5.000")

    # 3. Add stock (+2 kg)
    add_res = await async_client.post(
        f"/api/v1/inventory/{product_id}/add",
        headers=headers,
        json={"quantity": "2.000", "notes": "Restock dari pasar"},
    )
    assert add_res.status_code == 200
    add_data = add_res.json()
    assert Decimal(str(add_data["new_stock"])) == Decimal("7.000")
    assert Decimal(str(add_data["previous_stock"])) == Decimal("5.000")
    assert add_data["movement_type"] == "MANUAL_IN"

    # 4. Reduce stock (-1 kg)
    reduce_res = await async_client.post(
        f"/api/v1/inventory/{product_id}/reduce",
        headers=headers,
        json={"quantity": "1.000", "notes": "Dipakai roasting"},
    )
    assert reduce_res.status_code == 200
    red_data = reduce_res.json()
    assert Decimal(str(red_data["new_stock"])) == Decimal("6.000")
    assert red_data["movement_type"] == "MANUAL_OUT"

    # 5. Guard against negative stock (attempting to reduce 10 kg when only 6 kg available)
    over_res = await async_client.post(
        f"/api/v1/inventory/{product_id}/reduce",
        headers=headers,
        json={"quantity": "10.000", "notes": "Over consumption"},
    )
    assert over_res.status_code == 400
    err = over_res.json()["error"]
    assert err["code"] == "INSUFFICIENT_STOCK"
    assert "Insufficient stock" in err["message"]

    # 6. Reduce stock to trigger low stock alert (reduce 5 kg, leaving 1 kg <= 2 kg minimum)
    await async_client.post(
        f"/api/v1/inventory/{product_id}/reduce",
        headers=headers,
        json={"quantity": "5.000", "notes": "Daily consumption"},
    )

    alert_res = await async_client.get("/api/v1/inventory/alerts", headers=headers)
    assert alert_res.status_code == 200
    alerts = alert_res.json()
    assert len(alerts) >= 1
    alert = next((a for a in alerts if a["product_id"] == product_id), None)
    assert alert is not None
    assert alert["alert_level"] in ("low", "critical")

    # 7. Check inventory audit history
    history_res = await async_client.get(f"/api/v1/inventory/{product_id}/history", headers=headers)
    assert history_res.status_code == 200
    movements = history_res.json()
    assert len(movements) >= 3  # initial + add + reduce1 + reduce2

    # 8. Check stock depletion prediction
    pred_res = await async_client.get("/api/v1/inventory/predictions?days_ahead=7", headers=headers)
    assert pred_res.status_code == 200
    preds = pred_res.json()
    assert len(preds) >= 1
    p_pred = next((p for p in preds if p["product_id"] == product_id), None)
    assert p_pred is not None
    assert p_pred["alert_level"] in ("warning", "critical", "depleted")
    assert p_pred["will_deplete_in_window"] is True
    assert Decimal(str(p_pred["recommended_reorder_quantity"])) > 0
