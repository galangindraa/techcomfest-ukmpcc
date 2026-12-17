import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import asyncio
from app.database.connection import get_session_factory
from sqlalchemy import select
from app.models.tenant import Tenant

async def main():
    sf = get_session_factory()
    async with sf() as s:
        res = await s.scalars(select(Tenant))
        for t in res:
            if "kono" in t.business_name.lower():
                t.store_accent_color = "#dc2626"
                print(f"Set {t.business_name} ({t.id}) to #dc2626")
        await s.commit()

if __name__ == "__main__":
    asyncio.run(main())
