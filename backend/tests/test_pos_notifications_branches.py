import uuid
from decimal import Decimal
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_branch_crud_full(async_client: AsyncClient):
    """Tests Branch CRUD: create, list, get single, update, delete."""
    # 1. Register owner
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Branch Tester",
            "email": f"branch_{uuid.uuid4().hex[:6]}@mitra.id",
            "password": "Password123!",
            "business_name": "Kopi Cabang",
            "business_type": "coffee_shop",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # 2. Create branch
    c_res = await async_client.post(
        "/api/v1/branches",
        headers=headers,
        json={"name": "Cabang Sudirman", "code": "SDR", "address": "Jl. Sudirman No 1"},
    )
    assert c_res.status_code == 201
    branch_id = c_res.json()["id"]

    # 3. Get single branch
    g_res = await async_client.get(f"/api/v1/branches/{branch_id}", headers=headers)
    assert g_res.status_code == 200
    assert g_res.json()["name"] == "Cabang Sudirman"

    # 4. Update branch
    u_res = await async_client.patch(
        f"/api/v1/branches/{branch_id}",
        headers=headers,
        json={"name": "Cabang Sudirman Baru"},
    )
    assert u_res.status_code == 200
    assert u_res.json()["name"] == "Cabang Sudirman Baru"

    # 5. Delete branch
    d_res = await async_client.delete(f"/api/v1/branches/{branch_id}", headers=headers)
    assert d_res.status_code == 204

    # Verify deleted
    g_res2 = await async_client.get(f"/api/v1/branches/{branch_id}", headers=headers)
    assert g_res2.status_code == 404


@pytest.mark.asyncio
async def test_employee_management_role_and_removal(async_client: AsyncClient):
    """Tests Employee Management: add, update role, remove member."""
    # 1. Register owner
    owner_res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Owner Boss",
            "email": f"owner_{uuid.uuid4().hex[:6]}@mitra.id",
            "password": "Password123!",
            "business_name": "Toko Karyawan",
        },
    )
    assert owner_res.status_code == 201
    owner_token = owner_res.json()["access_token"]
    tenant_id = owner_res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {owner_token}", "X-Tenant-ID": tenant_id}

    # 2. Register a staff user
    staff_email = f"staff_{uuid.uuid4().hex[:6]}@mitra.id"
    await async_client.post(
        "/api/v1/auth/register",
        json={"name": "Staff Andi", "email": staff_email, "password": "Password123!"},
    )

    # 3. Add to tenant as CASHIER
    add_res = await async_client.post(
        f"/api/v1/tenants/{tenant_id}/members",
        headers=headers,
        json={"email": staff_email, "role": "CASHIER"},
    )
    assert add_res.status_code == 201
    member_id = add_res.json()["id"]
    assert add_res.json()["role"] == "CASHIER"

    # 4. Update role to ADMIN
    up_res = await async_client.patch(
        f"/api/v1/tenants/{tenant_id}/members/{member_id}",
        headers=headers,
        json={"role": "ADMIN"},
    )
    assert up_res.status_code == 200
    assert up_res.json()["role"] == "ADMIN"

    # 5. Remove member
    del_res = await async_client.delete(
        f"/api/v1/tenants/{tenant_id}/members/{member_id}",
        headers=headers,
    )
    assert del_res.status_code == 204


@pytest.mark.asyncio
async def test_pos_checkout_flow(async_client: AsyncClient):
    """Tests POS product catalog browsing and checkout with change calculation."""
    # 1. Register owner
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "POS Cashier Boss",
            "email": f"pos_{uuid.uuid4().hex[:6]}@mitra.id",
            "password": "Password123!",
            "business_name": "Cafe POS Cepat",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # 2. Seed retail product
    p_res = await async_client.post(
        "/api/v1/inventory",
        headers=headers,
        json={
            "name": "Kripik Singkong",
            "sku": f"SNACK-{uuid.uuid4().hex[:4].upper()}",
            "category": "snack",
            "product_type": "retail",
            "unit": "pack",
            "purchase_price": "10000.00",
            "selling_price": "15000.00",
            "initial_stock": "50.000",
            "minimum_stock": "5.000",
        },
    )
    assert p_res.status_code == 201
    prod_id = p_res.json()["id"]

    # 3. Get POS products
    pos_p_res = await async_client.get("/api/v1/pos/products", headers=headers)
    assert pos_p_res.status_code == 200
    assert len(pos_p_res.json()) >= 1

    # 4. Checkout: 2 packs = Rp 30.000, paid cash Rp 50.000 -> change Rp 20.000
    co_res = await async_client.post(
        "/api/v1/pos/checkout",
        headers=headers,
        json={
            "items": [{"product_id": prod_id, "quantity": "2", "unit_price": "15000"}],
            "payment_method": "cash",
            "cash_received": "50000.00",
            "customer_name": "Pak Joko",
        },
    )
    assert co_res.status_code == 201
    data = co_res.json()
    assert Decimal(str(data["total_amount"])) == Decimal("30000.00")
    assert Decimal(str(data["change_amount"])) == Decimal("20000.00")
    assert data["payment_method"] == "cash"


@pytest.mark.asyncio
async def test_notifications_and_approvals(async_client: AsyncClient):
    """Tests Notification Center and Approval Request management."""
    # 1. Register owner
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Notif User",
            "email": f"notif_{uuid.uuid4().hex[:6]}@mitra.id",
            "password": "Password123!",
            "business_name": "Bisnis Notif",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]
    headers = {"Authorization": f"Bearer {token}", "X-Tenant-ID": tenant_id}

    # 2. List notifications (initially empty)
    n_res = await async_client.get("/api/v1/notifications", headers=headers)
    assert n_res.status_code == 200

    # 3. Mark all read
    r_res = await async_client.post("/api/v1/notifications/read-all", headers=headers)
    assert r_res.status_code == 200

    # 4. List approvals
    a_res = await async_client.get("/api/v1/notifications/approvals", headers=headers)
    assert a_res.status_code == 200
