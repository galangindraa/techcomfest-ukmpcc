import calendar
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models.payment_gateway import MidtransPayment
from app.models.subscription_plan import SubscriptionPlan
from app.models.tenant import Tenant


FEATURE_DEFINITIONS: List[Dict[str, str]] = [
    {
        "key": "online_store_qr",
        "label": "Toko Online & QR Meja",
        "description": "Halaman toko online mandiri, pengaturan meja, cetak QR standee, dan pesanan Dine-In / Takeaway.",
    },
    {
        "key": "kds",
        "label": "Layar Dapur / Barista (KDS)",
        "description": "Monitor antrean pesanan real-time untuk dapur dan barista termasuk mode TV layar penuh.",
    },
    {
        "key": "delivery_biteship",
        "label": "Pesan Antar GoSend / Grab (Biteship)",
        "description": "Integrasi ongkir otomatis, pickup kurir instan, dan pelacakan resi pengiriman.",
    },
    {
        "key": "vouchers_promo",
        "label": "Voucher, Promo & Diskon",
        "description": "Kode voucher potongan harga, kuota promo, dan rekomendasi diskon jam sepi.",
    },
    {
        "key": "suppliers_po",
        "label": "Supplier & Purchase Order",
        "description": "Database supplier bahan baku, pembuatan PO, dan kirim pesanan stok otomatis ke WhatsApp supplier.",
    },
    {
        "key": "whatsapp_bot",
        "label": "Bot & Notifikasi WhatsApp (WAHA)",
        "description": "Koneksi WhatsApp mandiri per toko untuk asisten pemilik dan notifikasi pelanggan.",
    },
    {
        "key": "ai_assistant",
        "label": "AI Assistant & Scan Nota OCR",
        "description": "Chat Multi-Agent AI operasional, scan foto bon belanja, dan audit nota otomatis.",
    },
    {
        "key": "financial_export",
        "label": "Laporan & Ekspor Excel (.xlsx)",
        "description": "Laporan keuangan periodik dan unduh file Excel pembukuan.",
    },
]

FEATURE_LABELS: Dict[str, str] = {item["key"]: item["label"] for item in FEATURE_DEFINITIONS}
ALL_FEATURE_KEYS: List[str] = [item["key"] for item in FEATURE_DEFINITIONS]

PAID_PLAN_IDS = {"starter", "pro", "growth", "enterprise", "standard"}

DEFAULT_PLAN_MAX_BRANCHES: Dict[str, Optional[int]] = {
    "free": 1,
    "starter": 1,
    "pro": 3,
    "growth": 5,
    "enterprise": None,
    "standard": None,
}

DEFAULT_PLAN_ENTITLEMENTS: Dict[str, Dict[str, bool]] = {
    "free": {k: False for k in ALL_FEATURE_KEYS},
    "starter": {
        "online_store_qr": False,
        "kds": False,
        "delivery_biteship": False,
        "vouchers_promo": False,
        "suppliers_po": False,
        "whatsapp_bot": True,
        "ai_assistant": True,
        "financial_export": True,
    },
    "pro": {
        "online_store_qr": True,
        "kds": True,
        "delivery_biteship": True,
        "vouchers_promo": True,
        "suppliers_po": False,
        "whatsapp_bot": True,
        "ai_assistant": True,
        "financial_export": True,
    },
    "growth": {k: True for k in ALL_FEATURE_KEYS},
    "enterprise": {k: True for k in ALL_FEATURE_KEYS},
    "standard": {k: True for k in ALL_FEATURE_KEYS},
}

_CATALOG_CACHE: Optional[Dict[str, Any]] = None
_CATALOG_CACHE_AT: float = 0.0
_CATALOG_CACHE_TTL_SECONDS = 15.0


def normalize_entitlements(raw: Optional[Dict[str, Any]], plan_id: str) -> Dict[str, bool]:
    defaults = DEFAULT_PLAN_ENTITLEMENTS.get(plan_id.lower(), {k: False for k in ALL_FEATURE_KEYS})
    source = raw if isinstance(raw, dict) else {}
    return {k: bool(source.get(k, defaults.get(k, False))) for k in ALL_FEATURE_KEYS}


def invalidate_subscription_catalog_cache() -> None:
    global _CATALOG_CACHE, _CATALOG_CACHE_AT
    _CATALOG_CACHE = None
    _CATALOG_CACHE_AT = 0.0


def get_subscription_catalog() -> dict:
    """Synchronous JSON fallback catalog (used for defaults and unit tests)."""
    catalog_path = Path(__file__).resolve().parents[2] / "config" / "subscription_plans.json"
    with catalog_path.open("r", encoding="utf-8") as file:
        catalog = json.load(file)
    if not isinstance(catalog.get("plans"), list) or not catalog["plans"]:
        raise ValueError("Katalog paket langganan kosong atau tidak valid.")

    enriched_plans = []
    for idx, plan in enumerate(catalog["plans"]):
        pid = str(plan.get("id", "")).strip().lower()
        enriched = dict(plan)
        enriched["id"] = pid
        if "max_branches" not in enriched:
            enriched["max_branches"] = DEFAULT_PLAN_MAX_BRANCHES.get(pid, 1)
        enriched["entitlements"] = normalize_entitlements(plan.get("entitlements"), pid)
        enriched["sort_order"] = int(plan.get("sort_order", idx))
        enriched_plans.append(enriched)

    return {
        "currency": catalog.get("currency", "IDR"),
        "feature_definitions": FEATURE_DEFINITIONS,
        "plans": enriched_plans,
    }


def _plan_row_to_dict(row: SubscriptionPlan) -> Dict[str, Any]:
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description or "",
        "prices": {
            "1": int(row.monthly_price or 0),
            "12": int(row.yearly_price or 0),
        },
        "max_branches": row.max_branches,
        "entitlements": normalize_entitlements(row.entitlements, row.id),
        "features": list(row.features) if isinstance(row.features, list) else [],
        "sort_order": int(row.sort_order or 0),
    }


async def ensure_subscription_plans_seeded(db: AsyncSession) -> List[SubscriptionPlan]:
    """Ensures the subscription_plans table contains all default plans from JSON."""
    existing_rows = list(
        (await db.scalars(select(SubscriptionPlan).order_by(SubscriptionPlan.sort_order.asc()))).all()
    )
    if existing_rows:
        return existing_rows

    fallback = get_subscription_catalog()
    created: List[SubscriptionPlan] = []
    for idx, item in enumerate(fallback["plans"]):
        prices = item.get("prices") or {}
        row = SubscriptionPlan(
            id=item["id"],
            name=item["name"],
            description=item.get("description", ""),
            monthly_price=int(prices.get("1", 0)),
            yearly_price=int(prices.get("12", 0)),
            max_branches=item.get("max_branches"),
            entitlements=normalize_entitlements(item.get("entitlements"), item["id"]),
            features=list(item.get("features") or []),
            sort_order=idx,
            is_active=True,
        )
        db.add(row)
        created.append(row)
    await db.flush()
    return created


async def get_subscription_catalog_db(db: AsyncSession, force_refresh: bool = False) -> Dict[str, Any]:
    """Reads live subscription plans from MySQL (auto-seeding if empty) with short in-memory TTL cache."""
    global _CATALOG_CACHE, _CATALOG_CACHE_AT
    now_ts = time.monotonic()
    if (
        not force_refresh
        and _CATALOG_CACHE is not None
        and (now_ts - _CATALOG_CACHE_AT) < _CATALOG_CACHE_TTL_SECONDS
    ):
        return _CATALOG_CACHE

    try:
        rows = await ensure_subscription_plans_seeded(db)
        active_rows = [r for r in rows if r.is_active]
        catalog = {
            "currency": "IDR",
            "feature_definitions": FEATURE_DEFINITIONS,
            "plans": [_plan_row_to_dict(r) for r in active_rows],
        }
        _CATALOG_CACHE = catalog
        _CATALOG_CACHE_AT = now_ts
        return catalog
    except Exception:
        return get_subscription_catalog()


def is_tenant_subscription_active(tenant: Tenant) -> bool:
    plan_id = (tenant.subscription_plan or "free").strip().lower()
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    expires_at = tenant.subscription_expires_at
    return bool(
        plan_id in PAID_PLAN_IDS
        and expires_at is not None
        and expires_at > now_utc
    )


async def get_tenant_entitlements(db: AsyncSession, tenant: Tenant) -> Dict[str, Any]:
    """Resolves a tenant's live plan entitlements and branch limit from the database catalog."""
    plan_id = (tenant.subscription_plan or "free").strip().lower()
    is_active = is_tenant_subscription_active(tenant)

    if not is_active or plan_id == "free":
        return {
            "plan_id": plan_id,
            "plan_name": "Belum Berlangganan",
            "has_active_subscription": False,
            "max_branches": 1,
            "entitlements": {k: False for k in ALL_FEATURE_KEYS},
        }

    if plan_id == "standard":
        return {
            "plan_id": "standard",
            "plan_name": "Standard",
            "has_active_subscription": True,
            "max_branches": None,
            "entitlements": {k: True for k in ALL_FEATURE_KEYS},
        }

    catalog = await get_subscription_catalog_db(db)
    plan = next((p for p in catalog["plans"] if p["id"].lower() == plan_id), None)
    if not plan:
        return {
            "plan_id": plan_id,
            "plan_name": plan_id.title(),
            "has_active_subscription": True,
            "max_branches": DEFAULT_PLAN_MAX_BRANCHES.get(plan_id, 1),
            "entitlements": normalize_entitlements(None, plan_id),
        }

    return {
        "plan_id": plan["id"],
        "plan_name": plan["name"],
        "has_active_subscription": True,
        "max_branches": plan.get("max_branches"),
        "entitlements": normalize_entitlements(plan.get("entitlements"), plan["id"]),
    }


def add_months(value: datetime, months: int) -> datetime:
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return value.replace(year=year, month=month, day=day)


async def apply_verified_subscription(db: AsyncSession, payment: MidtransPayment) -> None:
    if payment.payment_type != "SUBSCRIPTION" or payment.status != "SUCCESS" or payment.subscription_applied_at:
        return
    try:
        plan_id, month_text = (payment.business_reference_id or "").split("|", 1)
        months = int(month_text)
        if months < 1 or months > 60:
            return
    except (ValueError, AttributeError):
        return
    catalog = await get_subscription_catalog_db(db)
    plan = next((item for item in catalog["plans"] if item["id"].lower() == plan_id.lower()), None)
    if not plan or str(months) not in plan.get("prices", {}):
        return
    now = datetime.utcnow()
    claim = await db.execute(
        update(MidtransPayment)
        .where(
            MidtransPayment.id == payment.id,
            MidtransPayment.status == "SUCCESS",
            MidtransPayment.subscription_applied_at.is_(None),
        )
        .values(subscription_applied_at=now)
    )
    if (claim.rowcount or 0) != 1:
        return
    tenant = await db.get(Tenant, payment.tenant_id, with_for_update=True)
    if not tenant:
        return
    base = tenant.subscription_expires_at if tenant.subscription_expires_at and tenant.subscription_expires_at > now else now
    tenant.subscription_plan = plan["id"]
    tenant.subscription_started_at = tenant.subscription_started_at or now
    tenant.subscription_expires_at = add_months(base, months)
    payment.subscription_applied_at = now
    await db.flush()


def platform_payment_ready() -> bool:
    settings = get_settings()
    return bool(
        settings.MIDTRANS_PLATFORM_MERCHANT_ID
        and settings.MIDTRANS_PLATFORM_CLIENT_KEY
        and settings.MIDTRANS_PLATFORM_SERVER_KEY
    )
