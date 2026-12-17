import hashlib

import httpx
import pytest

from app.integrations.midtrans.client import MidtransClient, MidtransCredentials
from app.services import midtrans_security
from app.services.merchant_resolver import MerchantResolver
from app.services.midtrans_payment_service import map_midtrans_status


def test_server_key_encryption_is_authenticated_and_tenant_bound(monkeypatch):
    monkeypatch.setattr(midtrans_security, "get_settings", lambda: type("S", (), {"MIDTRANS_CREDENTIAL_ENCRYPTION_KEY": "x" * 48})())
    ciphertext = midtrans_security.encrypt_server_key("server-secret", "tenant-a")
    assert "server-secret" not in ciphertext
    assert midtrans_security.decrypt_server_key(ciphertext, "tenant-a") == "server-secret"
    with pytest.raises(Exception):
        midtrans_security.decrypt_server_key(ciphertext, "tenant-b")


def test_midtrans_notification_signature_sha512():
    key = "server-key"
    payload = {"order_id": "ORDER-1", "status_code": "200", "gross_amount": "10000.00"}
    payload["signature_key"] = hashlib.sha512(b"ORDER-120010000.00server-key").hexdigest()
    assert midtrans_security.verify_notification_signature(payload, key)
    assert not midtrans_security.verify_notification_signature({**payload, "gross_amount": "1.00"}, key)


@pytest.mark.parametrize(
    ("midtrans_status", "fraud", "expected"),
    [
        ("pending", None, "PENDING"),
        ("settlement", "accept", "SUCCESS"),
        ("capture", "accept", "SUCCESS"),
        ("capture", "challenge", "FAILED"),
        ("deny", None, "FAILED"),
        ("expire", None, "EXPIRED"),
        ("cancel", None, "CANCELED"),
        ("refund", None, "REFUND_PENDING"),
        ("partial_refund", None, "REFUND_PENDING"),
    ],
)
def test_payment_status_mapping(midtrans_status, fraud, expected):
    assert map_midtrans_status(midtrans_status, fraud) == expected


@pytest.mark.asyncio
async def test_platform_subscription_resolves_platform_credentials(monkeypatch):
    from app.services import merchant_resolver

    monkeypatch.setattr(
        merchant_resolver,
        "get_settings",
        lambda: type(
            "S",
            (),
            {
                "MIDTRANS_PLATFORM_MERCHANT_ID": "PLATFORM-MID",
                "MIDTRANS_PLATFORM_CLIENT_KEY": "platform-client",
                "MIDTRANS_PLATFORM_SERVER_KEY": "platform-server",
                "MIDTRANS_PLATFORM_ENVIRONMENT": "SANDBOX",
            },
        )(),
    )
    credentials = await MerchantResolver(object()).resolve("SUBSCRIPTION", "tenant-1")
    assert credentials.merchant_id == "PLATFORM-MID"
    assert credentials.server_key == "platform-server"
    assert credentials.gateway_id is None


@pytest.mark.asyncio
async def test_cafe_order_requires_tenant_merchant():
    from app.core.exceptions import NotFoundException

    class EmptySession:
        async def scalar(self, statement):
            return None

    with pytest.raises(NotFoundException):
        await MerchantResolver(EmptySession()).resolve("CAFE_ORDER", "tenant-1")


@pytest.mark.asyncio
async def test_cafe_order_resolves_only_the_tenant_gateway(monkeypatch):
    from app.services import midtrans_security

    monkeypatch.setattr(midtrans_security, "get_settings", lambda: type("S", (), {"MIDTRANS_CREDENTIAL_ENCRYPTION_KEY": "y" * 48})())
    ciphertext = midtrans_security.encrypt_server_key("tenant-server", "tenant-1")

    class Gateway:
        id = "gateway-1"
        tenant_id = "tenant-1"
        merchant_id = "CAFE-MID"
        client_key = "cafe-client"
        encrypted_server_key = ciphertext
        environment = "SANDBOX"

    class TenantSession:
        async def scalar(self, statement):
            return Gateway()

    creds = await MerchantResolver(TenantSession()).resolve("CAFE_ORDER", "tenant-1")
    assert creds.merchant_id == "CAFE-MID"
    assert creds.server_key == "tenant-server"
    assert creds.gateway_id == "gateway-1"


def test_provider_reference_rejects_wrong_amount_and_merchant():
    from types import SimpleNamespace
    from app.core.exceptions import ValidationException
    from app.services.midtrans_payment_service import MidtransPaymentService

    payment = SimpleNamespace(order_id="ORDER-1", amount=10000, merchant_id_used="MID-A")
    response = {"order_id": "ORDER-1", "gross_amount": "9000.00", "merchant_id": "MID-A"}
    with pytest.raises(ValidationException):
        MidtransPaymentService._validate_provider_reference(payment, response)
    response["gross_amount"] = "10000.00"
    response["merchant_id"] = "MID-B"
    with pytest.raises(ValidationException):
        MidtransPaymentService._validate_provider_reference(payment, response)


@pytest.mark.asyncio
async def test_snap_api_uses_sandbox_and_basic_auth_without_real_network():
    observed = {}

    async def handler(request: httpx.Request):
        observed["url"] = str(request.url)
        observed["auth"] = request.headers.get("authorization")
        return httpx.Response(201, json={"token": "snap-test-token", "redirect_url": "https://example.test"})

    client = MidtransClient(
        MidtransCredentials("MID", "client-key", "server-key", "SANDBOX"),
        transport=httpx.MockTransport(handler),
    )
    result = await client.create_snap_transaction({"transaction_details": {"order_id": "ORDER-1", "gross_amount": 10000}})
    assert observed["url"] == "https://app.sandbox.midtrans.com/snap/v1/transactions"
    assert observed["auth"] == "Basic c2VydmVyLWtleTo="
    assert result["token"] == "snap-test-token"


@pytest.mark.asyncio
async def test_subscription_checkout_uses_core_api_without_snap(monkeypatch):
    from types import SimpleNamespace
    from app.api.v1.subscriptions import create_subscription_checkout
    from app.schemas.customer_order import SubscriptionCheckoutRequest
    from app.services.midtrans_payment_service import MidtransPaymentService

    captured = {}

    async def fake_core_charge(self, **kwargs):
        captured.update(kwargs)
        return {
            "payment_id": "pay-core-1",
            "order_id": "MITRA-SUB-abc123",
            "business_reference_id": kwargs["business_reference_id"],
            "client_key": "SB-Mid-client-test",
            "environment": "SANDBOX",
            "payment_type": "qris",
            "payment_method": kwargs["payment_method"],
            "status": "PENDING",
            "amount": int(kwargs["amount"]),
            "currency": "IDR",
            "qr_code_url": "https://api.sandbox.midtrans.com/v2/qris/qr-code",
            "qr_string": "000201010212...",
            "va_numbers": [],
            "bill_key": None,
            "biller_code": None,
            "expiry_time": "2026-11-25 16:00:00",
            "actions": [],
            "created_at": None,
        }

    monkeypatch.setattr(MidtransPaymentService, "create_core_api_charge", fake_core_charge)

    ctx = SimpleNamespace(
        tenant_id="tenant-1",
        user=SimpleNamespace(name="Owner Demo", email="owner@mitra.id"),
    )
    res = await create_subscription_checkout(
        SubscriptionCheckoutRequest(plan_id="pro", duration_months=1, payment_method="qris"),
        ctx=ctx,
        db=object(),
    )

    assert captured["payment_type"] == "SUBSCRIPTION"
    assert captured["payment_method"] == "qris"
    assert res.snap_token is None
    assert res.order_id == "MITRA-SUB-abc123"
    assert res.payment_method == "qris"
    assert res.qr_code_url == "https://api.sandbox.midtrans.com/v2/qris/qr-code"
