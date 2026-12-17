import uuid
from decimal import Decimal
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_finance_transactions_and_recipe_auto_deduction(async_client: AsyncClient):
    """
    Tests:
    1. Recording business expenses.
    2. Setting up finished product with BOM recipe.
    3. Recording sales income and verifying automatic raw material stock deduction.
    4. Financial aggregate calculations (income, expense, net difference).
    """
    # 1. Register owner & get tenant token
    email = f"finance_owner_{uuid.uuid4().hex[:6]}@mitra.id"
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Finance Head",
            "email": email,
            "password": "Password123!",
            "business_name": "Kedai Kopi Berkah",
            "business_type": "coffee_shop",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # 2. Record Expense: Beli Perlengkapan Kasir Rp 50.000
    expense_payload = {
        "transaction_type": "expense",
        "category": "operational",
        "total_amount": "50000.00",
        "payment_method": "cash",
        "description": "Beli kertas thermal kasir",
        "source": "manual",
        "items": [
            {
                "item_name": "Kertas Thermal",
                "quantity": "5.000",
                "unit": "roll",
                "unit_price": "10000.00",
            }
        ],
    }
    exp_res = await async_client.post("/api/v1/finance/expense", headers=headers, json=expense_payload)
    assert exp_res.status_code == 201
    exp_data = exp_res.json()
    assert exp_data["transaction_type"] == "expense"
    assert Decimal(str(exp_data["total_amount"])) == Decimal("50000.00")
    assert exp_data["transaction_number"].startswith("EX-")

    # 3. Create raw materials for recipe
    # Raw material 1: Biji Kopi (5 kg)
    beans_res = await async_client.post(
        "/api/v1/inventory",
        headers=headers,
        json={
            "name": "Biji Robusta",
            "sku": f"ROB-{uuid.uuid4().hex[:4].upper()}",
            "category": "raw_material",
            "product_type": "raw_material",
            "unit": "kg",
            "purchase_price": "60000.00",
            "initial_stock": "5.000",
            "minimum_stock": "1.000",
        },
    )
    beans_id = beans_res.json()["id"]

    # Raw material 2: Susu UHT (10 liter)
    milk_res = await async_client.post(
        "/api/v1/inventory",
        headers=headers,
        json={
            "name": "Susu UHT",
            "sku": f"MILK-{uuid.uuid4().hex[:4].upper()}",
            "category": "raw_material",
            "product_type": "raw_material",
            "unit": "liter",
            "purchase_price": "18000.00",
            "initial_stock": "10.000",
            "minimum_stock": "2.000",
        },
    )
    milk_id = milk_res.json()["id"]

    # 4. Create finished beverage product: Kopi Susu Gula Aren
    beverage_res = await async_client.post(
        "/api/v1/inventory",
        headers=headers,
        json={
            "name": "Kopi Susu Aren",
            "sku": f"KSU-{uuid.uuid4().hex[:4].upper()}",
            "category": "beverage",
            "product_type": "finished_goods",
            "unit": "cup",
            "selling_price": "18000.00",
            "initial_stock": "0.000",
            "minimum_stock": "0.000",
        },
    )
    beverage_id = beverage_res.json()["id"]

    # 5. Create Recipe: 1 cup Kopi Susu Aren requires 0.020 kg Biji Robusta and 0.150 liter Susu UHT
    recipe_res = await async_client.post(
        f"/api/v1/inventory/{beverage_id}/recipe",
        headers=headers,
        json={
            "name": "Resep Standar Kopi Susu Aren",
            "items": [
                {"ingredient_id": beans_id, "quantity_required": "0.020", "unit": "kg"},
                {"ingredient_id": milk_id, "quantity_required": "0.150", "unit": "liter"},
            ],
        },
    )
    assert recipe_res.status_code == 201

    # 6. Record Income: Sale of 2 cups Kopi Susu Aren @ 18,000 = 36,000 IDR
    sale_payload = {
        "transaction_type": "income",
        "category": "sales",
        "payment_method": "qris",
        "description": "Penjualan 2 cup Kopi Susu Aren",
        "source": "pos",
        "items": [
            {
                "product_id": beverage_id,
                "item_name": "Kopi Susu Aren",
                "quantity": "2.000",
                "unit": "cup",
                "unit_price": "18000.00",
            }
        ],
    }
    income_res = await async_client.post("/api/v1/finance/income", headers=headers, json=sale_payload)
    assert income_res.status_code == 201
    income_data = income_res.json()
    assert Decimal(str(income_data["total_amount"])) == Decimal("36000.00")
    assert income_data["transaction_number"].startswith("IN-")

    # 7. VERIFY AUTOMATIC STOCK DEDUCTION:
    # Biji Robusta was 5.000 kg, used 2 * 0.020 = 0.040 kg -> remaining must be 4.960 kg
    beans_check = await async_client.get(f"/api/v1/inventory/{beans_id}", headers=headers)
    assert Decimal(str(beans_check.json()["current_stock"])) == Decimal("4.960")

    # Susu UHT was 10.000 liter, used 2 * 0.150 = 0.300 liter -> remaining must be 9.700 liter
    milk_check = await async_client.get(f"/api/v1/inventory/{milk_id}", headers=headers)
    assert Decimal(str(milk_check.json()["current_stock"])) == Decimal("9.700")

    # 8. Check Financial Summary
    now_iso = "2026-01-01T00:00:00"
    future_iso = "2026-12-31T23:59:59"
    sum_res = await async_client.get(
        f"/api/v1/finance/summary?start_date={now_iso}&end_date={future_iso}",
        headers=headers,
    )
    assert sum_res.status_code == 200
    summary = sum_res.json()
    assert Decimal(str(summary["total_income"])) == Decimal("36000.00")
    assert Decimal(str(summary["total_expense"])) == Decimal("50000.00")
    assert Decimal(str(summary["net_difference"])) == Decimal("-14000.00")
