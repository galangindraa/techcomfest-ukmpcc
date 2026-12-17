"""
Tests for WhatsApp per-tenant integration system.

Tests the setup, config management, status checking,
disconnect/reconnect flows, and webhook routing.
"""

import pytest
import httpx
from httpx import ASGITransport
from typing import Optional
from app.main import app

BASE = "http://test"


def _make_client(timeout: float = 15.0) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=ASGITransport(app=app), base_url=BASE, timeout=timeout)

# ── Helpers ───────────────────────────────────────────────────────────


async def register_and_login(
    client: httpx.AsyncClient,
    email: str,
    password: str,
    name: str = "WA Test User",
    phone: Optional[str] = None,
) -> dict:
    """Register a user and login, returning access token and user info."""
    import uuid
    unique_suffix = uuid.uuid4().hex[:6]
    actual_email = email.replace("@", f"_{unique_suffix}@")
    actual_phone = phone or f"089{uuid.uuid4().int % 100000000:08d}"

    reg_data = {
        "email": actual_email,
        "password": password,
        "name": name,
        "phone_number": actual_phone,
    }

    reg_resp = await client.post(f"{BASE}/api/v1/auth/register", json=reg_data)
    assert reg_resp.status_code == 201, f"Registration failed: {reg_resp.text}"
    data = reg_resp.json()

    return {
        "access_token": data["access_token"],
        "user_id": data.get("user", {}).get("id"),
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
    }


async def create_tenant(
    client: httpx.AsyncClient,
    headers: dict,
    business_name: str = "WA Test Coffee",
) -> str:
    """Create a tenant and return tenant_id."""
    resp = await client.post(
        f"{BASE}/api/v1/tenants",
        json={
            "business_name": business_name,
            "business_type": "coffee_shop",
        },
        headers=headers,
    )
    assert resp.status_code in (200, 201), f"Tenant creation failed: {resp.text}"
    return resp.json()["id"]


# ── Tests ─────────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_whatsapp_setup():
    """Test: Owner can setup WhatsApp integration for their business."""
    async with _make_client(timeout=15.0) as client:
        # 1. Register & login
        auth = await register_and_login(
            client,
            email="wa_owner_test@mitra.id",
            password="WaTest1234!",
        )
        headers = auth["headers"]

        # 2. Create tenant
        tenant_id = await create_tenant(client, headers, "Kopi WA Test")

        # 3. Setup WhatsApp — should succeed even if WAHA is not running
        resp = await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/setup",
            json={
                "waha_base_url": "http://localhost:3000",
                "auto_reply": True,
            },
            headers={**headers, "X-Tenant-ID": tenant_id},
        )
        assert resp.status_code == 200, f"Setup failed: {resp.text}"
        data = resp.json()
        assert data["tenant_id"] == tenant_id
        assert data["session_name"].startswith("mitra_")
        assert data["is_enabled"] is True
        assert data["auto_reply"] is True
        assert data["waha_base_url"] == "http://localhost:3000"
        # Status might be SCAN_QR or FAILED depending on WAHA availability
        assert data["status"] in ("SCAN_QR", "FAILED", "DISCONNECTED", "CONNECTED")

        print(f"✅ WhatsApp setup OK — session: {data['session_name']}, status: {data['status']}")
        return data, headers, tenant_id


@pytest.mark.asyncio
async def test_whatsapp_get_config():
    """Test: Get WhatsApp configuration after setup."""
    async with _make_client(timeout=15.0) as client:
        auth = await register_and_login(
            client,
            email="wa_config_test@mitra.id",
            password="WaConfig1234!",
        )
        headers = auth["headers"]
        tenant_id = await create_tenant(client, headers, "Kopi Config Test")

        # Setup first
        await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/setup",
            json={"waha_base_url": "http://localhost:3000"},
            headers={**headers, "X-Tenant-ID": tenant_id},
        )

        # Get config
        resp = await client.get(
            f"{BASE}/api/v1/integrations/whatsapp/config",
            headers={**headers, "X-Tenant-ID": tenant_id},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["tenant_id"] == tenant_id
        assert "session_name" in data
        print(f"✅ Get config OK — session: {data['session_name']}")


@pytest.mark.asyncio
async def test_whatsapp_config_not_found():
    """Test: Getting config before setup returns 404."""
    async with _make_client(timeout=15.0) as client:
        auth = await register_and_login(
            client,
            email="wa_noconfig_test@mitra.id",
            password="WaNoConfig1234!",
        )
        headers = auth["headers"]
        tenant_id = await create_tenant(client, headers, "Kopi No Config")

        resp = await client.get(
            f"{BASE}/api/v1/integrations/whatsapp/config",
            headers={**headers, "X-Tenant-ID": tenant_id},
        )
        assert resp.status_code == 404
        print("✅ Config not found (404) OK — expected before setup")


@pytest.mark.asyncio
async def test_whatsapp_update_config():
    """Test: Owner can update WhatsApp configuration."""
    async with _make_client(timeout=15.0) as client:
        auth = await register_and_login(
            client,
            email="wa_update_test@mitra.id",
            password="WaUpdate1234!",
        )
        headers = auth["headers"]
        tenant_id = await create_tenant(client, headers, "Kopi Update Test")

        # Setup
        await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/setup",
            json={"waha_base_url": "http://localhost:3000", "auto_reply": True},
            headers={**headers, "X-Tenant-ID": tenant_id},
        )

        # Update: change auto_reply to False
        resp = await client.put(
            f"{BASE}/api/v1/integrations/whatsapp/config",
            json={"auto_reply": False},
            headers={**headers, "X-Tenant-ID": tenant_id},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["auto_reply"] is False
        print("✅ Update config OK — auto_reply toggled to False")


@pytest.mark.asyncio
async def test_whatsapp_status_check():
    """Test: Check WhatsApp connection status."""
    async with _make_client(timeout=15.0) as client:
        auth = await register_and_login(
            client,
            email="wa_status_test@mitra.id",
            password="WaStatus1234!",
        )
        headers = auth["headers"]
        tenant_id = await create_tenant(client, headers, "Kopi Status Test")

        # Before setup — should report NOT_CONFIGURED
        resp = await client.get(
            f"{BASE}/api/v1/integrations/whatsapp/status",
            headers={**headers, "X-Tenant-ID": tenant_id},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "NOT_CONFIGURED"
        print(f"✅ Status before setup: {data['status']} — {data['message']}")

        # Setup
        await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/setup",
            json={"waha_base_url": "http://localhost:3000"},
            headers={**headers, "X-Tenant-ID": tenant_id},
        )

        # After setup
        resp2 = await client.get(
            f"{BASE}/api/v1/integrations/whatsapp/status",
            headers={**headers, "X-Tenant-ID": tenant_id},
        )
        assert resp2.status_code == 200
        data2 = resp2.json()
        assert data2["session_name"] is not None
        # Status depends on WAHA being up
        print(f"✅ Status after setup: {data2['status']} — {data2['message']}")


@pytest.mark.asyncio
async def test_whatsapp_disconnect():
    """Test: Owner can disconnect WhatsApp."""
    async with _make_client(timeout=15.0) as client:
        auth = await register_and_login(
            client,
            email="wa_disc_test@mitra.id",
            password="WaDisc1234!",
        )
        headers = auth["headers"]
        tenant_id = await create_tenant(client, headers, "Kopi Disconnect Test")

        # Setup
        await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/setup",
            json={"waha_base_url": "http://localhost:3000"},
            headers={**headers, "X-Tenant-ID": tenant_id},
        )

        # Disconnect
        resp = await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/disconnect",
            headers={**headers, "X-Tenant-ID": tenant_id},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "DISCONNECTED"
        print(f"✅ Disconnect OK — {data['message']}")


@pytest.mark.asyncio
async def test_whatsapp_webhook_unknown_session():
    """Test: Authenticated webhook for unknown session returns clean error without reflection."""
    from app.config import get_settings
    settings = get_settings()
    wh_secret = settings.WHATSAPP_APP_SECRET or settings.WAHA_API_KEY or settings.WHATSAPP_VERIFY_TOKEN
    async with _make_client(timeout=10.0) as client:
        unauth = await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/webhook/unknown_session_xyz",
            json={"event": "message", "payload": {"from": "628123456789@c.us", "body": "Hello"}},
        )
        assert unauth.status_code == 401
        resp = await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/webhook/unknown_session_xyz",
            json={
                "event": "message",
                "payload": {
                    "from": "628123456789@c.us",
                    "body": "Hello",
                },
            },
            headers={"X-Webhook-Secret": wh_secret},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "error"
        assert "unknown" in data["message"].lower()
        print(f"✅ Unknown session webhook: {data['message']}")


@pytest.mark.asyncio
async def test_whatsapp_webhook_non_message_event():
    """Test: Non-message events are ignored by authenticated webhook."""
    from app.config import get_settings
    settings = get_settings()
    wh_secret = settings.WHATSAPP_APP_SECRET or settings.WAHA_API_KEY or settings.WHATSAPP_VERIFY_TOKEN
    async with _make_client(timeout=10.0) as client:
        resp = await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/webhook/any_session",
            json={
                "event": "group.join",
                "payload": {},
            },
            headers={"X-Webhook-Secret": wh_secret},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ignored"
        print(f"✅ Non-message event ignored: {data['event']}")


@pytest.mark.asyncio
async def test_whatsapp_multi_tenant_isolation():
    """Test: Two tenants get different session names."""
    async with _make_client(timeout=15.0) as client:
        # Tenant A
        auth_a = await register_and_login(
            client, email="wa_tenant_a@mitra.id", password="TenantA1234!"
        )
        tenant_a = await create_tenant(client, auth_a["headers"], "Kopi Tenant A")

        resp_a = await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/setup",
            json={"waha_base_url": "http://localhost:3000"},
            headers={**auth_a["headers"], "X-Tenant-ID": tenant_a},
        )
        session_a = resp_a.json()["session_name"]

        # Tenant B
        auth_b = await register_and_login(
            client, email="wa_tenant_b@mitra.id", password="TenantB1234!"
        )
        tenant_b = await create_tenant(client, auth_b["headers"], "Kopi Tenant B")

        resp_b = await client.post(
            f"{BASE}/api/v1/integrations/whatsapp/setup",
            json={"waha_base_url": "http://localhost:3000"},
            headers={**auth_b["headers"], "X-Tenant-ID": tenant_b},
        )
        session_b = resp_b.json()["session_name"]

        # Sessions must be different
        assert session_a != session_b
        assert session_a.startswith("mitra_")
        assert session_b.startswith("mitra_")
        print(f"✅ Multi-tenant isolation OK — A: {session_a}, B: {session_b}")
