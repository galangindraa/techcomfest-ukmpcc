import uuid
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_multi_tenant_isolation_and_rbac(async_client: AsyncClient):
    """
    Verifies that:
    1. Tenant A and Tenant B data are strictly isolated.
    2. Users cannot query or mutate data belonging to other tenants.
    3. Role-based access control enforces hierarchy (STAFF cannot invite members).
    """
    # 1. Register Owner A for Tenant A (Warung Kopi Senja)
    owner_a_email = f"owner_a_{uuid.uuid4().hex[:6]}@mitra.id"
    res_a = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Owner A",
            "email": owner_a_email,
            "password": "Password123!",
            "business_name": "Warung Kopi Senja",
            "business_type": "coffee_shop",
        },
    )
    assert res_a.status_code == 201
    data_a = res_a.json()
    token_a = data_a["access_token"]
    tenant_a_id = data_a["tenants"][0]["id"]

    # 2. Register Owner B for Tenant B (Toko Roti Manis)
    owner_b_email = f"owner_b_{uuid.uuid4().hex[:6]}@mitra.id"
    res_b = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Owner B",
            "email": owner_b_email,
            "password": "Password123!",
            "business_name": "Toko Roti Manis",
            "business_type": "bakery",
        },
    )
    assert res_b.status_code == 201
    data_b = res_b.json()
    token_b = data_b["access_token"]
    tenant_b_id = data_b["tenants"][0]["id"]

    # 3. Register Staff C (without business initially)
    staff_c_email = f"staff_c_{uuid.uuid4().hex[:6]}@mitra.id"
    res_c = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Staff C",
            "email": staff_c_email,
            "password": "Password123!",
        },
    )
    assert res_c.status_code == 201
    token_c = res_c.json()["access_token"]

    # 4. Owner A adds Staff C as STAFF to Tenant A
    add_member_res = await async_client.post(
        f"/api/v1/tenants/{tenant_a_id}/members",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"email": staff_c_email, "role": "STAFF"},
    )
    assert add_member_res.status_code == 201
    assert add_member_res.json()["role"] == "STAFF"

    # 5. List members of Tenant A as Owner A -> should return 2 members (Owner A and Staff C)
    list_res = await async_client.get(
        f"/api/v1/tenants/{tenant_a_id}/members",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert list_res.status_code == 200
    members = list_res.json()
    assert len(members) == 2
    emails = [m["user_email"] for m in members]
    assert owner_a_email in emails
    assert staff_c_email in emails

    # 6. TENANT ISOLATION CHECK:
    # Staff C attempts to access Tenant B members -> MUST BE FORBIDDEN (403)
    unauth_tenant_access = await async_client.get(
        f"/api/v1/tenants/{tenant_b_id}/members",
        headers={"Authorization": f"Bearer {token_c}"},
    )
    assert unauth_tenant_access.status_code == 403
    assert "not a member" in unauth_tenant_access.json()["error"]["message"]

    # Owner A attempts to access Tenant B -> MUST BE FORBIDDEN (403)
    owner_a_cross_tenant = await async_client.get(
        f"/api/v1/tenants/{tenant_b_id}/members",
        headers={"Authorization": f"Bearer {token_a}"},
    )
    assert owner_a_cross_tenant.status_code == 403

    # 7. ROLE-BASED ACCESS CONTROL (RBAC) CHECK:
    # Staff C (role STAFF) attempts to add a new member to Tenant A -> MUST BE FORBIDDEN (403)
    dummy_email = f"dummy_{uuid.uuid4().hex[:6]}@mitra.id"
    # First create dummy user so email exists
    await async_client.post(
        "/api/v1/auth/register",
        json={"name": "Dummy", "email": dummy_email, "password": "Password123!"},
    )
    staff_try_add = await async_client.post(
        f"/api/v1/tenants/{tenant_a_id}/members",
        headers={"Authorization": f"Bearer {token_c}"},
        json={"email": dummy_email, "role": "STAFF"},
    )
    assert staff_try_add.status_code == 403
    assert "ADMIN" in staff_try_add.json()["error"]["message"]


@pytest.mark.asyncio
async def test_tenant_context_resolution_and_role_guards(async_client: AsyncClient):
    """
    Tests get_tenant_context resolution and role guard dependency.
    """
    from fastapi import Depends
    from app.main import app
    from app.api.dependencies import get_tenant_context, require_role, TenantContext
    from app.core.security import UserRole

    # Define test endpoints testing dependencies
    @app.get("/test-tenant/context")
    async def tenant_context_endpoint(ctx: TenantContext = Depends(get_tenant_context)):
        return {"tenant_id": ctx.tenant_id, "role": ctx.role, "user_id": ctx.user.id}

    @app.get("/test-tenant/owner-only")
    async def owner_only_endpoint(ctx: TenantContext = Depends(require_role(UserRole.OWNER))):
        return {"status": "owner_confirmed", "tenant_id": ctx.tenant_id}

    # Register user with single tenant
    user_email = f"single_{uuid.uuid4().hex[:6]}@mitra.id"
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Single Owner",
            "email": user_email,
            "password": "Password123!",
            "business_name": "Kedai Kopi Tunggal",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    tenant_id = res.json()["tenants"][0]["id"]

    # 1. Access without X-Tenant-ID header -> auto-resolves to their single tenant
    auto_res = await async_client.get(
        "/test-tenant/context",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert auto_res.status_code == 200
    assert auto_res.json()["tenant_id"] == tenant_id
    assert auto_res.json()["role"] == "OWNER"

    # 2. Access with explicit valid X-Tenant-ID header -> succeeds
    explicit_res = await async_client.get(
        "/test-tenant/context",
        headers={
            "Authorization": f"Bearer {token}",
            "X-Tenant-ID": tenant_id,
        },
    )
    assert explicit_res.status_code == 200

    # 3. Access with unknown or unauthorized X-Tenant-ID header -> 403 Forbidden
    fake_tenant_id = str(uuid.uuid4())
    fake_res = await async_client.get(
        "/test-tenant/context",
        headers={
            "Authorization": f"Bearer {token}",
            "X-Tenant-ID": fake_tenant_id,
        },
    )
    assert fake_res.status_code == 403
    assert fake_res.json()["error"]["code"] == "TENANT_MISMATCH"

    # 4. Access owner-only endpoint as OWNER -> succeeds
    owner_res = await async_client.get(
        "/test-tenant/owner-only",
        headers={
            "Authorization": f"Bearer {token}",
            "X-Tenant-ID": tenant_id,
        },
    )
    assert owner_res.status_code == 200
    assert owner_res.json()["status"] == "owner_confirmed"
