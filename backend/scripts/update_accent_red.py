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
        count = 0
        for t in res:
            if not t.store_accent_color or t.store_accent_color in ["#a8431c", "#d97706"]:
                t.store_accent_color = "#dc2626"
                count += 1
                print(f"Updated {t.business_name} ({t.id}) to #dc2626")
        await s.commit()
        print(f"Total updated: {count}")

if __name__ == "__main__":
    asyncio.run(main())
