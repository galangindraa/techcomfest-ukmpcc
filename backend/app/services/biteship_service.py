import base64
import hashlib
import os
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.exceptions import EntityNotFoundException, ValidationException
from app.core.logging import logger
from app.integrations.biteship.client import BiteshipClient
from app.models.branch import Branch
from app.models.customer_order import CustomerOrder
from app.models.delivery_config import TenantDeliveryConfig
from app.models.tenant import Tenant
from app.models.tenant import Tenant


def _delivery_aes_key() -> bytes:
    settings = get_settings()
    secret = (settings.MIDTRANS_CREDENTIAL_ENCRYPTION_KEY or settings.SECRET_KEY or "").strip()
    if len(secret) < 16:
        raise ValidationException("Encryption key server belum dikonfigurasi.")
    return hashlib.sha256(f"biteship:{secret}".encode("utf-8")).digest()


def _encrypt_api_key(api_key: str, tenant_id: str) -> str:
    nonce = os.urandom(12)
    ciphertext = AESGCM(_delivery_aes_key()).encrypt(
        nonce, api_key.encode("utf-8"), tenant_id.encode("utf-8")
    )
    return "v1:" + base64.urlsafe_b64encode(nonce + ciphertext).decode("ascii")


def _decrypt_api_key(encrypted: str, tenant_id: str) -> str:
    try:
        if not encrypted.startswith("v1:"):
            raise ValueError("Unsupported version")
        raw = base64.urlsafe_b64decode(encrypted[3:].encode("ascii"))
        return AESGCM(_delivery_aes_key()).decrypt(
            raw[:12], raw[12:], tenant_id.encode("utf-8")
        ).decode("utf-8")
    except (InvalidTag, ValueError, UnicodeDecodeError) as exc:
        raise ValidationException("API Key Biteship tidak dapat didekripsi. Silakan simpan ulang API key Anda.") from exc


def _mask_api_key(api_key: str) -> str:
    clean = (api_key or "").strip()
    if len(clean) <= 12:
        return "****" + clean[-4:] if len(clean) >= 4 else "****"
    return f"{clean[:13]}••••{clean[-4:]}"


def _clean_phone(raw: Optional[str]) -> str:
    digits = "".join(ch for ch in (raw or "") if ch.isdigit())
    if digits.startswith("62"):
        return "0" + digits[2:]
    if digits.startswith("8"):
        return "0" + digits
    return digits


class BiteshipService:
    """Manages per-tenant Biteship configuration, live shipping rates, order dispatch, and tracking."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_config(self, tenant_id: str) -> Optional[TenantDeliveryConfig]:
        return await self.db.scalar(
            select(TenantDeliveryConfig).where(
                TenantDeliveryConfig.tenant_id == tenant_id,
                TenantDeliveryConfig.provider == "biteship",
            )
        )

    async def get_client_and_config(
        self, tenant_id: str
    ) -> Tuple[BiteshipClient, Optional[TenantDeliveryConfig]]:
        cfg = await self.get_config(tenant_id)
        if cfg and cfg.is_enabled and cfg.api_key_encrypted:
            api_key = _decrypt_api_key(cfg.api_key_encrypted, tenant_id)
            return BiteshipClient(api_key=api_key), cfg

        settings = get_settings()
        if settings.BITESHIP_API_KEY:
            return BiteshipClient(api_key=settings.BITESHIP_API_KEY), cfg

        raise ValidationException(
            "Integrasi kurir Biteship belum dikonfigurasi untuk toko ini. Atur API Key Biteship di menu Integrasi."
        )

    async def get_status(self, tenant_id: str) -> Dict[str, Any]:
        cfg = await self.get_config(tenant_id)
        if not cfg:
            return {
                "is_connected": False,
                "is_enabled": False,
                "provider": "biteship",
                "enabled_couriers": "gojek,grab",
            }
        return {
            "is_connected": bool(cfg.is_enabled and cfg.api_key_encrypted),
            "is_enabled": cfg.is_enabled,
            "provider": cfg.provider,
            "environment": cfg.environment,
            "api_key_masked": cfg.api_key_masked,
            "origin_contact_name": cfg.origin_contact_name,
            "origin_contact_phone": cfg.origin_contact_phone,
            "origin_address": cfg.origin_address,
            "origin_area_id": cfg.origin_area_id,
            "origin_area_name": cfg.origin_area_name,
            "origin_postal_code": cfg.origin_postal_code,
            "origin_latitude": cfg.origin_latitude,
            "origin_longitude": cfg.origin_longitude,
            "enabled_couriers": cfg.enabled_couriers,
        }

    async def connect(
        self,
        tenant_id: str,
        *,
        api_key: Optional[str],
        origin_contact_name: Optional[str] = None,
        origin_contact_phone: Optional[str] = None,
        origin_address: Optional[str] = None,
        origin_area_id: Optional[str] = None,
        origin_area_name: Optional[str] = None,
        origin_postal_code: Optional[str] = None,
        origin_latitude: Optional[float] = None,
        origin_longitude: Optional[float] = None,
        enabled_couriers: str = "gojek,grab",
        is_enabled: bool = True,
    ) -> Dict[str, Any]:
        existing = await self.get_config(tenant_id)
        clean_key = (api_key or "").strip()

        if clean_key and "••••" not in clean_key:
            client = BiteshipClient(api_key=clean_key)
            await client.list_couriers()
            encrypted = _encrypt_api_key(clean_key, tenant_id)
            masked = _mask_api_key(clean_key)
            env_name = "PRODUCTION" if clean_key.startswith("biteship_live.") else "SANDBOX"
        elif existing and existing.api_key_encrypted:
            encrypted = existing.api_key_encrypted
            masked = existing.api_key_masked
            env_name = existing.environment
        else:
            raise ValidationException("API Key Biteship wajib diisi.")

        main_branch = await self.db.scalar(
            select(Branch).where(Branch.tenant_id == tenant_id, Branch.is_main.is_(True))
        )
        tenant_obj = await self.db.get(Tenant, tenant_id)

        resolved_name = (
            (origin_contact_name or "").strip()
            or (existing.origin_contact_name if existing and existing.origin_contact_name else "")
            or (tenant_obj.business_name if tenant_obj else "Toko")
        )
        raw_phone = (
            (origin_contact_phone or "").strip()
            or (main_branch.phone_number if main_branch and main_branch.phone_number else "")
            or (existing.origin_contact_phone if existing and existing.origin_contact_phone else "")
            or (tenant_obj.store_whatsapp if tenant_obj and tenant_obj.store_whatsapp else "")
            or "628000000000"
        )
        resolved_phone = _clean_phone(raw_phone) or raw_phone
        resolved_address = (
            (origin_address or "").strip()
            or (main_branch.address if main_branch and main_branch.address else "")
            or (existing.origin_address if existing and existing.origin_address else "")
            or (tenant_obj.business_address if tenant_obj and tenant_obj.business_address else "")
            or "Alamat cabang diatur di menu Cabang"
        )
        resolved_postal = (
            (origin_postal_code or "").strip()
            or (main_branch.postal_code if main_branch and main_branch.postal_code else "")
            or (existing.origin_postal_code if existing else None)
        )
        resolved_lat = (
            origin_latitude
            if origin_latitude is not None
            else (
                main_branch.latitude
                if main_branch and main_branch.latitude is not None
                else (existing.origin_latitude if existing else None)
            )
        )
        resolved_lng = (
            origin_longitude
            if origin_longitude is not None
            else (
                main_branch.longitude
                if main_branch and main_branch.longitude is not None
                else (existing.origin_longitude if existing else None)
            )
        )

        clean_couriers = ",".join(
            c.strip().lower() for c in (enabled_couriers or "").split(",") if c.strip() in ("gojek", "grab")
        ) or "gojek,grab"

        if existing:
            existing.api_key_encrypted = encrypted
            existing.api_key_masked = masked
            existing.environment = env_name
            existing.is_enabled = is_enabled
            existing.origin_contact_name = resolved_name
            existing.origin_contact_phone = resolved_phone
            existing.origin_address = resolved_address
            existing.origin_area_id = origin_area_id.strip() if origin_area_id else existing.origin_area_id
            existing.origin_area_name = origin_area_name.strip() if origin_area_name else existing.origin_area_name
            existing.origin_postal_code = resolved_postal or None
            existing.origin_latitude = resolved_lat
            existing.origin_longitude = resolved_lng
            existing.enabled_couriers = clean_couriers
            cfg = existing
        else:
            cfg = TenantDeliveryConfig(
                tenant_id=tenant_id,
                provider="biteship",
                is_enabled=is_enabled,
                environment=env_name,
                api_key_encrypted=encrypted,
                api_key_masked=masked,
                origin_contact_name=resolved_name,
                origin_contact_phone=resolved_phone,
                origin_address=resolved_address,
                origin_area_id=origin_area_id.strip() if origin_area_id else None,
                origin_area_name=origin_area_name.strip() if origin_area_name else None,
                origin_postal_code=resolved_postal or None,
                origin_latitude=resolved_lat,
                origin_longitude=resolved_lng,
                enabled_couriers=clean_couriers,
            )
            self.db.add(cfg)

        await self.db.flush()
        return await self.get_status(tenant_id)

    async def _resolve_origin_for_branch(
        self,
        tenant_id: str,
        branch_id: Optional[str],
        cfg: Optional[TenantDeliveryConfig],
    ) -> Dict[str, Any]:
        """Resolves pickup address, coordinates, postal code, and contact strictly per branch."""
        branch: Optional[Branch] = None
        if branch_id:
            branch = await self.db.scalar(
                select(Branch).where(Branch.id == branch_id, Branch.tenant_id == tenant_id)
            )
        if not branch:
            branch = await self.db.scalar(
                select(Branch).where(Branch.tenant_id == tenant_id, Branch.is_main.is_(True))
            )

        tenant_obj = await self.db.get(Tenant, tenant_id)
        allow_cfg_fallback = (branch is None) or bool(branch.is_main)

        lat = branch.latitude if (branch and branch.latitude is not None) else (cfg.origin_latitude if (allow_cfg_fallback and cfg) else None)
        lng = branch.longitude if (branch and branch.longitude is not None) else (cfg.origin_longitude if (allow_cfg_fallback and cfg) else None)
        postal = (
            (branch.postal_code or "").strip()
            if (branch and branch.postal_code)
            else ((cfg.origin_postal_code or "").strip() if (allow_cfg_fallback and cfg and cfg.origin_postal_code) else "")
        )
        address = (
            (branch.address or "").strip()
            if (branch and branch.address)
            else ((cfg.origin_address or "").strip() if (allow_cfg_fallback and cfg and cfg.origin_address) else "")
        )
        area_id = cfg.origin_area_id if (allow_cfg_fallback and cfg and lat is None) else None

        branch_label = branch.name.strip() if (branch and branch.name) else ""
        biz_name = tenant_obj.business_name.strip() if (tenant_obj and tenant_obj.business_name) else ""
        contact_name = (
            f"{biz_name} ({branch_label})"
            if (biz_name and branch_label and not (branch and branch.is_main))
            else (biz_name or (cfg.origin_contact_name if cfg else "Toko"))
        )
        raw_phone = (
            (branch.phone_number or "").strip()
            if (branch and branch.phone_number)
            else ((cfg.origin_contact_phone or "").strip() if cfg else "")
        ) or (tenant_obj.store_whatsapp if (tenant_obj and tenant_obj.store_whatsapp) else "")
        contact_phone = _clean_phone(raw_phone) or raw_phone

        return {
            "branch_name": branch_label or "Cabang",
            "address": address,
            "postal_code": postal or None,
            "latitude": lat,
            "longitude": lng,
            "area_id": area_id,
            "contact_name": contact_name[:150],
            "contact_phone": contact_phone,
        }

    async def disconnect(self, tenant_id: str) -> None:
        cfg = await self.get_config(tenant_id)
        if cfg:
            await self.db.delete(cfg)
            await self.db.flush()

    async def search_areas(self, tenant_id: str, query: str) -> List[Dict[str, Any]]:
        client, _ = await self.get_client_and_config(tenant_id)
        raw_areas = await client.search_areas(query)
        return [
            {
                "id": a.get("id"),
                "name": a.get("name"),
                "country_name": a.get("country_name"),
                "postal_code": str(a.get("postal_code") or ""),
                "administrative_division_level_1_name": a.get("administrative_division_level_1_name"),
                "administrative_division_level_2_name": a.get("administrative_division_level_2_name"),
                "administrative_division_level_3_name": a.get("administrative_division_level_3_name"),
            }
            for a in raw_areas
            if a.get("id")
        ]

    async def get_rates(
        self,
        tenant_id: str,
        *,
        branch_id: Optional[str] = None,
        destination_area_id: Optional[str] = None,
        destination_postal_code: Optional[str] = None,
        destination_latitude: Optional[float] = None,
        destination_longitude: Optional[float] = None,
        items: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        client, cfg = await self.get_client_and_config(tenant_id)
        if not cfg or not cfg.is_enabled:
            raise ValidationException("Layanan pesan antar Biteship belum diaktifkan oleh toko ini.")
        origin = await self._resolve_origin_for_branch(tenant_id, branch_id, cfg)
        has_origin_coord = origin["latitude"] is not None and origin["longitude"] is not None
        if not (origin["area_id"] or origin["postal_code"] or has_origin_coord):
            raise ValidationException(
                f"Titik pin peta untuk {origin['branch_name']} belum diatur di menu Cabang."
            )
        has_dest_coord = destination_latitude is not None and destination_longitude is not None
        if not (destination_area_id or destination_postal_code or has_dest_coord):
            raise ValidationException("Tandai titik lokasi di peta atau pilih area tujuan pengantaran terlebih dahulu.")

        normalized_items = []
        for it in items:
            qty = max(1, int(it.get("quantity") or 1))
            val = max(1000, int(round(float(it.get("value") or it.get("price") or 15000))))
            weight = max(100, int(it.get("weight") or 350))
            normalized_items.append(
                {
                    "name": str(it.get("name") or "Pesanan Menu")[:100],
                    "value": val,
                    "weight": weight,
                    "quantity": qty,
                }
            )
        if not normalized_items:
            normalized_items = [{"name": "Pesanan Toko", "value": 25000, "weight": 400, "quantity": 1}]

        dest_postal_int = None
        if destination_postal_code and str(destination_postal_code).isdigit():
            dest_postal_int = int(str(destination_postal_code))
        orig_postal_int = None
        if origin["postal_code"] and str(origin["postal_code"]).isdigit():
            orig_postal_int = int(str(origin["postal_code"]))

        pricing = await client.get_rates(
            origin_area_id=origin["area_id"],
            destination_area_id=destination_area_id,
            origin_postal_code=orig_postal_int if not origin["area_id"] else None,
            destination_postal_code=dest_postal_int if not destination_area_id else None,
            origin_latitude=origin["latitude"],
            origin_longitude=origin["longitude"],
            destination_latitude=destination_latitude,
            destination_longitude=destination_longitude,
            couriers=cfg.enabled_couriers,
            items=normalized_items,
        )

        rates = []
        for p in pricing:
            price_val = int(round(float(p.get("price") or 0)))
            if price_val <= 0:
                continue
            rates.append(
                {
                    "courier_code": str(p.get("company") or "").lower(),
                    "courier_name": str(p.get("courier_name") or p.get("company") or "").strip(),
                    "courier_service_code": str(p.get("type") or "").lower(),
                    "courier_service_name": str(p.get("courier_service_name") or p.get("type") or "").strip(),
                    "description": str(p.get("description") or "").strip(),
                    "duration": str(p.get("duration") or p.get("shipment_duration_range") or "").strip(),
                    "price": price_val,
                    "service_type": str(p.get("service_type") or "").strip(),
                }
            )

        rates.sort(key=lambda r: r["price"])
        return rates

    async def dispatch_order(
        self,
        tenant_id: str,
        order: CustomerOrder,
        notify_wa: bool = True,
    ) -> CustomerOrder:
        if order.fulfillment_method != "DELIVERY":
            raise ValidationException("Pesanan ini bukan pesanan Pesan Antar (Delivery).")
        if order.biteship_order_id:
            return await self.sync_order_tracking(tenant_id, order)
        if (order.payment_status or "").upper() not in ("SUCCESS", "PAID"):
            raise ValidationException(
                "Pesanan belum lunas. Driver hanya bisa dipanggil setelah pembayaran terkonfirmasi."
            )

        client, cfg = await self.get_client_and_config(tenant_id)
        if not cfg or not cfg.is_enabled:
            raise ValidationException("Konfigurasi Biteship toko belum aktif.")
        if not order.delivery_address:
            raise ValidationException("Alamat pengantaran pelanggan kosong.")
        if not order.courier_company or not order.courier_type:
            raise ValidationException("Kurir dan layanan pengiriman belum dipilih untuk pesanan ini.")

        items_payload = [
            {
                "name": it.product_name[:100],
                "value": max(1000, int(round(float(it.unit_price or 1000)))),
                "weight": 350,
                "quantity": max(1, int(it.quantity or 1)),
            }
            for it in (order.items or [])
        ]
        if not items_payload:
            items_payload = [
                {
                    "name": f"Pesanan {order.order_number}",
                    "value": max(1000, int(round(float(order.total_amount or 10000)))),
                    "weight": 400,
                    "quantity": 1,
                }
            ]

        origin = await self._resolve_origin_for_branch(tenant_id, order.branch_id, cfg)
        if not origin["address"]:
            raise ValidationException(
                f"Alamat penjemputan untuk {origin['branch_name']} belum diisi di menu Cabang."
            )
        if not (origin["latitude"] is not None and origin["longitude"] is not None) and not origin["area_id"] and not origin["postal_code"]:
            raise ValidationException(
                f"Pin peta penjemputan untuk {origin['branch_name']} belum diatur di menu Cabang."
            )

        payload: Dict[str, Any] = {
            "shipper_contact_name": origin["contact_name"],
            "shipper_contact_phone": origin["contact_phone"],
            "origin_contact_name": origin["contact_name"],
            "origin_contact_phone": origin["contact_phone"],
            "origin_address": origin["address"],
            "destination_contact_name": order.customer_name,
            "destination_contact_phone": _clean_phone(order.customer_phone) or order.customer_phone,
            "destination_address": order.delivery_address,
            "destination_note": order.delivery_note or order.notes or "",
            "courier_company": order.courier_company,
            "courier_type": order.courier_type,
            "delivery_type": "now",
            "order_note": f"MITRA Order {order.order_number}",
            "items": items_payload,
        }
        if origin["area_id"]:
            payload["origin_area_id"] = origin["area_id"]
        if origin["postal_code"] and str(origin["postal_code"]).isdigit():
            payload["origin_postal_code"] = int(origin["postal_code"])
        if origin["latitude"] is not None and origin["longitude"] is not None:
            payload["origin_coordinate"] = {
                "latitude": origin["latitude"],
                "longitude": origin["longitude"],
            }
        if order.delivery_area_id:
            payload["destination_area_id"] = order.delivery_area_id
        if order.delivery_postal_code and str(order.delivery_postal_code).isdigit():
            payload["destination_postal_code"] = int(order.delivery_postal_code)
        if order.delivery_latitude is not None and order.delivery_longitude is not None:
            payload["destination_coordinate"] = {
                "latitude": order.delivery_latitude,
                "longitude": order.delivery_longitude,
            }

        res = await client.create_order(payload)
        self._apply_biteship_order_snapshot(order, res)
        if not order.tracking_url and order.biteship_tracking_id:
            try:
                trk = await client.get_tracking(order.biteship_tracking_id)
                courier_info = trk.get("courier") if isinstance(trk.get("courier"), dict) else {}
                if trk.get("link"):
                    order.tracking_url = str(trk["link"])
                elif courier_info.get("link"):
                    order.tracking_url = str(courier_info["link"])
                if courier_info.get("driver_name") and not order.driver_name:
                    order.driver_name = str(courier_info["driver_name"])
                if courier_info.get("driver_phone") and not order.driver_phone:
                    order.driver_phone = str(courier_info["driver_phone"])
            except Exception as exc:
                logger.warning(f"Biteship initial tracking lookup failed for {order.order_number}: {exc}")
        if order.status == "CONFIRMED":
            order.status = "PREPARING"
        await self.db.flush()

        # Best-effort notify customer via WAHA WhatsApp (skipped when caller
        # embeds tracking details directly into the payment receipt message)
        if notify_wa:
            await self._notify_customer_delivery_wa(tenant_id, order)
        return order

    async def sync_order_tracking(self, tenant_id: str, order: CustomerOrder) -> CustomerOrder:
        if not order.biteship_order_id:
            raise ValidationException("Pesanan ini belum dipanggilkan driver di Biteship.")
        client, _ = await self.get_client_and_config(tenant_id)
        res = await client.get_order(order.biteship_order_id)
        self._apply_biteship_order_snapshot(order, res)

        if order.biteship_tracking_id:
            try:
                trk = await client.get_tracking(order.biteship_tracking_id)
                courier_info = trk.get("courier") if isinstance(trk.get("courier"), dict) else {}
                driver_name = courier_info.get("driver_name") or courier_info.get("name")
                driver_phone = courier_info.get("driver_phone") or courier_info.get("phone")
                if driver_name:
                    order.driver_name = str(driver_name)
                if driver_phone:
                    order.driver_phone = str(driver_phone)
                if trk.get("link"):
                    order.tracking_url = str(trk["link"])
                elif courier_info.get("link"):
                    order.tracking_url = str(courier_info["link"])

                trk_status = trk.get("status")
                if not trk_status and isinstance(trk.get("history"), list) and trk["history"]:
                    last_hist = trk["history"][-1]
                    if isinstance(last_hist, dict) and last_hist.get("status"):
                        trk_status = last_hist["status"]
                if trk_status:
                    order.delivery_status = str(trk_status)
            except Exception as exc:
                logger.warning(f"Biteship tracking sync fallback for {order.order_number}: {exc}")

        deliv_lower = (order.delivery_status or "").lower()
        if deliv_lower == "delivered" and order.status != "COMPLETED":
            order.status = "COMPLETED"
        elif deliv_lower in ("picked", "dropping_off") and order.status not in ("READY", "COMPLETED"):
            order.status = "READY"

        order.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
        await self.db.flush()
        return order

    def _apply_biteship_order_snapshot(self, order: CustomerOrder, data: Dict[str, Any]) -> None:
        if data.get("id"):
            order.biteship_order_id = str(data["id"])
        if data.get("status"):
            order.delivery_status = str(data["status"])

        courier = data.get("courier") if isinstance(data.get("courier"), dict) else {}
        if courier.get("tracking_id"):
            order.biteship_tracking_id = str(courier["tracking_id"])
        if courier.get("waybill_id"):
            order.biteship_waybill_id = str(courier["waybill_id"])
        link = courier.get("link") or data.get("link") or courier.get("tracking_url")
        if link:
            order.tracking_url = str(link)
        driver_name = courier.get("driver_name") or courier.get("name")
        if driver_name:
            order.driver_name = str(driver_name)
        driver_phone = courier.get("driver_phone") or courier.get("phone")
        if driver_phone:
            order.driver_phone = str(driver_phone)

    async def _notify_customer_delivery_wa(self, tenant_id: str, order: CustomerOrder) -> None:
        phone = _clean_phone(order.customer_phone)
        if not phone or len(phone) < 8:
            return
        try:
            from app.models.whatsapp_config import WASessionStatus, WhatsAppConfig
            from app.services.whatsapp_service import WhatsAppService

            wa_cfg = await self.db.scalar(
                select(WhatsAppConfig).where(
                    WhatsAppConfig.tenant_id == tenant_id,
                    WhatsAppConfig.is_enabled.is_(True),
                    WhatsAppConfig.status == WASessionStatus.CONNECTED,
                )
            )
            if not wa_cfg:
                return
            tenant = await self.db.get(Tenant, tenant_id)
            biz = tenant.business_name if tenant else "MITRA"
            lines = [
                f"🛵 *Driver Dipanggil — {biz}*",
                f"No. Pesanan: {order.order_number}",
                f"Kurir: {order.courier_service_name or order.courier_company or 'Biteship'}",
            ]
            if order.biteship_waybill_id:
                lines.append(f"No. Resi: {order.biteship_waybill_id}")
            if order.driver_name:
                lines.append(f"Driver: {order.driver_name} ({order.driver_phone or '-'})")
            if order.tracking_url:
                lines.append(f"Lacak Pengiriman: {order.tracking_url}")
            client = WhatsAppService(self.db)._get_tenant_client(wa_cfg)
            await client.send_text(phone, "\n".join(lines))
        except Exception as exc:
            logger.warning(f"Failed sending Biteship WA notification for {order.order_number}: {exc}")
