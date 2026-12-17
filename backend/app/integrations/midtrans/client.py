from dataclasses import dataclass
from typing import Any, Optional
import ssl

import httpx

# Use system CA certificates to handle corporate proxies / SSL inspection
try:
    import truststore
    _ssl_context = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
except Exception:
    _ssl_context = True  # fallback: default httpx SSL

from app.core.exceptions import ExternalServiceException, ValidationException


@dataclass(frozen=True)
class MidtransCredentials:
    merchant_id: str
    client_key: str
    server_key: str
    environment: str
    gateway_id: Optional[str] = None


class MidtransClient:
    """Async Snap/Core API client using a single resolved merchant credential set."""

    def __init__(self, credentials: MidtransCredentials, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.credentials = credentials
        if credentials.environment not in {"SANDBOX", "PRODUCTION"}:
            raise ValidationException("Environment Midtrans tidak valid.")
        if credentials.environment == "SANDBOX":
            self.snap_base = "https://app.sandbox.midtrans.com"
            self.api_base = "https://api.sandbox.midtrans.com"
        else:
            self.snap_base = "https://app.midtrans.com"
            self.api_base = "https://api.midtrans.com"
        self.transport = transport

    async def _request(self, method: str, url: str, *, json: Optional[dict] = None) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=20.0, transport=self.transport, verify=_ssl_context) as client:
                response = await client.request(
                    method,
                    url,
                    json=json,
                    auth=httpx.BasicAuth(self.credentials.server_key, ""),
                    headers={"Accept": "application/json", "Content-Type": "application/json"},
                )
        except httpx.HTTPError as exc:
            raise ExternalServiceException("Midtrans", "request gagal; periksa koneksi ke Midtrans.") from exc
        try:
            body = response.json()
        except ValueError:
            body = {}
        if response.is_error:
            # Do not echo provider payloads because they can contain account details.
            detail = "kredensial ditolak" if response.status_code == 401 else f"provider mengembalikan HTTP {response.status_code}"
            raise ExternalServiceException("Midtrans", detail)
        if not isinstance(body, dict):
            raise ExternalServiceException("Midtrans", "respons provider tidak valid.")
        return body

    async def create_snap_transaction(self, payload: dict) -> dict[str, Any]:
        return await self._request("POST", f"{self.snap_base}/snap/v1/transactions", json=payload)

    async def charge_transaction(self, payload: dict) -> dict[str, Any]:
        return await self._request("POST", f"{self.api_base}/v2/charge", json=payload)

    async def get_transaction_status(self, order_id: str) -> dict[str, Any]:
        return await self._request("GET", f"{self.api_base}/v2/{order_id}/status")

    async def verify_credentials(self, probe_order_id: str) -> bool:
        try:
            await self.get_transaction_status(probe_order_id)
            return True
        except ExternalServiceException as exc:
            if "HTTP 404" in exc.message:
                # A missing random order proves the API authenticated but has no transaction.
                return True
            if "kredensial ditolak" in exc.message:
                return False
            raise

    async def cancel_transaction(self, order_id: str) -> dict[str, Any]:
        return await self._request("POST", f"{self.api_base}/v2/{order_id}/cancel")

    async def refund_transaction(
        self,
        order_id: str,
        refund_id: str,
        amount: Optional[int] = None,
        reason: Optional[str] = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"refund_key": refund_id}
        if amount is not None:
            body["amount"] = amount
        if reason:
            body["reason"] = reason[:255]
        return await self._request("POST", f"{self.api_base}/v2/{order_id}/refund", json=body)
