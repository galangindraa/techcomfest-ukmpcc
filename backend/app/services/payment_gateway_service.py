from datetime import datetime, timezone
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ValidationException
from app.integrations.midtrans.client import MidtransClient, MidtransCredentials
from app.models.payment_gateway import TenantPaymentGateway
from app.schemas.midtrans import MidtransCredentialsIn
from app.services.midtrans_security import decrypt_server_key, encrypt_server_key, new_credential_probe_id


class PaymentGatewayService:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def _existing(self, tenant_id: str) -> TenantPaymentGateway | None:
        return await self.session.scalar(
            select(TenantPaymentGateway).where(
                TenantPaymentGateway.tenant_id == tenant_id,
                TenantPaymentGateway.provider == "midtrans",
            )
        )

    async def _verify_credentials(self, merchant_id: str, client_key: str, server_key: str, environment: str) -> None:
        credentials = MidtransCredentials(merchant_id, client_key, server_key, environment)
        is_valid = await MidtransClient(credentials).verify_credentials(new_credential_probe_id())
        if not is_valid:
            raise ValidationException("Server Key Midtrans ditolak. Periksa Merchant ID, Server Key, dan environment.")

    async def connect(self, tenant_id: str, data: MidtransCredentialsIn) -> TenantPaymentGateway:
        server_key = data.server_key.get_secret_value()
        gateway = await self._existing(tenant_id)
        incoming_client_key = data.client_key.strip()
        is_masked_client_key = ("•" in incoming_client_key) or ("*" in incoming_client_key)
        if is_masked_client_key:
            if gateway and gateway.client_key:
                resolved_client_key = gateway.client_key
            else:
                raise ValidationException(
                    "Masukkan Client Key Midtrans asli Anda (bukan versi tersamarkan)."
                )
        else:
            resolved_client_key = incoming_client_key

        await self._verify_credentials(data.merchant_id, resolved_client_key, server_key, data.environment)
        if gateway is None:
            gateway = TenantPaymentGateway(tenant_id=tenant_id, provider="midtrans")
            self.session.add(gateway)
        gateway.merchant_id = data.merchant_id.strip()
        gateway.client_key = resolved_client_key
        gateway.encrypted_server_key = encrypt_server_key(server_key, tenant_id)
        gateway.environment = data.environment
        gateway.connection_status = "CONNECTED"
        gateway.is_active = True
        gateway.verified_at = datetime.now(timezone.utc).replace(tzinfo=None)
        await self.session.flush()
        return gateway

    async def verify(self, tenant_id: str) -> TenantPaymentGateway:
        gateway = await self._existing(tenant_id)
        if not gateway:
            raise ValidationException("Akun Midtrans belum terhubung.")
        server_key = decrypt_server_key(gateway.encrypted_server_key, tenant_id)
        valid = await MidtransClient(
            MidtransCredentials(gateway.merchant_id, gateway.client_key, server_key, gateway.environment, gateway.id)
        ).verify_credentials(new_credential_probe_id())
        if not valid:
            gateway.connection_status = "FAILED"
            gateway.is_active = False
            await self.session.flush()
            return gateway
        gateway.connection_status = "CONNECTED"
        gateway.is_active = True
        gateway.verified_at = datetime.now(timezone.utc).replace(tzinfo=None)
        await self.session.flush()
        return gateway

    async def disconnect(self, tenant_id: str) -> None:
        gateway = await self._existing(tenant_id)
        if gateway:
            gateway.connection_status = "DISCONNECTED"
            gateway.is_active = False
            await self.session.flush()

    async def status(self, tenant_id: str) -> TenantPaymentGateway | None:
        return await self._existing(tenant_id)
