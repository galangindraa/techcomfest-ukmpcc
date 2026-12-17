from typing import Optional
import httpx
from app.config import get_settings
from app.core.logging import logger


class WAHAClient:
    """Client for the free, open-source WAHA (WhatsApp HTTP API)."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.base_url = self.settings.WAHA_BASE_URL.rstrip("/")
        self.session = self.settings.WAHA_SESSION
        self.api_key = self.settings.WAHA_API_KEY

    def _headers(self) -> dict:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["X-Api-Key"] = self.api_key
        if "ngrok" in self.base_url.lower():
            headers["ngrok-skip-browser-warning"] = "1"
        return headers

    def _normalize_chat_id(self, phone_or_chat_id: str) -> str:
        """Ensures phone number has '@c.us' suffix required by WAHA."""
        if "@c.us" in phone_or_chat_id:
            return phone_or_chat_id
        # Remove any non-digit chars
        clean = "".join(filter(str.isdigit, phone_or_chat_id))
        return f"{clean}@c.us"

    async def send_text(self, to: str, text: str) -> bool:
        """Sends a text message via WAHA."""
        chat_id = self._normalize_chat_id(to)
        endpoint = f"{self.base_url}/api/sendText"
        payload = {
            "session": self.session,
            "chatId": chat_id,
            "text": text,
        }

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(endpoint, json=payload, headers=self._headers())
                if res.status_code in (200, 201):
                    logger.info(f"WAHA message sent to {chat_id}")
                    return True
                logger.warning(f"WAHA sendText returned status {res.status_code}: {res.text}")
                return False
        except Exception as exc:
            logger.warning(f"Could not deliver WAHA message to {chat_id} (WAHA might be offline): {exc}")
            return False

    async def send_file(self, to: str, file_url: str, filename: str, caption: Optional[str] = None) -> bool:
        """Sends a document or media file via WAHA."""
        chat_id = self._normalize_chat_id(to)
        endpoint = f"{self.base_url}/api/sendFile"
        payload = {
            "session": self.session,
            "chatId": chat_id,
            "file": {
                "url": file_url,
                "filename": filename,
            },
            "caption": caption or "",
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(endpoint, json=payload, headers=self._headers())
                return res.status_code in (200, 201)
        except Exception as exc:
            logger.warning(f"Could not deliver WAHA file to {chat_id}: {exc}")
            return False
