from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.exceptions import ExternalServiceException, NotFoundException
from app.integrations.midtrans.client import MidtransCredentials
from app.models.payment_gateway import TenantPaymentGateway
from app.services.midtrans_security import decrypt_server_key


class MerchantResolver:
    """Resolves the credential owner from trusted backend payment context."""

    def __init__(self, session: AsyncSession):
        self.session = session

    async def resolve(self, payment_type: str, tenant_id: str) -> MidtransCredentials:
        kind = payment_type.upper()
        settings = get_settings()
        if kind == "SUBSCRIPTION":
            if not all((settings.MIDTRANS_PLATFORM_MERCHANT_ID, settings.MIDTRANS_PLATFORM_CLIENT_KEY, settings.MIDTRANS_PLATFORM_SERVER_KEY)):
                raise ExternalServiceException("Midtrans", "kredensial platform belum dikonfigurasi.")
            env = settings.MIDTRANS_PLATFORM_ENVIRONMENT.strip().upper()
            if env not in {"SANDBOX", "PRODUCTION"}:
                raise ExternalServiceException("Midtrans", "environment platform tidak valid.")
            return MidtransCredentials(
                merchant_id=settings.MIDTRANS_PLATFORM_MERCHANT_ID,
                client_key=settings.MIDTRANS_PLATFORM_CLIENT_KEY,
                server_key=settings.MIDTRANS_PLATFORM_SERVER_KEY,
                environment=env,
                gateway_id=None,
            )
        if kind not in {"CAFE_ORDER", "POS_ORDER", "SPLIT_SHARE"}:
            raise NotFoundException("Jenis pembayaran tidak dikenal.")

        gateway = await self.session.scalar(
            select(TenantPaymentGateway).where(
                TenantPaymentGateway.tenant_id == tenant_id,
                TenantPaymentGateway.provider == "midtrans",
                TenantPaymentGateway.is_active.is_(True),
                TenantPaymentGateway.connection_status == "CONNECTED",
            )
        )
        if not gateway:
            raise NotFoundException(
                "Akun Midtrans toko belum terhubung. Pemilik perlu menghubungkan akun Midtrans terlebih dahulu di menu Pembayaran, WA & Kurir."
            )
        return MidtransCredentials(
            merchant_id=gateway.merchant_id,
            client_key=gateway.client_key,
            server_key=decrypt_server_key(gateway.encrypted_server_key, gateway.tenant_id),
            environment=gateway.environment,
            gateway_id=gateway.id,
        )

    @staticmethod
    def resolve_existing_payment(payment) -> MidtransCredentials:
        """Use the encrypted credential snapshot chosen when this payment was created."""
        aad = "platform" if payment.gateway_id is None else payment.tenant_id
        return MidtransCredentials(
            merchant_id=payment.merchant_id_used,
            client_key=payment.client_key_used,
            server_key=decrypt_server_key(payment.encrypted_server_key_snapshot, aad),
            environment=payment.environment,
            gateway_id=payment.gateway_id,
        )
