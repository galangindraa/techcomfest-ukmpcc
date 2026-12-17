import sys
sys.path.insert(0, "backend")
import asyncio
from app.database.connection import get_engine
from app.services.midtrans_security import encrypt_server_key
from app.config import get_settings
from sqlalchemy import text

async def sync():
    settings = get_settings()
    server_key = settings.MIDTRANS_PLATFORM_SERVER_KEY
    client_key = settings.MIDTRANS_PLATFORM_CLIENT_KEY
    merchant_id = settings.MIDTRANS_PLATFORM_MERCHANT_ID
    env = settings.MIDTRANS_PLATFORM_ENVIRONMENT

    print("Platform settings loaded:")
    print("Merchant ID:", merchant_id)
    print("Environment:", env)

    resto_tenant_id = "ea3deab9-0c31-4bee-82ee-6f85de7f70fd"
    encrypted_key = encrypt_server_key(server_key, resto_tenant_id)

    engine = get_engine()
    async with engine.begin() as conn:
        await conn.execute(
            text("""
                UPDATE tenant_payment_gateways
                SET merchant_id = :merchant_id,
                    client_key = :client_key,
                    encrypted_server_key = :encrypted_key,
                    environment = :environment,
                    connection_status = 'CONNECTED',
                    is_active = 1,
                    updated_at = NOW()
                WHERE tenant_id = :tenant_id
            """),
            {
                "tenant_id": resto_tenant_id,
                "merchant_id": merchant_id,
                "client_key": client_key,
                "encrypted_key": encrypted_key,
                "environment": env,
            }
        )
        print("Updated MITRA Resto gateway encrypted key successfully!")

asyncio.run(sync())
