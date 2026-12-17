import sys
sys.path.insert(0, "backend")
import asyncio
from app.database.connection import get_engine
from app.core.security import create_access_token
from httpx import AsyncClient
from sqlalchemy import text

async def test_auth():
    engine = get_engine()
    async with engine.connect() as conn:
        user = (await conn.execute(text("SELECT u.id, u.email, tm.tenant_id, t.subscription_plan FROM users u JOIN tenant_members tm ON u.id = tm.user_id JOIN tenants t ON tm.tenant_id = t.id WHERE t.business_name = 'MITRA Resto' LIMIT 1"))).fetchone()
        print("User:", user)
        token = create_access_token({"sub": user[0], "email": user[1], "tenant_id": user[2], "type": "access"})
        async with AsyncClient(base_url="http://localhost:8000/api/v1") as client:
            res = await client.get("/pos/products", headers={"Authorization": f"Bearer {token}", "X-Tenant-ID": user[2]})
            print("GET /pos/products status:", res.status_code)
            print("Response:", res.json())

            status_res = await client.get("/subscriptions/status", headers={"Authorization": f"Bearer {token}", "X-Tenant-ID": user[2]})
            print("GET /subscriptions/status:", status_res.json())

asyncio.run(test_auth())
