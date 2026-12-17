from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.schemas.customer_order import StoreOrderCreate


def test_customer_order_request_accepts_product_quantities():
    order = StoreOrderCreate.model_validate({
        "customer_name": "Pelanggan MITRA",
        "customer_phone": "081234567890",
        "items": [{"product_id": "product-id", "quantity": 2}],
    })
    assert order.items[0].quantity == Decimal("2")


def test_customer_order_rejects_fractional_menu_quantity():
    with pytest.raises(ValidationError):
        StoreOrderCreate.model_validate({
            "customer_name": "Pelanggan MITRA",
            "customer_phone": "081234567890",
            "items": [{"product_id": "product-id", "quantity": "1.5"}],
        })


def test_customer_order_requires_at_least_one_item():
    with pytest.raises(ValidationError):
        StoreOrderCreate.model_validate({
            "customer_name": "Pelanggan MITRA",
            "customer_phone": "081234567890",
            "items": [],
        })


@pytest.mark.asyncio
async def test_store_unknown_slug_returns_404_instead_of_single_tenant_fallback():
    from app.api.v1.store import _resolve_tenant
    from app.core.exceptions import EntityNotFoundException
    from app.models.tenant import Tenant

    only_tenant = Tenant(
        id="tenant-kina-1",
        business_name="Kopi Kina",
        business_type="coffee_shop",
        owner_id="owner-1",
        is_active=True,
    )

    class FakeResult:
        def __init__(self, rows):
            self._rows = rows

        def all(self):
            return self._rows

    class FakeSession:
        async def get(self, model, pk):
            return only_tenant if pk == "tenant-kina-1" else None

        async def scalar(self, stmt):
            return None

        async def scalars(self, stmt):
            return FakeResult([only_tenant])

    # Unknown slug like "kopi-kini" must raise EntityNotFoundException (404), never fall back to "Kopi Kina"
    with pytest.raises(EntityNotFoundException):
        await _resolve_tenant(FakeSession(), "kopi-kini")

    resolved = await _resolve_tenant(FakeSession(), "tenant-kina-1")
    assert resolved.business_name == "Kopi Kina"


@pytest.mark.asyncio
async def test_get_store_vouchers_returns_empty_without_auto_seeding():
    from app.api.v1.store import get_store_vouchers
    from app.models.tenant import Tenant

    tenant = Tenant(
        id="tenant-kina-1",
        business_name="Kopi Kina",
        business_type="coffee_shop",
        owner_id="owner-1",
        is_active=True,
    )

    class EmptyResult:
        def all(self):
            return []

    class NoSeedSession:
        def __init__(self):
            self.added = []

        async def get(self, model, pk):
            return tenant if pk == "tenant-kina-1" else None

        async def scalars(self, stmt):
            return EmptyResult()

        def add_all(self, objs):
            self.added.extend(objs)

    db = NoSeedSession()
    res = await get_store_vouchers("tenant-kina-1", phone=None, customer_id=None, db=db)
    assert res == {"vouchers": []}
    assert db.added == []


def test_customer_register_otp_schema_enforces_strong_password():
    from app.schemas.customer_order import CustomerRegisterOtpRequest

    with pytest.raises(ValidationError):
        CustomerRegisterOtpRequest(name="Budi", phone="081234567890", password="weak")

    req = CustomerRegisterOtpRequest(
        name="Budi",
        phone="081234567890",
        password="StrongPass1!",
    )
    assert req.phone == "081234567890"


def test_google_auth_state_encodes_store_customer_scope():
    import jwt
    from app.config import get_settings
    from app.services.auth_service import AuthService

    svc = AuthService(None)  # type: ignore[arg-type]
    state = svc._create_google_state(
        mode="register",
        auth_scope="store_customer",
        business_slug="kopi-kina",
    )
    settings = get_settings()
    parsed = jwt.decode(state, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    assert parsed["mode"] == "register"
    assert parsed["auth_scope"] == "store_customer"
    assert parsed["business_slug"] == "kopi-kina"


@pytest.mark.asyncio
async def test_whatsapp_ai_webhook_rejects_unknown_customer_phone(monkeypatch):
    from app.api.v1 import whatsapp as wa_api
    from app.models.tenant import Tenant
    from app.models.user import User

    owner = User(id="owner-1", email="owner@kopi.id", name="Owner", phone_number="081111111111")
    tenant = Tenant(
        id="tenant-1",
        business_name="Kopi Kina",
        business_type="coffee_shop",
        owner_id="owner-1",
        is_active=True,
    )

    class FakeUserRepo:
        def __init__(self, db):
            self.db = db

        async def get_by_phone(self, phone: str):
            return owner if phone == "081111111111" else None

    class FakeDB:
        async def get(self, model, pk):
            return tenant if pk == "tenant-1" else None

    monkeypatch.setattr(wa_api, "UserRepository", FakeUserRepo)

    # Unknown customer phone must be rejected (no owner fallback)
    u_cust, t_cust = await wa_api._resolve_authorized_ai_user(
        FakeDB(), "6285701425065", tenant_id="tenant-1"
    )
    assert u_cust is None
    assert t_cust is None

    # Registered owner phone (628 -> 08 normalized) must be authorized
    u_own, t_own = await wa_api._resolve_authorized_ai_user(
        FakeDB(), "6281111111111", tenant_id="tenant-1"
    )
    assert u_own is owner
    assert t_own == "tenant-1"


def test_waha_noweb_lid_extracts_alt_phone_jid():
    from app.api.v1.whatsapp import _extract_sender_phone_candidates, _resolve_reply_target

    payload = {
        "from": "6524760023248@lid",
        "_data": {
            "key": {
                "remoteJid": "6524760023248@lid",
                "remoteJidAlt": "6287815837297@s.whatsapp.net",
            }
        },
    }
    candidates = _extract_sender_phone_candidates(payload)
    assert candidates[0] == "6287815837297"
    assert "6524760023248" in candidates
    assert _resolve_reply_target("6524760023248@lid", candidates[0]) == "6287815837297@c.us"
    assert _resolve_reply_target("6524760023248@lid", "087815837297") == "6287815837297@c.us"
