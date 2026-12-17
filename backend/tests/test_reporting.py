import uuid
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_reporting_and_excel_export(async_client: AsyncClient):
    """
    Tests:
    1. Daily, weekly, monthly report endpoints.
    2. Expense breakdown by category.
    3. Top selling products aggregation.
    4. Multi-sheet Excel report generation and download.
    """
    # 1. Register owner & get tenant token
    email = f"report_owner_{uuid.uuid4().hex[:6]}@mitra.id"
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Report Manager",
            "email": email,
            "password": "Password123!",
            "business_name": "Cafe Bintang Kejora",
            "business_type": "cafe",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # 2. Seed an income transaction & an expense transaction
    await async_client.post(
        "/api/v1/finance/income",
        headers=headers,
        json={
            "transaction_type": "income",
            "category": "sales",
            "total_amount": "150000.00",
            "payment_method": "cash",
            "description": "Penjualan paket sarapan",
            "items": [
                {"item_name": "Paket Roti & Kopi", "quantity": "5.000", "unit": "porsi", "unit_price": "30000.00"}
            ],
        },
    )

    await async_client.post(
        "/api/v1/finance/expense",
        headers=headers,
        json={
            "transaction_type": "expense",
            "category": "utilities",
            "total_amount": "45000.00",
            "payment_method": "transfer",
            "description": "Tagihan listrik harian",
            "items": [
                {"item_name": "Token Listrik", "quantity": "1.000", "unit": "pcs", "unit_price": "45000.00"}
            ],
        },
    )

    # 3. Test Daily Report
    daily_res = await async_client.get("/api/v1/reports/daily", headers=headers)
    assert daily_res.status_code == 200
    daily_data = daily_res.json()
    assert daily_data["period_type"] == "daily"
    assert "total_income" in daily_data
    assert "total_expense" in daily_data

    # 4. Test Weekly Report
    weekly_res = await async_client.get("/api/v1/reports/weekly", headers=headers)
    assert weekly_res.status_code == 200
    assert weekly_res.json()["period_type"] == "weekly"

    # 5. Test Monthly Report
    monthly_res = await async_client.get("/api/v1/reports/monthly?year=2026&month=11", headers=headers)
    assert monthly_res.status_code == 200
    assert monthly_res.json()["period_type"] == "monthly"

    # 6. Test Expense Breakdown & Top Products
    start_iso = "2026-01-01T00:00:00"
    end_iso = "2026-12-31T23:59:59"
    breakdown_res = await async_client.get(
        f"/api/v1/reports/expense-breakdown?start_date={start_iso}&end_date={end_iso}",
        headers=headers,
    )
    assert breakdown_res.status_code == 200
    breakdowns = breakdown_res.json()
    assert len(breakdowns) >= 1
    assert any(b["category"] == "utilities" for b in breakdowns)

    top_res = await async_client.get(
        f"/api/v1/reports/top-products?start_date={start_iso}&end_date={end_iso}",
        headers=headers,
    )
    assert top_res.status_code == 200
    top_items = top_res.json()
    assert len(top_items) >= 1
    assert top_items[0]["product_name"] == "Paket Roti & Kopi"

    # 7. Test Excel Export
    excel_res = await async_client.get(
        f"/api/v1/reports/export/excel?start_date={start_iso}&end_date={end_iso}",
        headers=headers,
    )
    assert excel_res.status_code == 200
    assert "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" in excel_res.headers["content-type"]
    assert len(excel_res.content) > 1000  # Valid binary Excel file
