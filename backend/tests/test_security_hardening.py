import uuid
from decimal import Decimal
import pytest
from httpx import AsyncClient

from app.core.exceptions import ValidationException
from app.models.payment_gateway import MidtransPayment
from app.services.midtrans_payment_service import MidtransPaymentService


async def _register_owner(async_client: AsyncClient, name: str, business: str):
    email = f"sec_{uuid.uuid4().hex[:8]}@mitra.id"
    res = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": name,
            "email": email,
            "password": "StrongPass123!",
            "business_name": business,
            "business_type": "coffee_shop",
        },
    )
    assert res.status_code == 201
    body = res.json()
    return {
        "email": email,
        "token": body["access_token"],
        "refresh_token": body["refresh_token"],
        "tenant_id": body["tenants"][0]["id"],
        "headers": {
            "Authorization": f"Bearer {body['access_token']}",
            "X-Tenant-ID": body["tenants"][0]["id"],
        },
    }


@pytest.mark.asyncio
async def test_tenant_idor_and_kds_token_isolation(async_client: AsyncClient):
    owner_a = await _register_owner(async_client, "Owner A", f"Kopi A {uuid.uuid4().hex[:4]}")
    owner_b = await _register_owner(async_client, "Owner B", f"Kopi B {uuid.uuid4().hex[:4]}")

    # Cross-tenant GET & PATCH must fail with 403
    cross_get = await async_client.get(
        f"/api/v1/tenants/{owner_a['tenant_id']}",
        headers={"Authorization": f"Bearer {owner_b['token']}"},
    )
    assert cross_get.status_code == 403

    cross_patch = await async_client.patch(
        f"/api/v1/tenants/{owner_a['tenant_id']}",
        json={"business_name": "Hacked Coffee"},
        headers={"Authorization": f"Bearer {owner_b['token']}"},
    )
    assert cross_patch.status_code == 403

    # Cross-tenant KDS token request fails; owner succeeds
    cross_kds = await async_client.get(
        f"/api/v1/tenants/{owner_a['tenant_id']}/kds-token",
        headers={"Authorization": f"Bearer {owner_b['token']}"},
    )
    assert cross_kds.status_code == 403

    own_kds = await async_client.get(
        f"/api/v1/tenants/{owner_a['tenant_id']}/kds-token",
        headers={"Authorization": f"Bearer {owner_a['token']}"},
    )
    assert own_kds.status_code == 200
    kds_token = own_kds.json()["kds_token"]
    assert kds_token

    # KDS endpoints reject anonymous callers, accept owner's scoped kds_token, and reject wrong tenant's kds_token
    anon_kds = await async_client.get(f"/api/v1/store/{owner_a['tenant_id']}/kds/orders")
    assert anon_kds.status_code == 401

    wrong_kds = await async_client.get(
        f"/api/v1/store/{owner_b['tenant_id']}/kds/orders",
        headers={"X-KDS-Token": kds_token},
    )
    assert wrong_kds.status_code in (401, 403)

    valid_kds = await async_client.get(
        f"/api/v1/store/{owner_a['tenant_id']}/kds/orders",
        headers={"X-KDS-Token": kds_token},
    )
    assert valid_kds.status_code == 200


@pytest.mark.asyncio
async def test_storefront_pricing_voucher_and_order_access_control(async_client: AsyncClient):
    owner = await _register_owner(async_client, "Store Owner", f"Toko Aman {uuid.uuid4().hex[:4]}")
    prod_res = await async_client.post(
        "/api/v1/inventory",
        headers=owner["headers"],
        json={
            "name": "Es Kopi Susu",
            "sku": f"EKS-{uuid.uuid4().hex[:4].upper()}",
            "category": "beverage",
            "product_type": "finished_goods",
            "unit": "cup",
            "selling_price": "25000.00",
            "purchase_price": "10000.00",
            "initial_stock": "20.000",
            "minimum_stock": "2.000",
        },
    )
    assert prod_res.status_code == 201
    prod_id = prod_res.json()["id"]

    # Seed voucher with usage_limit=1
    voucher_res = await async_client.post(
        "/api/v1/vouchers",
        headers=owner["headers"],
        json={
            "code": f"HEMAT{uuid.uuid4().hex[:4].upper()}",
            "title": "Diskon 5rb",
            "discount_type": "fixed",
            "discount_value": 5000,
            "min_order": 20000,
            "usage_limit": 1,
            "is_active": True,
        },
    )
    assert voucher_res.status_code in (200, 201)
    v_code = voucher_res.json()["code"]

    # Forged client discount_amount without valid voucher is ignored; total must be catalog price * qty
    ord_forged = await async_client.post(
        f"/api/v1/store/{owner['tenant_id']}/orders",
        json={
            "customer_name": "Attacker",
            "customer_phone": "081299990001",
            "discount_amount": 24999,
            "items": [{"product_id": prod_id, "quantity": 1}],
        },
    )
    assert ord_forged.status_code in (200, 201)
    order_data = ord_forged.json()
    assert order_data["total_amount"] == 25000.0
    assert order_data["access_token"]

    # First valid voucher order succeeds with server-calculated discount
    ord_v1 = await async_client.post(
        f"/api/v1/store/{owner['tenant_id']}/orders",
        json={
            "customer_name": "Customer One",
            "customer_phone": "081299990002",
            "voucher_code": v_code,
            "discount_amount": 999999,
            "items": [{"product_id": prod_id, "quantity": 1}],
        },
    )
    assert ord_v1.status_code in (200, 201)
    assert ord_v1.json()["total_amount"] == 20000.0

    # Second use of exhausted voucher is rejected
    ord_v2 = await async_client.post(
        f"/api/v1/store/{owner['tenant_id']}/orders",
        json={
            "customer_name": "Customer Two",
            "customer_phone": "081299990003",
            "voucher_code": v_code,
            "items": [{"product_id": prod_id, "quantity": 1}],
        },
    )
    assert ord_v2.status_code == 422

    # Payment & status endpoints require order access_token or authorized session
    async with AsyncClient(transport=async_client._transport, base_url="http://test") as anon_client:
        for method, url in [
            ("POST", f"/api/v1/store/orders/{order_data['id']}/payment"),
            ("POST", f"/api/v1/store/orders/{order_data['id']}/sync-payment"),
            ("GET", f"/api/v1/store/orders/{order_data['id']}/status"),
            ("GET", f"/api/v1/store/orders/{order_data['id']}/status?access_token=wrong-token"),
        ]:
            res = await anon_client.request(method, url)
            assert res.status_code in (401, 403, 404, 422), f"{method} {url} allowed unauthenticated caller: {res.status_code}"

        ok_status = await anon_client.get(
            f"/api/v1/store/orders/{order_data['id']}/status",
            params={"access_token": order_data["access_token"]},
        )
        assert ok_status.status_code == 200

        # Anonymous callers cannot access customer profile/history or POS order list
        assert (await anon_client.get(f"/api/v1/store/{owner['tenant_id']}/customer/profile")).status_code == 401
        assert (await anon_client.get(f"/api/v1/store/{owner['tenant_id']}/customer/orders")).status_code == 401
        assert (await anon_client.get("/api/v1/orders")).status_code == 401
        assert (
            await anon_client.patch(
                f"/api/v1/orders/{order_data['id']}/status",
                json={"status": "CONFIRMED"},
            )
        ).status_code == 401

    # Passwordless customer register/login bypass blocked
    pwless_reg = await async_client.post(
        f"/api/v1/store/{owner['tenant_id']}/customer/register",
        json={"name": "Bypass", "phone": "081299990002", "password": "Password123!"},
    )
    assert pwless_reg.status_code == 422


@pytest.mark.asyncio
async def test_ai_isolation_upload_and_storage_hardening(async_client: AsyncClient):
    owner_a = await _register_owner(async_client, "AI A", f"AI Cafe A {uuid.uuid4().hex[:4]}")
    owner_b = await _register_owner(async_client, "AI B", f"AI Cafe B {uuid.uuid4().hex[:4]}")

    conv_id = str(uuid.uuid4())
    res_a = await async_client.post(
        "/api/v1/ai/chat",
        headers=owner_a["headers"],
        json={"message": "Halo", "conversation_id": conv_id},
    )
    assert res_a.status_code == 200

    # Owner B attempting to reuse Owner A's conversation_id gets 404
    res_b = await async_client.post(
        "/api/v1/ai/chat",
        headers=owner_b["headers"],
        json={"message": "Intip riwayat", "conversation_id": conv_id},
    )
    assert res_b.status_code == 404

    # Non-image HTML payload rejected before saving
    bad_upload = await async_client.post(
        "/api/v1/ai/chat/image",
        headers=owner_a["headers"],
        files={"file": ("xss.html", b"<script>alert(1)</script>", "text/html")},
    )
    assert bad_upload.status_code == 422

    # Private storage folders must not be served publicly
    assert (await async_client.get("/storage/reports/test.xlsx")).status_code == 404
    assert (await async_client.get("/storage/receipts/test.jpg")).status_code == 404


@pytest.mark.asyncio
async def test_waha_ssrf_and_auth_token_revocation(async_client: AsyncClient):
    owner = await _register_owner(async_client, "Sec Auth", f"Sec Coffee {uuid.uuid4().hex[:4]}")

    # SSRF targets rejected cleanly
    for bad_url in ("http://169.254.169.254/latest/meta-data", "http://127.0.0.1:8000"):
        res = await async_client.post(
            "/api/v1/integrations/whatsapp/setup",
            headers=owner["headers"],
            json={"waha_base_url": bad_url},
        )
        assert res.status_code == 422

    # Logout must invalidate old access and refresh tokens via token_version
    me_before = await async_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {owner['token']}"})
    assert me_before.status_code == 200

    logout_res = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {owner['token']}"},
    )
    assert logout_res.status_code == 200

    me_after = await async_client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {owner['token']}"})
    assert me_after.status_code == 401

    refresh_after = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": owner["refresh_token"]},
    )
    assert refresh_after.status_code == 401


@pytest.mark.asyncio
async def test_supplier_agent_po_approval_requires_authorized_role():
    from app.agents.supplier_agent import supplier_agent_node

    result = await supplier_agent_node(
        {
            "tenant_id": "t-1",
            "user_id": "u-staff",
            "user_role": "STAFF",
            "conversation_id": "c-1",
            "user_message": "Setujui",
            "image_path": None,
            "intent": "approval_confirm",
            "extracted_entities": {},
            "agent_name": "orchestrator",
            "agent_result": {},
            "requires_approval": True,
            "approval_type": "purchase_order",
            "approval_reference_id": None,
            "final_response": "",
            "error": None,
        },
        session=None,  # type: ignore[arg-type]
    )
    assert result["agent_result"]["status"] == "forbidden"
    assert "Ditolak" in result["final_response"] or "ditolak" in result["final_response"]


def test_midtrans_merchant_mismatch_rejected():
    payment = MidtransPayment(
        id="p-1",
        tenant_id="t-1",
        payment_type="SUBSCRIPTION",
        order_id="MITRA-TEST-1",
        amount=Decimal("50000.00"),
        currency="IDR",
        merchant_id_used="M12345",
        client_key_used="SB-Mid-client-test",
        encrypted_server_key_snapshot="enc",
        environment="SANDBOX",
    )
    with pytest.raises(ValidationException):
        MidtransPaymentService._validate_provider_reference(
            payment,
            {
                "order_id": "MITRA-TEST-1",
                "gross_amount": "50000.00",
                "merchant_id": "M99999",
                "currency": "IDR",
            },
        )


@pytest.mark.asyncio
async def test_email_otp_bruteforce_lockout_persists_across_requests(
    async_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
):
    async def _no_smtp(self, *args, **kwargs):
        return False

    monkeypatch.setattr("app.services.email_service.EmailService.send_email", _no_smtp)

    email = f"lockout_{uuid.uuid4().hex[:8]}@mitra.id"
    reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Lockout Test",
            "email": email,
            "password": "StrongPass123!",
            "business_name": "Kopi Lockout",
            "business_type": "coffee_shop",
        },
    )
    assert reg.status_code == 201
    real_otp = reg.json().get("dev_otp_code")
    assert real_otp and len(real_otp) == 6
    wrong_otp = "000000" if real_otp != "000000" else "999999"

    for _ in range(5):
        bad = await async_client.post(
            "/api/v1/auth/verify-email",
            json={"email": email, "otp_code": wrong_otp},
        )
        assert bad.status_code == 422

    # Even with real OTP after 5 failed attempts, locked-out OTP must fail
    after_lock = await async_client.post(
        "/api/v1/auth/verify-email",
        json={"email": email, "otp_code": real_otp},
    )
    assert after_lock.status_code == 422


@pytest.mark.asyncio
async def test_subscription_double_application_idempotent():
    from app.database.connection import get_session_factory
    from app.models.tenant import Tenant
    from app.models.user import User
    from app.core.security import hash_password
    from app.services.subscription_service import apply_verified_subscription

    factory = get_session_factory()
    uid = str(uuid.uuid4())
    tid = str(uuid.uuid4())
    pid = str(uuid.uuid4())
    async with factory() as db:
        db.add(User(
            id=uid,
            name="Sub Tester",
            email=f"sub_{uid[:8]}@mitra.id",
            password_hash=hash_password("StrongPass123!"),
            is_active=True,
        ))
        await db.flush()
        db.add(Tenant(
            id=tid,
            business_name="Cafe Sub Test",
            business_type="coffee_shop",
            owner_id=uid,
            subscription_plan="free",
            is_active=True,
        ))
        await db.flush()
        payment = MidtransPayment(
            id=pid,
            tenant_id=tid,
            payment_type="SUBSCRIPTION",
            business_reference_id="pro|1",
            order_id=f"MITRA-SUB-{uuid.uuid4().hex[:12]}",
            merchant_id_used="M-TEST",
            client_key_used="CK-TEST",
            encrypted_server_key_snapshot="enc",
            environment="SANDBOX",
            amount=Decimal("99000.00"),
            currency="IDR",
            status="SUCCESS",
        )
        db.add(payment)
        await db.commit()

    async with factory() as db:
        p1 = await db.get(MidtransPayment, pid)
        await apply_verified_subscription(db, p1)
        await db.commit()
        t1 = await db.get(Tenant, tid)
        first_expiry = t1.subscription_expires_at
        assert first_expiry is not None

        # Second invocation must be a no-op (cannot double-credit months)
        p2 = await db.get(MidtransPayment, pid)
        await apply_verified_subscription(db, p2)
        await db.commit()
        await db.refresh(t1)
        assert t1.subscription_expires_at == first_expiry


@pytest.mark.asyncio
async def test_record_paid_order_prevents_duplicate_transaction_with_stale_orm():
    from sqlalchemy import func, select
    from app.api.v1.store import _hash_token, _record_paid_order
    from app.core.security import hash_password
    from app.database.connection import get_session_factory
    from app.models.customer_order import CustomerOrder, CustomerOrderItem
    from app.models.product import Product
    from app.models.tenant import Tenant
    from app.models.transaction import Transaction
    from app.models.user import User

    factory = get_session_factory()
    uid = str(uuid.uuid4())
    tid = str(uuid.uuid4())
    pid = str(uuid.uuid4())
    oid = str(uuid.uuid4())
    pay_id = str(uuid.uuid4())
    order_no = f"ORD-DUP-{uuid.uuid4().hex[:6].upper()}"

    async with factory() as db:
        db.add(User(
            id=uid,
            name="Dup Tester",
            email=f"dup_{uid[:8]}@mitra.id",
            password_hash=hash_password("StrongPass123!"),
            is_active=True,
        ))
        await db.flush()
        db.add(Tenant(
            id=tid,
            business_name="Cafe Dup Test",
            business_type="coffee_shop",
            owner_id=uid,
            subscription_plan="free",
            is_active=True,
        ))
        await db.flush()
        db.add(Product(
            id=pid,
            tenant_id=tid,
            name="Kopi Dup",
            category="beverage",
            product_type="finished_goods",
            unit="cup",
            selling_price=Decimal("10000.00"),
            purchase_price=Decimal("4000.00"),
            current_stock=Decimal("10.000"),
            minimum_stock=Decimal("1.000"),
            is_active=True,
        ))
        await db.flush()
        db.add(CustomerOrder(
            id=oid,
            tenant_id=tid,
            order_number=order_no,
            access_token_hash=_hash_token("token-" + oid),
            customer_name="Buyer",
            customer_phone="-",
            status="PENDING_PAYMENT",
            payment_status="PENDING",
            total_amount=Decimal("10000.00"),
        ))
        await db.flush()
        db.add(CustomerOrderItem(
            order_id=oid,
            product_id=pid,
            product_name="Kopi Dup",
            quantity=Decimal("1.000"),
            unit="cup",
            unit_price=Decimal("10000.00"),
            subtotal=Decimal("10000.00"),
        ))
        db.add(MidtransPayment(
            id=pay_id,
            tenant_id=tid,
            payment_type="CAFE_ORDER",
            business_reference_id=oid,
            order_id=f"CAFE-ORD-{uuid.uuid4().hex[:12]}",
            merchant_id_used="M-TEST",
            client_key_used="CK-TEST",
            encrypted_server_key_snapshot="enc",
            environment="SANDBOX",
            amount=Decimal("10000.00"),
            currency="IDR",
            status="SUCCESS",
        ))
        await db.commit()

    # Session B loads order while financial_transaction_id is still None (Identity Map cache)
    async with factory() as db_a, factory() as db_b:
        stale_order_b = await db_b.scalar(select(CustomerOrder).where(CustomerOrder.id == oid))
        payment_b = await db_b.get(MidtransPayment, pay_id)
        assert stale_order_b is not None and stale_order_b.financial_transaction_id is None

        # Session A settles and commits first
        order_a = await db_a.scalar(select(CustomerOrder).where(CustomerOrder.id == oid).with_for_update())
        payment_a = await db_a.get(MidtransPayment, pay_id)
        await _record_paid_order(db_a, order_a, payment_a)
        await db_a.commit()

        # Session B now calls _record_paid_order with its stale cached ORM instance
        await _record_paid_order(db_b, stale_order_b, payment_b)
        await db_b.commit()

    async with factory() as check_db:
        tx_count = await check_db.scalar(
            select(func.count(Transaction.id)).where(
                Transaction.tenant_id == tid,
                Transaction.description == f"Pesanan online {order_no}",
            )
        )
        assert tx_count == 1


def test_midtrans_item_details_reconciles_voucher_discount():
    from app.api.v1.store import _build_midtrans_item_details
    from app.models.customer_order import CustomerOrder, CustomerOrderItem

    order = CustomerOrder(
        id="ord-disc-1",
        tenant_id="t-1",
        order_number="ORD-DISC-1",
        access_token_hash="h",
        customer_name="Galang",
        customer_phone="08123",
        total_amount=Decimal("1000.00"),
        items=[
            CustomerOrderItem(
                order_id="ord-disc-1",
                product_id="p-1",
                product_name="Americano",
                quantity=Decimal("100.000"),
                unit="cup",
                unit_price=Decimal("10000.00"),
                subtotal=Decimal("1000000.00"),
            )
        ],
    )
    items = _build_midtrans_item_details(order)
    assert sum(it["price"] * it["quantity"] for it in items) == 1000
    assert any(it["id"] == "DISCOUNT" and it["price"] == -999000 for it in items)

    reconciled = MidtransPaymentService._reconcile_item_details(
        Decimal("1000.00"),
        [{"id": "p-1", "price": 10000, "quantity": 100, "name": "Americano"}],
        "CAFE-ORD",
        "Pesanan ORD-DISC-1",
    )
    assert sum(it["price"] * it["quantity"] for it in reconciled) == 1000
