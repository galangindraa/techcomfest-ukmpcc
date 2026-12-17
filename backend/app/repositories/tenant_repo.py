from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.tenant import Tenant, TenantMember
from app.repositories.base import BaseRepository


class TenantRepository(BaseRepository[Tenant]):
    """Data access repository for tenants and memberships."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(Tenant, session)

    async def add_member(self, member: TenantMember) -> TenantMember:
        self.session.add(member)
        await self.session.flush()
        return member

    async def get_member(self, tenant_id: str, user_id: str) -> Optional[TenantMember]:
        stmt = select(TenantMember).where(
            TenantMember.tenant_id == tenant_id,
            TenantMember.user_id == user_id,
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_tenant_members(self, tenant_id: str) -> List[TenantMember]:
        stmt = select(TenantMember).where(TenantMember.tenant_id == tenant_id)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_member_by_id(self, member_id: str) -> Optional[TenantMember]:
        stmt = select(TenantMember).where(TenantMember.id == member_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def delete_member(self, member: TenantMember) -> None:
        await self.session.delete(member)
        await self.session.flush()

    async def get_user_memberships(self, user_id: str) -> List[TenantMember]:
        stmt = select(TenantMember).where(TenantMember.user_id == user_id)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
