from dataclasses import dataclass
from typing import List, Optional
from fastapi import Depends, Header, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.exceptions import (
    AuthenticationException,
    AuthorizationException,
    TenantMismatchException,
    ValidationException,
)
from app.core.security import UserRole, decode_token, has_sufficient_role
from app.database.session import get_db
from app.models.branch import Branch
from app.models.tenant import Tenant, TenantMember
from app.models.user import User
from app.repositories.tenant_repo import TenantRepository
from app.repositories.user_repo import UserRepository

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/api/v1/auth/login",
    auto_error=False,
)


@dataclass
class TenantContext:
    """Encapsulates authenticated tenant boundary, acting user's role, and optional active branch."""
    tenant_id: str
    tenant: Tenant
    member: TenantMember
    role: str
    user: User
    branch_id: Optional[str] = None
    branch: Optional[Branch] = None


async def get_current_user(
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Authenticates the Bearer JWT token or HttpOnly session cookie and retrieves the active user."""
    effective_token = token or request.cookies.get("mitra_token")
    if not effective_token:
        raise AuthenticationException("Authentication required. Please provide a Bearer token.")

    payload = decode_token(effective_token)
    if payload.get("type") != "access":
        raise AuthenticationException("Invalid token type. Access token required.")

    user_id: Optional[str] = payload.get("sub")
    if not user_id:
        raise AuthenticationException("Invalid token claims.")

    user_repo = UserRepository(db)
    user = await user_repo.get_by_id(user_id)
    if not user:
        raise AuthenticationException("User associated with this token does not exist.")

    if not user.is_active:
        raise AuthenticationException("User account is inactive.")

    token_version = payload.get("tv")
    if token_version is None or int(token_version) != int(getattr(user, "token_version", 1)):
        raise AuthenticationException("Session has been invalidated. Please log in again.")

    return user


async def require_superadmin(
    current_user: User = Depends(get_current_user),
) -> User:
    """Allows Platform Owners (SUPER_ADMIN_EMAILS env) and DB-promoted Platform Admins."""
    settings = get_settings()
    is_owner = settings.is_superadmin_email(current_user.email)
    is_db_admin = bool(getattr(current_user, "is_superadmin", False))
    if not (is_owner or is_db_admin):
        raise AuthorizationException(
            "Akses ditolak. Halaman ini khusus untuk Pemilik Platform & Admin Platform MITRA."
        )
    return current_user


async def require_platform_owner(
    current_user: User = Depends(get_current_user),
) -> User:
    """Restricts root admin management strictly to Platform Owners in SUPER_ADMIN_EMAILS."""
    settings = get_settings()
    if not settings.is_superadmin_email(current_user.email):
        raise AuthorizationException(
            "Hanya Pemilik Platform (akun utama) yang dapat menambah atau mencabut hak Admin Platform."
        )
    return current_user


async def get_tenant_context(
    x_tenant_id: Optional[str] = Header(None, alias="X-Tenant-ID"),
    x_branch_id: Optional[str] = Header(None, alias="X-Branch-ID"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TenantContext:
    """
    Enforces strict multi-tenant isolation.
    Validates that the current user is an authorized member of the requested tenant.
    """
    tenant_repo = TenantRepository(db)

    # 1. Resolve target tenant_id
    target_tenant_id = x_tenant_id
    if not target_tenant_id:
        # Fall back to user's memberships if only one active tenant exists
        memberships = await tenant_repo.get_user_memberships(current_user.id)
        active_memberships = [m for m in memberships if m.tenant and m.tenant.is_active]

        if len(active_memberships) == 1:
            target_tenant_id = active_memberships[0].tenant_id
        elif len(active_memberships) == 0:
            raise ValidationException("User does not belong to any active business tenant.")
        else:
            raise ValidationException(
                "User belongs to multiple tenants. Please specify the 'X-Tenant-ID' header."
            )

    # 2. Verify membership and access
    member = await tenant_repo.get_member(target_tenant_id, current_user.id)
    if not member:
        raise TenantMismatchException(target_tenant_id)

    tenant = member.tenant
    if not tenant or not tenant.is_active:
        raise TenantMismatchException(target_tenant_id)

    # 3. Resolve active branch (MANDATORY lock for branch-assigned non-owner staff!)
    resolved_branch: Optional[Branch] = None
    member_branch_id = getattr(member, "branch_id", None)
    if member.role.upper() != UserRole.OWNER.value and member_branch_id:
        resolved_branch = await db.scalar(
            select(Branch).where(
                Branch.id == member_branch_id,
                Branch.tenant_id == tenant.id,
            )
        )
    else:
        cleaned_branch_id = (x_branch_id or "").strip()
        if cleaned_branch_id and cleaned_branch_id.lower() != "all":
            resolved_branch = await db.scalar(
                select(Branch).where(
                    Branch.id == cleaned_branch_id,
                    Branch.tenant_id == tenant.id,
                    Branch.is_active.is_(True),
                )
            )

    return TenantContext(
        tenant_id=tenant.id,
        tenant=tenant,
        member=member,
        role=member.role,
        user=current_user,
        branch_id=resolved_branch.id if resolved_branch else None,
        branch=resolved_branch,
    )


def require_role(minimum_role: UserRole):
    """Dependency factory that verifies user has at least the required role in the tenant."""
    async def role_checker(
        context: TenantContext = Depends(get_tenant_context),
    ) -> TenantContext:
        if not has_sufficient_role(context.role, minimum_role.value):
            raise AuthorizationException(
                f"Action requires at least '{minimum_role.value}' role. "
                f"Your role is '{context.role}'."
            )
        return context

    return role_checker


def require_paid_subscription(minimum_role: Optional[UserRole] = None):
    """
    Dependency factory that verifies:
    1. Tenant has an active paid subscription (starter, pro, growth, enterprise, standard).
       Free tier tenants are forbidden from POS operations.
    2. Optional minimum user role in the tenant (e.g. CASHIER).
    """
    async def subscription_checker(
        context: TenantContext = Depends(get_tenant_context),
    ) -> TenantContext:
        if minimum_role and not has_sufficient_role(context.role, minimum_role.value):
            raise AuthorizationException(
                f"Aksi ini membutuhkan minimal role '{minimum_role.value}'. "
                f"Role Anda saat ini adalah '{context.role}'."
            )

        plan = (context.tenant.subscription_plan or "free").lower().strip()
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        expires_at = context.tenant.subscription_expires_at

        is_paid = bool(
            plan in {"starter", "pro", "enterprise", "growth", "standard"}
            and expires_at is not None
            and expires_at > now
        )

        if plan == "free" or not is_paid:
            raise AuthorizationException(
                "Fitur POS Kasir memerlukan paket berlangganan berbayar aktif. Silakan upgrade paket bisnis Anda untuk mengakses fitur ini."
            )
        return context

    return subscription_checker


def require_plan_feature(
    feature_key: str,
    minimum_role: Optional[UserRole] = None,
):
    """
    Dependency factory that enforces:
    1. Optional minimum user role in the tenant.
    2. Active paid subscription.
    3. The requested feature toggle (`feature_key`) is enabled on the tenant's
       subscription plan in the live `subscription_plans` database catalog.
    """
    async def feature_checker(
        context: TenantContext = Depends(get_tenant_context),
        db: AsyncSession = Depends(get_db),
    ) -> TenantContext:
        if minimum_role and not has_sufficient_role(context.role, minimum_role.value):
            raise AuthorizationException(
                f"Aksi ini membutuhkan minimal role '{minimum_role.value}'. "
                f"Role Anda saat ini adalah '{context.role}'."
            )

        from app.services.subscription_service import (
            FEATURE_LABELS,
            get_tenant_entitlements,
        )

        info = await get_tenant_entitlements(db, context.tenant)
        feature_label = FEATURE_LABELS.get(feature_key, feature_key)
        if not info["has_active_subscription"]:
            raise AuthorizationException(
                f"Fitur '{feature_label}' memerlukan paket berlangganan aktif. Silakan aktifkan paket bisnis Anda."
            )

        if not info["entitlements"].get(feature_key, False):
            raise AuthorizationException(
                f"Fitur '{feature_label}' tidak termasuk dalam paket {info['plan_name']} Anda. "
                "Silakan upgrade paket bisnis Anda untuk membuka fitur ini."
            )
        return context

    return feature_checker
