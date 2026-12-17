"""
WhatsApp integration service — manages per-tenant WAHA sessions.

Handles setup, QR retrieval, connection status polling,
disconnect/reconnect, and webhook routing.
"""

from datetime import datetime, timezone
import ipaddress
import socket
from typing import Optional
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.exceptions import ValidationException, NotFoundException
from app.core.logging import logger
from app.database.base import utc_now
from app.integrations.whatsapp.tenant_client import TenantWAHAClient
from app.models.whatsapp_config import WhatsAppConfig, WASessionStatus


class WhatsAppService:
    """Service layer for per-tenant WhatsApp (WAHA) integration."""

    def __init__(self, session: AsyncSession):
        self.session = session

    @staticmethod
    def _extract_qr_value(data: dict) -> Optional[str]:
        """Accepts WAHA's QR value, text, or {data, mimetype} image response."""
        value = data.get("value") or data.get("qr") or data.get("code")
        if value:
            return value
        raw = data.get("data")
        if not raw:
            return None
        mimetype = data.get("mimetype") or "image/png"
        if mimetype.startswith("image/") and not raw.startswith("data:image/"):
            return f"data:{mimetype};base64,{raw}"
        return raw

    # ── Helpers ────────────────────────────────────────────────────────

    @staticmethod
    def validate_waha_base_url(raw_url: str) -> str:
        """
        Validates WAHA gateway URL against SSRF targets (loopback, private, link-local,
        metadata IPs). Allows the server-configured WAHA_BASE_URL origin explicitly.
        """
        url = (raw_url or "").strip().rstrip("/")
        if not url:
            raise ValidationException("URL gateway WAHA wajib diisi.")
        if not url.startswith(("http://", "https://")):
            url = f"http://{url}"

        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValidationException("URL gateway WAHA tidak valid.")
        if parsed.username or parsed.password:
            raise ValidationException("URL gateway WAHA tidak boleh mengandung kredensial.")

        settings = get_settings()
        default_parsed = urlparse((settings.WAHA_BASE_URL or "").strip())
        if (
            default_parsed.hostname
            and parsed.scheme == default_parsed.scheme
            and parsed.hostname.lower() == default_parsed.hostname.lower()
            and parsed.port == default_parsed.port
        ):
            return url

        host = parsed.hostname.lower()
        if host in ("localhost", "host.docker.internal") or host.endswith(".local") or host.endswith(".internal"):
            raise ValidationException("URL WAHA internal/loopback tidak diizinkan.")

        try:
            addr_infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
        except OSError:
            raise ValidationException("Hostname gateway WAHA tidak dapat di-resolve.")

        for _, _, _, _, sockaddr in addr_infos:
            ip_str = sockaddr[0].split("%")[0]
            try:
                ip_obj = ipaddress.ip_address(ip_str)
            except ValueError:
                raise ValidationException("Alamat IP gateway WAHA tidak valid.")
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
                or ip_obj.is_unspecified
            ):
                raise ValidationException("Alamat IP privat/loopback/metadata tidak diizinkan untuk URL WAHA.")

        return url

    def _generate_session_name(self, tenant_id: str) -> str:
        """Generates a unique WAHA session name strictly isolated per tenant."""
        short = tenant_id.replace("-", "")[:12]
        return f"mitra_{short}"

    def _build_webhook_url(self, session_name: str) -> str:
        """
        Builds the inbound webhook URL that WAHA should POST events to.
        Uses a session-specific path so we can route to the correct tenant.
        """
        backend_host = get_settings().resolved_backend_public_url
        return f"{backend_host}/api/v1/integrations/whatsapp/webhook/{session_name}"

    @staticmethod
    def _is_local_url(raw_url: Optional[str]) -> bool:
        if not raw_url:
            return True
        host = (urlparse(raw_url.strip()).hostname or "").lower()
        return host in ("localhost", "127.0.0.1", "0.0.0.0", "host.docker.internal")

    def _sync_runtime_urls(self, config: WhatsAppConfig) -> None:
        """Promotes stale local or previous tunnel WAHA/webhook URLs from active server env."""
        settings = get_settings()
        env_waha = (settings.WAHA_BASE_URL or "").strip().rstrip("/")
        if env_waha and not self._is_local_url(env_waha):
            current_waha = (config.waha_base_url or "").strip().rstrip("/")
            if (
                self._is_local_url(current_waha)
                or "trycloudflare.com" in current_waha
                or settings.is_serverless
            ) and current_waha != env_waha:
                config.waha_base_url = self.validate_waha_base_url(env_waha)

        public_backend = settings.resolved_backend_public_url
        if public_backend and not self._is_local_url(public_backend) and self._is_local_url(config.webhook_url):
            config.webhook_url = self._build_webhook_url(
                config.session_name or self._generate_session_name(config.tenant_id)
            )

    def _get_tenant_client(self, config: WhatsAppConfig) -> TenantWAHAClient:
        """Creates a TenantWAHAClient from stored configuration."""
        self._sync_runtime_urls(config)
        base_url = self.validate_waha_base_url(config.waha_base_url)
        settings = get_settings()
        session_name = config.session_name or self._generate_session_name(config.tenant_id)
        return TenantWAHAClient(
            base_url=base_url,
            session_name=session_name,
            api_key=config.waha_api_key or settings.WAHA_API_KEY,
        )

    async def _maybe_adopt_core_default_session(
        self,
        config: WhatsAppConfig,
        client: TenantWAHAClient,
    ) -> TenantWAHAClient:
        """
        WAHA Core only allows the 'default' session. When connected to a WAHA Core server
        and no other tenant already owns 'default', bind this tenant cleanly to 'default'.
        """
        default_session = (get_settings().WAHA_SESSION or "default").strip() or "default"
        if client.session_name == default_session:
            return client
        if not await client.is_core_tier():
            return client
        existing_default = await self.get_config_by_session(default_session)
        if existing_default and existing_default.tenant_id != config.tenant_id:
            return client
        config.session_name = default_session
        config.webhook_url = self._build_webhook_url(default_session)
        return TenantWAHAClient(
            base_url=client.base_url,
            session_name=default_session,
            api_key=client.api_key,
        )

    # ── CRUD ──────────────────────────────────────────────────────────

    async def get_config(self, tenant_id: str) -> Optional[WhatsAppConfig]:
        """Returns the WhatsApp configuration for a tenant, if any."""
        stmt = select(WhatsAppConfig).where(WhatsAppConfig.tenant_id == tenant_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_config_by_session(self, session_name: str) -> Optional[WhatsAppConfig]:
        """Looks up WhatsApp configuration strictly by unique WAHA session name."""
        stmt = (
            select(WhatsAppConfig)
            .where(WhatsAppConfig.session_name == session_name)
            .order_by(WhatsAppConfig.updated_at.desc())
        )
        result = await self.session.execute(stmt)
        return result.scalars().first()

    # ── Setup ─────────────────────────────────────────────────────────

    async def setup(
        self,
        tenant_id: str,
        waha_base_url: Optional[str] = None,
        waha_api_key: Optional[str] = None,
        auto_reply: bool = True,
    ) -> WhatsAppConfig:
        """
        Creates or updates the WhatsApp configuration for a tenant
        and starts a WAHA session so a QR code can be scanned.
        """
        settings = get_settings()
        env_waha = (settings.WAHA_BASE_URL or "").strip().rstrip("/")
        raw_url = (waha_base_url or "").strip()
        if not raw_url or (self._is_local_url(raw_url) and env_waha and not self._is_local_url(env_waha) and settings.is_serverless):
            raw_url = env_waha or "http://localhost:3000"
        waha_base_url = self.validate_waha_base_url(raw_url)

        config = await self.get_config(tenant_id)

        if config:
            # Update existing config
            config.session_name = self._generate_session_name(tenant_id)
            config.webhook_url = self._build_webhook_url(config.session_name)
            config.waha_base_url = waha_base_url
            if waha_api_key is not None:
                config.waha_api_key = waha_api_key
            config.auto_reply = auto_reply
            config.is_enabled = True
            config.updated_at = utc_now()
        else:
            session_name = self._generate_session_name(tenant_id)
            webhook_url = self._build_webhook_url(session_name)
            config = WhatsAppConfig(
                tenant_id=tenant_id,
                session_name=session_name,
                waha_base_url=waha_base_url,
                waha_api_key=waha_api_key,
                auto_reply=auto_reply,
                is_enabled=True,
                status=WASessionStatus.DISCONNECTED,
                webhook_url=webhook_url,
            )
            self.session.add(config)

        await self.session.flush()

        # Start or inspect WAHA session
        client = self._get_tenant_client(config)
        client = await self._maybe_adopt_core_default_session(config, client)
        status_result = await client.get_session_status()
        status_data = status_result.get("data", {})
        waha_status = status_data.get("status", "UNKNOWN")

        if waha_status in ("CONNECTED", "WORKING"):
            config.status = WASessionStatus.CONNECTED
            me = status_data.get("me", {})
            config.phone_number = me.get("id", "").split("@")[0] if me else None
            config.connected_at = utc_now()
        elif waha_status in ("SCAN_QR_CODE", "STARTING", "SCAN_QR"):
            config.status = WASessionStatus.SCAN_QR
        else:
            result = await client.start_session(webhook_url=config.webhook_url)
            config.status = WASessionStatus.SCAN_QR
            logger.info(f"WAHA session started for tenant {tenant_id}: {client.session_name}")

        await self.session.commit()
        await self.session.refresh(config)
        return config

    # ── QR Code ───────────────────────────────────────────────────────

    async def get_qr_code(self, tenant_id: str) -> dict:
        """
        Retrieves the current QR code for the tenant's WAHA session.
        The frontend should display this so the user can scan with WhatsApp.
        """
        config = await self.get_config(tenant_id)
        if not config:
            config = await self.setup(tenant_id=tenant_id)

        client = self._get_tenant_client(config)
        client = await self._maybe_adopt_core_default_session(config, client)

        # First check session status
        status_result = await client.get_session_status()
        status_data = status_result.get("data", {})
        waha_status = status_data.get("status", "UNKNOWN")

        if waha_status in ("CONNECTED", "WORKING"):
            config.status = WASessionStatus.CONNECTED
            me = status_data.get("me", {})
            config.phone_number = me.get("id", "").split("@")[0] if me else None
            config.connected_at = config.connected_at or utc_now()
            await self.session.commit()
            return {
                "session_name": client.session_name,
                "status": WASessionStatus.CONNECTED,
                "qr_code": None,
                "qr_expires_at": None,
                "message": f"WhatsApp sudah terhubung dengan nomor {config.phone_number or 'unknown'}.",
            }

        # If session is stopped, failed, or missing in WAHA, restart it so QR can be generated
        if waha_status in ("FAILED", "STOPPED", "UNKNOWN") or status_result.get("status_code") in (404, 0):
            logger.info(f"WAHA session [{client.session_name}] status is {waha_status}, starting fresh session...")
            await client.stop_session()
            start_res = await client.start_session(webhook_url=config.webhook_url)
            if start_res.get("status_code") == 422 and await client.is_core_tier():
                return {
                    "session_name": client.session_name,
                    "status": WASessionStatus.FAILED,
                    "qr_code": None,
                    "qr_expires_at": None,
                    "message": "WAHA Core hanya mendukung 1 sesi ('default') yang sudah dipakai oleh toko lain di server ini.",
                }
            import asyncio
            await asyncio.sleep(1.0)

        # Try to get QR code
        qr_result = await client.get_qr_code()

        if qr_result["status_code"] == 200:
            qr_data = qr_result.get("data", {})
            qr_value = self._extract_qr_value(qr_data)
            config.qr_code = qr_value
            config.status = WASessionStatus.SCAN_QR
            await self.session.commit()
            return {
                "session_name": client.session_name,
                "status": WASessionStatus.SCAN_QR,
                "qr_code": qr_value,
                "qr_expires_at": config.qr_expires_at,
                "message": "Scan QR code ini menggunakan WhatsApp di HP Anda.",
            }

        # If QR is not ready yet because session is launching Chromium
        config.status = WASessionStatus.SCAN_QR
        await self.session.commit()
        return {
            "session_name": client.session_name,
            "status": WASessionStatus.SCAN_QR,
            "qr_code": None,
            "qr_expires_at": None,
            "message": "Menyiapkan QR code WhatsApp... Mohon tunggu sebentar.",
        }

    # ── Status Check ──────────────────────────────────────────────────

    async def check_status(self, tenant_id: str) -> dict:
        """Checks the live connection status of the tenant's WAHA session."""
        config = await self.get_config(tenant_id)
        if not config:
            return {
                "session_name": None,
                "status": "NOT_CONFIGURED",
                "phone_number": None,
                "is_enabled": False,
                "auto_reply": False,
                "connected_at": None,
                "last_message_at": None,
                "message": "WhatsApp belum di-setup. Gunakan endpoint setup terlebih dahulu.",
            }

        client = self._get_tenant_client(config)
        client = await self._maybe_adopt_core_default_session(config, client)
        status_result = await client.get_session_status()
        status_data = status_result.get("data", {})
        waha_status = status_data.get("status", "UNKNOWN")

        # Sync DB status with live WAHA status
        if waha_status in ("CONNECTED", "WORKING"):
            config.status = WASessionStatus.CONNECTED
            me = status_data.get("me", {})
            if me:
                config.phone_number = me.get("id", "").split("@")[0]
            if not config.connected_at:
                config.connected_at = utc_now()
            # Ensure live WAHA session carries current webhook URL & X-Webhook-Secret header
            expected_url = config.webhook_url or self._build_webhook_url(client.session_name)
            expected_secret = client.expected_webhook_secret()
            live_webhooks = (status_data.get("config") or {}).get("webhooks") or []
            webhook_synced = False
            for wh in live_webhooks:
                if not isinstance(wh, dict) or wh.get("url") != expected_url:
                    continue
                if not expected_secret:
                    webhook_synced = True
                    break
                custom_headers = wh.get("customHeaders") or []
                if any(
                    isinstance(h, dict)
                    and str(h.get("name", "")).lower() == "x-webhook-secret"
                    and h.get("value") == expected_secret
                    for h in custom_headers
                ):
                    webhook_synced = True
                    break
            if not webhook_synced:
                await client.update_session_webhook(expected_url)
            msg = f"WhatsApp terhubung dengan nomor {config.phone_number or 'unknown'}."
        elif waha_status in ("SCAN_QR_CODE", "STARTING", "SCAN_QR"):
            config.status = WASessionStatus.SCAN_QR
            msg = "Menunggu scan QR code."
        elif status_result.get("error"):
            # If temporary network issue, maintain current status if already scanning
            if config.status == WASessionStatus.SCAN_QR:
                msg = "Menunggu scan QR code."
            else:
                msg = f"Tidak dapat terhubung ke WAHA server ({config.waha_base_url})."
        else:
            if config.status == WASessionStatus.SCAN_QR:
                msg = "Menunggu scan QR code."
            else:
                config.status = WASessionStatus.DISCONNECTED
                msg = "WhatsApp tidak terhubung."

        await self.session.commit()

        return {
            "session_name": config.session_name,
            "status": config.status,
            "phone_number": config.phone_number,
            "is_enabled": config.is_enabled,
            "auto_reply": config.auto_reply,
            "connected_at": config.connected_at,
            "last_message_at": config.last_message_at,
            "message": msg,
        }

    # ── Disconnect ────────────────────────────────────────────────────

    async def disconnect(self, tenant_id: str) -> dict:
        """Disconnects (logs out) the tenant's WhatsApp session."""
        config = await self.get_config(tenant_id)
        if not config:
            raise NotFoundException("WhatsApp belum di-setup untuk bisnis ini.")

        client = self._get_tenant_client(config)

        # Logout first (unpair), then stop
        await client.logout_session()
        await client.stop_session()

        config.status = WASessionStatus.DISCONNECTED
        config.phone_number = None
        config.qr_code = None
        config.disconnected_at = utc_now()
        await self.session.commit()

        return {
            "session_name": config.session_name,
            "status": WASessionStatus.DISCONNECTED,
            "message": "WhatsApp berhasil diputuskan. Anda bisa setup ulang kapan saja.",
        }

    # ── Reconnect ─────────────────────────────────────────────────────

    async def reconnect(self, tenant_id: str) -> dict:
        """Restarts the WAHA session (useful after WAHA server restart)."""
        config = await self.get_config(tenant_id)
        if not config:
            logger.info(f"Auto-setting up WhatsApp config for tenant {tenant_id} on reconnect")
            config = await self.setup(tenant_id=tenant_id)
            return {
                "session_name": config.session_name,
                "status": config.status,
                "message": "WhatsApp berhasil disiapkan. Silakan scan QR code.",
            }

        config.webhook_url = self._build_webhook_url(config.session_name)
        client = self._get_tenant_client(config)
        client = await self._maybe_adopt_core_default_session(config, client)

        # Stop existing session if any, then restart
        await client.stop_session()
        result = await client.start_session(webhook_url=config.webhook_url)

        # Check actual live status from WAHA
        status_res = await client.get_session_status()
        status_data = status_res.get("data", {})
        waha_status = status_data.get("status", "UNKNOWN")

        if waha_status in ("CONNECTED", "WORKING"):
            config.status = WASessionStatus.CONNECTED
            me = status_data.get("me", {})
            if me:
                config.phone_number = me.get("id", "").split("@")[0]
            config.connected_at = config.connected_at or utc_now()
            msg = f"WhatsApp terhubung dengan nomor {config.phone_number or 'unknown'}."
        elif result["status_code"] in (200, 201) or waha_status in ("SCAN_QR_CODE", "STARTING", "SCAN_QR"):
            config.status = WASessionStatus.SCAN_QR
            msg = "Session dimulai ulang. Scan QR code untuk menautkan perangkat WhatsApp."
        else:
            config.status = WASessionStatus.FAILED
            err = result.get("error") or status_res.get("error") or f"HTTP {result['status_code']}"
            msg = f"Gagal memulai ulang session WAHA: {err}. Pastikan server WAHA berjalan."

        await self.session.commit()
        return {
            "session_name": config.session_name,
            "status": config.status,
            "message": msg,
        }

    # ── Update Config ─────────────────────────────────────────────────

    async def update_config(
        self,
        tenant_id: str,
        waha_base_url: Optional[str] = None,
        waha_api_key: Optional[str] = None,
        auto_reply: Optional[bool] = None,
        is_enabled: Optional[bool] = None,
    ) -> WhatsAppConfig:
        """Updates WhatsApp configuration for a tenant."""
        config = await self.get_config(tenant_id)
        if not config:
            raise NotFoundException("WhatsApp belum di-setup untuk bisnis ini.")

        if waha_base_url is not None:
            config.waha_base_url = self.validate_waha_base_url(waha_base_url)
        if waha_api_key is not None:
            config.waha_api_key = waha_api_key
        if auto_reply is not None:
            config.auto_reply = auto_reply
        if is_enabled is not None:
            config.is_enabled = is_enabled
        config.updated_at = utc_now()

        await self.session.commit()
        await self.session.refresh(config)
        return config

    # ── Webhook Event Handling ────────────────────────────────────────

    async def handle_session_status_event(self, session_name: str, status: str) -> None:
        """
        Called by webhook when WAHA fires a session.status event.
        Syncs the connection status to the DB.
        """
        config = await self.get_config_by_session(session_name)
        if not config:
            logger.warning(f"session.status event for unknown session: {session_name}")
            return

        if status in ("CONNECTED", "WORKING"):
            config.status = WASessionStatus.CONNECTED
            config.connected_at = utc_now()
        elif status == "SCAN_QR_CODE":
            config.status = WASessionStatus.SCAN_QR
        elif status == "FAILED":
            config.status = WASessionStatus.FAILED
        elif status in ("STOPPED", "DESTROYED"):
            config.status = WASessionStatus.DISCONNECTED
            config.disconnected_at = utc_now()

        await self.session.commit()
        logger.info(f"Session [{session_name}] status updated to {config.status}")

    async def mark_last_message(self, tenant_id: str) -> None:
        """Updates the last_message_at timestamp for a tenant's config."""
        config = await self.get_config(tenant_id)
        if config:
            config.last_message_at = utc_now()
            await self.session.commit()
