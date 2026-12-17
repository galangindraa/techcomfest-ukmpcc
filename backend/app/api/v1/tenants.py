from datetime import timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_current_user, get_db
from app.config import get_settings
from app.core.exceptions import AuthorizationException
from app.core.security import UserRole, create_access_token, has_sufficient_role
from app.models.user import User
from app.repositories.tenant_repo import TenantRepository
from app.schemas.auth import (
    AcceptInvitationRequest,
    AddTenantMemberRequest,
    CreateTenantInvitationRequest,
    CreateTenantRequest,
    PublicInvitationInfoResponse,
    TenantInvitationResponse,
    TenantMemberResponse,
    TenantResponse,
    TokenResponse,
    UpdateTenantMemberRequest,
    UpdateTenantRequest,
)
from app.services.tenant_service import TenantService

router = APIRouter(prefix="/tenants", tags=["Tenant Management"])


def _set_invite_auth_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key="mitra_token",
        value=token,
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )


@router.get(
    "/invitations/{token}",
    response_model=PublicInvitationInfoResponse,
    summary="Inspect a public staff invitation link",
)
async def get_public_invitation(
    token: str,
    db: AsyncSession = Depends(get_db),
):
    """Returns store, role, and target email details for a staff invitation link."""
    service = TenantService(db)
    return await service.get_public_invitation(token)


@router.post(
    "/invitations/{token}/accept",
    response_model=TokenResponse,
    summary="Accept a staff invitation and create or link account",
)
async def accept_public_invitation(
    token: str,
    data: AcceptInvitationRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Creates a new MITRA account (or verifies existing one), adds user to the tenant, and logs them in."""
    service = TenantService(db)
    result = await service.accept_invitation(token, data)
    _set_invite_auth_cookie(response, result.access_token)
    return result


@router.post(
    "",
    response_model=TenantResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new business tenant",
)
async def create_tenant(
    data: CreateTenantRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Creates a new business tenant and assigns current user as OWNER."""
    service = TenantService(db)
    return await service.create_tenant(current_user.id, data)


@router.get(
    "",
    response_model=List[TenantResponse],
    summary="List all accessible business tenants",
)
async def list_tenants(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lists all tenants the authenticated user belongs to."""
    service = TenantService(db)
    return await service.list_user_tenants(current_user.id)


@router.get(
    "/{tenant_id}",
    response_model=TenantResponse,
    summary="Get business tenant profile",
)
async def get_tenant_profile(
    tenant_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns business details including address and logo_url."""
    service = TenantService(db)
    return await service.get_tenant(tenant_id, current_user.id)


@router.patch(
    "/{tenant_id}",
    response_model=TenantResponse,
    summary="Update business tenant profile and logo",
)
async def update_tenant_profile(
    tenant_id: str,
    data: UpdateTenantRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Updates tenant profile, business name, address, or logo (requires OWNER or ADMIN)."""
    service = TenantService(db)
    return await service.update_tenant(tenant_id, current_user.id, data)


@router.get(
    "/{tenant_id}/kds-token",
    summary="Issue a scoped token for KDS kitchen display",
)
async def get_kds_token(
    tenant_id: str,
    branch_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Issues a short-lived tenant-scoped (and branch-scoped) KDS token for authenticated staff."""
    member = await TenantRepository(db).get_member(tenant_id, current_user.id)
    if not member or not has_sufficient_role(member.role, UserRole.STAFF.value):
        raise AuthorizationException("Anda tidak memiliki akses KDS untuk toko ini.")
    tenant = await TenantRepository(db).get_by_id(tenant_id)
    if tenant:
        from app.services.subscription_service import get_tenant_entitlements
        ent = await get_tenant_entitlements(db, tenant)
        if not ent["has_active_subscription"] or not ent["entitlements"].get("kds", False):
            raise AuthorizationException(
                f"Fitur Layar Dapur / Barista (KDS) tidak termasuk dalam paket {ent['plan_name']} Anda. Silakan upgrade paket bisnis Anda."
            )
    effective_branch_id = (
        getattr(member, "branch_id", None)
        if member.role.upper() != UserRole.OWNER.value and getattr(member, "branch_id", None)
        else (branch_id.strip() if branch_id and branch_id.strip().lower() != "all" else None)
    )
    payload = {"sub": current_user.id, "tenant_id": tenant_id, "scope": "kds"}
    if effective_branch_id:
        payload["branch_id"] = effective_branch_id
    kds_token = create_access_token(
        payload,
        expires_delta=timedelta(hours=12),
    )
    return {"kds_token": kds_token, "tenant_id": tenant_id, "branch_id": effective_branch_id}


@router.post(
    "/{tenant_id}/members",
    response_model=TenantMemberResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a team member to a business tenant",
)
async def add_tenant_member(
    tenant_id: str,
    data: AddTenantMemberRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Adds an existing user to the tenant with a specific role (requires OWNER or ADMIN)."""
    service = TenantService(db)
    return await service.add_member(tenant_id, current_user.id, data)


@router.get(
    "/{tenant_id}/members",
    response_model=List[TenantMemberResponse],
    summary="List all team members of a business tenant",
)
async def list_tenant_members(
    tenant_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lists all members belonging to the specified tenant."""
    service = TenantService(db)
    return await service.list_members(tenant_id, current_user.id)


@router.patch(
    "/{tenant_id}/members/{member_id}",
    response_model=TenantMemberResponse,
    summary="Update an employee/member role in the business",
)
async def update_tenant_member_role(
    tenant_id: str,
    member_id: str,
    data: UpdateTenantMemberRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Updates the role and/or branch placement of a team member (requires OWNER or ADMIN)."""
    service = TenantService(db)
    fields_set = data.model_fields_set
    return await service.update_member_role(
        tenant_id=tenant_id,
        member_id=member_id,
        current_user_id=current_user.id,
        new_role=data.role.value if data.role is not None else None,
        branch_id=data.branch_id,
        update_branch="branch_id" in fields_set,
    )


@router.delete(
    "/{tenant_id}/members/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an employee/member from the business",
)
async def remove_tenant_member(
    tenant_id: str,
    member_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Removes a team member from the tenant (requires OWNER or ADMIN)."""
    service = TenantService(db)
    await service.remove_member(
        tenant_id=tenant_id,
        member_id=member_id,
        current_user_id=current_user.id,
    )


@router.post(
    "/{tenant_id}/invitations",
    response_model=TenantInvitationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Invite a new staff member via email link",
)
async def create_tenant_invitation(
    tenant_id: str,
    data: CreateTenantInvitationRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Creates an email invitation link so the target user can create an account and automatically join the store."""
    service = TenantService(db)
    return await service.create_invitation(
        tenant_id=tenant_id,
        current_user_id=current_user.id,
        data=data,
        request_origin=request.headers.get("origin"),
    )


@router.get(
    "/{tenant_id}/invitations",
    response_model=List[TenantInvitationResponse],
    summary="List pending staff invitations for a tenant",
)
async def list_tenant_invitations(
    tenant_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lists all pending staff invitations for the specified business tenant."""
    service = TenantService(db)
    return await service.list_invitations(tenant_id, current_user.id)


@router.post(
    "/{tenant_id}/invitations/{invitation_id}/resend",
    response_model=TenantInvitationResponse,
    summary="Resend a pending staff invitation email",
)
async def resend_tenant_invitation(
    tenant_id: str,
    invitation_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generates a fresh link and resends the invitation email to the target address."""
    service = TenantService(db)
    return await service.resend_invitation(
        tenant_id=tenant_id,
        invitation_id=invitation_id,
        current_user_id=current_user.id,
        request_origin=request.headers.get("origin"),
    )


@router.delete(
    "/{tenant_id}/invitations/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke a pending staff invitation",
)
async def revoke_tenant_invitation(
    tenant_id: str,
    invitation_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Cancels a pending staff invitation so its link can no longer be used."""
    service = TenantService(db)
    await service.revoke_invitation(
        tenant_id=tenant_id,
        invitation_id=invitation_id,
        current_user_id=current_user.id,
    )
