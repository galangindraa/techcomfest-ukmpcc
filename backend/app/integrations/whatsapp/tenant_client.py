"""
Per-tenant WAHA client — sends requests to the correct WAHA instance
using the tenant's own session name, base URL, and API key.
"""

from typing import Any, Dict, Optional
import httpx
from app.core.logging import logger


class TenantWAHAClient:
    """
    WAHA HTTP client scoped to a specific tenant's configuration.

    Unlike the global WAHAClient (which reads from env vars), this client
    is instantiated with per-tenant WAHA settings stored in the database.
    """

    def __init__(
        self,
        base_url: str,
        session_name: str,
        api_key: Optional[str] = None,
    ) -> None:
        url = (base_url or "").strip().rstrip("/")
        if url and not url.startswith(("http://", "https://")):
            url = f"http://{url}"
        self.base_url = url
        self.session_name = session_name
        self.api_key = api_key

    def _headers(self) -> dict:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["X-Api-Key"] = self.api_key
        if "ngrok" in self.base_url.lower():
            headers["ngrok-skip-browser-warning"] = "1"
        return headers

    async def is_core_tier(self) -> bool:
        """Returns True if the target WAHA gateway reports tier=CORE (single 'default' session limit)."""
        endpoint = f"{self.base_url}/api/version"
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                res = await client.get(endpoint, headers=self._headers())
                if res.status_code == 200:
                    data = res.json()
                    return str(data.get("tier", "")).upper() == "CORE"
        except Exception:
            pass
        return False

    @staticmethod
    def _normalize_chat_id(phone_or_chat_id: str) -> str:
        """Preserves WAHA chat IDs and normalizes Indonesian local numbers (08.. -> 628..) to '@c.us'."""
        value = phone_or_chat_id.strip()
        if "@" in value:
            return value
        clean = "".join(filter(str.isdigit, value))
        if clean.startswith("0") and len(clean) >= 9:
            clean = "62" + clean[1:]
        elif clean.startswith("8") and 9 <= len(clean) <= 13:
            clean = "62" + clean
        return f"{clean}@c.us"

    # ── Session Management ────────────────────────────────────────────

    def expected_webhook_secret(self) -> Optional[str]:
        from app.config import get_settings

        settings = get_settings()
        wh_secret = settings.WHATSAPP_APP_SECRET or self.api_key or settings.WAHA_API_KEY
        if not wh_secret and not settings.is_production:
            wh_secret = settings.WHATSAPP_VERIFY_TOKEN
        return wh_secret or None

    def _build_webhook_entry(self, webhook_url: str) -> Dict[str, Any]:
        wh_entry: Dict[str, Any] = {
            "url": webhook_url,
            "events": ["message", "session.status"],
        }
        wh_secret = self.expected_webhook_secret()
        if wh_secret:
            wh_entry["customHeaders"] = [{"name": "X-Webhook-Secret", "value": wh_secret}]
        return wh_entry

    async def start_session(self, webhook_url: Optional[str] = None) -> Dict[str, Any]:
        """
        Creates and starts a WAHA session for this tenant.
        Returns session info dict or raises on failure.
        """
        endpoint = f"{self.base_url}/api/sessions/start"
        payload: Dict[str, Any] = {
            "name": self.session_name,
            "config": {
                "proxy": None,
                "webhooks": [],
            },
        }

        if webhook_url:
            payload["config"]["webhooks"] = [self._build_webhook_entry(webhook_url)]

        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                res = await client.post(endpoint, json=payload, headers=self._headers())
                data = res.json() if res.status_code in (200, 201) else {}
                logger.info(
                    f"WAHA session start [{self.session_name}] "
                    f"status={res.status_code}: {data}"
                )
                return {"status_code": res.status_code, "data": data}
        except Exception as exc:
            logger.error(f"Failed to start WAHA session [{self.session_name}]: {exc}")
            return {"status_code": 0, "data": {}, "error": str(exc)}

    async def update_session_webhook(self, webhook_url: str) -> Dict[str, Any]:
        """Updates an existing WAHA session's webhook URL and auth header without re-scanning QR."""
        endpoint = f"{self.base_url}/api/sessions/{self.session_name}"
        payload: Dict[str, Any] = {
            "config": {
                "proxy": None,
                "webhooks": [self._build_webhook_entry(webhook_url)],
            },
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.put(endpoint, json=payload, headers=self._headers())
                data = res.json() if res.status_code in (200, 201) else {}
                logger.info(
                    f"WAHA session webhook updated [{self.session_name}] status={res.status_code}"
                )
                return {"status_code": res.status_code, "data": data}
        except Exception as exc:
            logger.warning(f"Failed to update WAHA webhook [{self.session_name}]: {exc}")
            return {"status_code": 0, "data": {}, "error": str(exc)}

    async def stop_session(self) -> Dict[str, Any]:
        """Stops the WAHA session for this tenant."""
        endpoint = f"{self.base_url}/api/sessions/stop"
        payload = {"name": self.session_name}
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                res = await client.post(endpoint, json=payload, headers=self._headers())
                return {"status_code": res.status_code, "data": res.json() if res.status_code in (200, 201) else {}}
        except Exception as exc:
            logger.error(f"Failed to stop WAHA session [{self.session_name}]: {exc}")
            return {"status_code": 0, "data": {}, "error": str(exc)}

    async def logout_session(self) -> Dict[str, Any]:
        """Logs out (unpairs) the WhatsApp account from this session."""
        endpoint = f"{self.base_url}/api/sessions/logout"
        payload = {"name": self.session_name}
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                res = await client.post(endpoint, json=payload, headers=self._headers())
                return {"status_code": res.status_code, "data": res.json() if res.status_code in (200, 201) else {}}
        except Exception as exc:
            logger.error(f"Failed to logout WAHA session [{self.session_name}]: {exc}")
            return {"status_code": 0, "data": {}, "error": str(exc)}

    async def get_session_status(self) -> Dict[str, Any]:
        """Returns the current status of the WAHA session."""
        endpoint = f"{self.base_url}/api/sessions/{self.session_name}"
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                res = await client.get(endpoint, headers=self._headers())
                if res.status_code == 200:
                    return {"status_code": 200, "data": res.json()}
                return {"status_code": res.status_code, "data": {}}
        except Exception as exc:
            logger.warning(f"Cannot reach WAHA for session [{self.session_name}]: {exc}")
            return {"status_code": 0, "data": {}, "error": str(exc)}

    async def get_qr_code(self) -> Dict[str, Any]:
        """
        Retrieves the QR code for pairing.
        Handles both raw image/png response and JSON response.
        """
        import base64
        endpoint = f"{self.base_url}/api/{self.session_name}/auth/qr"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(endpoint, headers=self._headers())
                if res.status_code == 200:
                    content_type = res.headers.get("content-type", "")
                    if "image" in content_type or res.content.startswith(b"\x89PNG"):
                        b64 = base64.b64encode(res.content).decode("ascii")
                        data_uri = f"data:image/png;base64,{b64}"
                        return {"status_code": 200, "data": {"qr": data_uri, "qr_code": data_uri}}
                    try:
                        data = res.json()
                        return {"status_code": 200, "data": data}
                    except Exception:
                        return {"status_code": 502, "data": {}, "error": "Gateway WAHA mengembalikan respons non-gambar/non-JSON."}
                return {"status_code": res.status_code, "data": {}}
        except Exception as exc:
            logger.warning(f"Cannot get QR for session [{self.session_name}]: {exc}")
            return {"status_code": 0, "data": {}, "error": str(exc)}

    async def get_screenshot(self) -> Dict[str, Any]:
        """Gets a screenshot of the current WAHA session (useful for QR display)."""
        endpoint = f"{self.base_url}/api/screenshot"
        params = {"session": self.session_name}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(endpoint, params=params, headers=self._headers())
                if res.status_code == 200:
                    return {"status_code": 200, "data": res.json()}
                return {"status_code": res.status_code, "data": {}}
        except Exception as exc:
            logger.warning(f"Cannot get screenshot for session [{self.session_name}]: {exc}")
            return {"status_code": 0, "data": {}, "error": str(exc)}

    # ── Messaging ─────────────────────────────────────────────────────

    async def send_text(self, to: str, text: str) -> bool:
        """Sends a text message via this tenant's WAHA session."""
        chat_id = self._normalize_chat_id(to)
        endpoint = f"{self.base_url}/api/sendText"
        payload = {
            "session": self.session_name,
            "chatId": chat_id,
            "text": text,
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(endpoint, json=payload, headers=self._headers())
                if res.status_code in (200, 201):
                    logger.info(f"[{self.session_name}] Message sent to {chat_id}")
                    return True
                logger.warning(
                    f"[{self.session_name}] sendText returned {res.status_code}: {res.text}"
                )
                return False
        except Exception as exc:
            logger.warning(
                f"[{self.session_name}] Could not deliver message to {chat_id}: {exc}"
            )
            return False

    async def download_media(self, media_url: str, max_bytes: int = 5 * 1024 * 1024) -> Optional[bytes]:
        """Downloads media bytes from this tenant's own WAHA server (SSRF-safe)."""
        if not media_url:
            return None
        from urllib.parse import urlparse

        base_parsed = urlparse(self.base_url)
        raw_parsed = urlparse(media_url)
        if not raw_parsed.scheme:
            target_url = f"{self.base_url}/{media_url.lstrip('/')}"
        elif raw_parsed.hostname in ("localhost", "127.0.0.1", "0.0.0.0", "waha") or (
            raw_parsed.netloc == base_parsed.netloc
        ):
            path_q = raw_parsed.path + (f"?{raw_parsed.query}" if raw_parsed.query else "")
            target_url = f"{self.base_url}{path_q}"
        else:
            logger.warning(f"[{self.session_name}] Blocked media download from non-WAHA host: {raw_parsed.netloc}")
            return None

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.get(target_url, headers=self._headers())
                if res.status_code == 200 and res.content:
                    if len(res.content) > max_bytes:
                        logger.warning(f"[{self.session_name}] Media exceeds max_bytes ({len(res.content)})")
                        return None
                    return res.content
                logger.warning(f"[{self.session_name}] Media download returned {res.status_code}")
                return None
        except Exception as exc:
            logger.warning(f"[{self.session_name}] Failed to download media: {exc}")
            return None

    async def send_file(
        self,
        to: str,
        file_url: str,
        filename: str,
        caption: Optional[str] = None,
    ) -> bool:
        """Sends a document or media file via this tenant's WAHA session."""
        chat_id = self._normalize_chat_id(to)
        endpoint = f"{self.base_url}/api/sendFile"
        payload = {
            "session": self.session_name,
            "chatId": chat_id,
            "file": {"url": file_url, "filename": filename},
            "caption": caption or "",
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(endpoint, json=payload, headers=self._headers())
                return res.status_code in (200, 201)
        except Exception as exc:
            logger.warning(f"[{self.session_name}] Could not deliver file to {chat_id}: {exc}")
            return False
