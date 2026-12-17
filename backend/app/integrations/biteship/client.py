from typing import Any, Dict, List, Optional
import httpx

from app.config import get_settings
from app.core.exceptions import ExternalServiceException, ValidationException
from app.core.logging import logger


class BiteshipClient:
    """Async REST client for Biteship v1 Logistics & Instant Delivery API."""

    def __init__(self, api_key: str, base_url: Optional[str] = None) -> None:
        settings = get_settings()
        self.api_key = (api_key or "").strip()
        self.base_url = (base_url or settings.BITESHIP_BASE_URL or "https://api.biteship.com").rstrip("/")
        if not self.api_key:
            raise ValidationException("API Key Biteship belum dikonfigurasi.")

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": self.api_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        json_body: Optional[Dict[str, Any]] = None,
        timeout: float = 15.0,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}{path}"
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                res = await client.request(
                    method=method,
                    url=url,
                    params=params,
                    json=json_body,
                    headers=self._headers(),
                )
        except httpx.TimeoutException as exc:
            logger.warning(f"Biteship request timeout on {path}: {exc}")
            raise ExternalServiceException("Biteship", "Permintaan ke server Biteship melebihi batas waktu.") from exc
        except httpx.HTTPError as exc:
            logger.warning(f"Biteship network error on {path}: {exc}")
            raise ExternalServiceException("Biteship", "Gagal terhubung ke server Biteship.") from exc

        try:
            data = res.json()
        except Exception:
            data = {"raw": res.text}

        if res.status_code >= 400:
            err_msg = (
                data.get("error")
                or data.get("message")
                or f"Biteship mengembalikan status HTTP {res.status_code}."
            )
            if res.status_code in (401, 403):
                raise ValidationException(f"API Key Biteship tidak valid atau tidak memiliki izin: {err_msg}")
            raise ValidationException(f"Biteship: {err_msg}")

        return data

    async def list_couriers(self) -> List[Dict[str, Any]]:
        """Validates API key and returns active couriers on the Biteship account."""
        data = await self._request("GET", "/v1/couriers")
        return list(data.get("couriers") or [])

    async def search_areas(self, query: str, countries: str = "ID") -> List[Dict[str, Any]]:
        """Searches standardized Indonesian district/sub-district areas via Biteship Maps API."""
        clean_q = (query or "").strip()
        if len(clean_q) < 2:
            return []
        data = await self._request(
            "GET",
            "/v1/maps/areas",
            params={"countries": countries, "input": clean_q, "type": "single"},
        )
        return list(data.get("areas") or [])

    async def get_rates(
        self,
        *,
        origin_area_id: Optional[str] = None,
        destination_area_id: Optional[str] = None,
        origin_postal_code: Optional[int] = None,
        destination_postal_code: Optional[int] = None,
        origin_latitude: Optional[float] = None,
        origin_longitude: Optional[float] = None,
        destination_latitude: Optional[float] = None,
        destination_longitude: Optional[float] = None,
        couriers: str = "gojek,grab",
        items: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """Fetches real-time shipping/delivery courier rates from Biteship."""
        payload: Dict[str, Any] = {
            "couriers": couriers,
            "items": items,
        }
        if origin_area_id:
            payload["origin_area_id"] = origin_area_id
        elif origin_postal_code:
            payload["origin_postal_code"] = int(origin_postal_code)
        if origin_latitude is not None and origin_longitude is not None:
            payload["origin_latitude"] = float(origin_latitude)
            payload["origin_longitude"] = float(origin_longitude)

        if destination_area_id:
            payload["destination_area_id"] = destination_area_id
        elif destination_postal_code:
            payload["destination_postal_code"] = int(destination_postal_code)
        if destination_latitude is not None and destination_longitude is not None:
            payload["destination_latitude"] = float(destination_latitude)
            payload["destination_longitude"] = float(destination_longitude)

        data = await self._request("POST", "/v1/rates/couriers", json_body=payload)
        return list(data.get("pricing") or [])

    async def create_order(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Creates a Biteship shipment/instant-driver order and requests pickup."""
        return await self._request("POST", "/v1/orders", json_body=payload, timeout=20.0)

    async def get_order(self, biteship_order_id: str) -> Dict[str, Any]:
        """Retrieves live Biteship order details including driver assignment and status."""
        return await self._request("GET", f"/v1/orders/{biteship_order_id}")

    async def get_tracking(self, tracking_id: str) -> Dict[str, Any]:
        """Retrieves live Biteship tracking timeline and driver metadata."""
        return await self._request("GET", f"/v1/trackings/{tracking_id}")
