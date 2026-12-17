import hashlib
import os
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.exceptions import (
    AuthenticationException,
    AuthorizationException,
    EntityNotFoundException,
    ValidationException,
)
from app.core.security import UserRole, hash_password, has_sufficient_role, verify_password
from app.models.tenant import Tenant, TenantInvitation, TenantMember
from app.models.user import User
from app.repositories.tenant_repo import TenantRepository
from app.repositories.user_repo import UserRepository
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
    UpdateTenantRequest,
)
from app.services.email_service import EmailService

ROLE_LABELS: Dict[str, str] = {
    "OWNER": "Pemilik Toko",
    "ADMIN": "Admin / Manajer",
    "CASHIER": "Kasir",
    "STAFF": "Staf / Dapur / Barista",
}

INVITATION_TTL_DAYS = 7


class TenantService:
    """Manages tenant creation, membership assignments, and permissions."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.tenant_repo = TenantRepository(session)
        self.user_repo = UserRepository(session)
        self.settings = get_settings()
        self.email_service = EmailService()

    @staticmethod
    def _now_utc_naive() -> datetime:
        return datetime.now(timezone.utc).replace(tzinfo=None)

    @staticmethod
    def _hash_token(raw_token: str) -> str:
        return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()

    def _resolve_frontend_base_url(self, request_origin: Optional[str] = None) -> str:
        """Resolves the public frontend base URL for invitation links."""
        configured = (self.settings.FRONTEND_URL or "").strip().rstrip("/")
        is_configured_local = (
            not configured
            or configured.startswith("http://localhost")
            or configured.startswith("http://127.0.0.1")
        )
        if configured and not is_configured_local:
            return configured

        vercel_host = (
            os.environ.get("VERCEL_PROJECT_PRODUCTION_URL")
            or os.environ.get("VERCEL_URL")
            or ""
        ).strip().rstrip("/")
        if vercel_host:
            if vercel_host.startswith(("http://", "https://")):
                return vercel_host
            return f"https://{vercel_host}"

        if request_origin:
            cleaned_origin = request_origin.strip().rstrip("/")
            if cleaned_origin.startswith(("https://", "http://localhost:", "http://127.0.0.1:")):
                return cleaned_origin

        return configured or "http://localhost:3001"

    async def create_tenant(self, owner_id: str, data: CreateTenantRequest) -> TenantResponse:
        """Creates a new tenant and sets the creating user as OWNER."""
        owner = await self.user_repo.get_by_id(owner_id)
        if not owner:
            raise EntityNotFoundException("User", owner_id)

        tenant = Tenant(
            id=str(uuid.uuid4()),
            business_name=data.business_name.strip(),
            business_type=data.business_type,
            owner_id=owner.id,
            business_address=data.business_address,
            timezone=data.timezone,
            currency=data.currency,
            subscription_plan="standard",
            is_active=True,
        )
        tenant = await self.tenant_repo.create(tenant)

        member = TenantMember(
            id=str(uuid.uuid4()),
            tenant_id=tenant.id,
            user_id=owner.id,
            role=UserRole.OWNER.value,
        )
        await self.tenant_repo.add_member(member)

        return TenantResponse(
            id=tenant.id,
            business_name=tenant.business_name,
            business_type=tenant.business_type,
            owner_id=tenant.owner_id,
            business_address=tenant.business_address,
            logo_url=tenant.logo_url,
            promo_banner_url=tenant.promo_banner_url,
            store_description=tenant.store_description,
            store_hours=tenant.store_hours,
            store_accent_color=tenant.store_accent_color,
            store_text_color=tenant.store_text_color,
            store_header_bg=tenant.store_header_bg,
            store_page_bg=tenant.store_page_bg,
            store_layout=tenant.store_layout,
            store_fulfillment_method=tenant.store_fulfillment_method,
            store_whatsapp=tenant.store_whatsapp,
            store_tables=tenant.store_tables,
            og_title=tenant.og_title,
            og_description=tenant.og_description,
            og_image_url=tenant.og_image_url,
            timezone=tenant.timezone,
            currency=tenant.currency,
            subscription_plan=tenant.subscription_plan,
            is_active=tenant.is_active,
            role=UserRole.OWNER.value,
        )

    async def list_user_tenants(self, user_id: str) -> List[TenantResponse]:
        """Lists all active tenants the specified user has access to."""
        memberships = await self.tenant_repo.get_user_memberships(user_id)
        result: List[TenantResponse] = []
        for m in memberships:
            t = m.tenant
            if t and t.is_active:
                result.append(
                    TenantResponse(
                        id=t.id,
                        business_name=t.business_name,
                        business_type=t.business_type,
                        owner_id=t.owner_id,
                        business_address=t.business_address,
                        logo_url=t.logo_url,
                        promo_banner_url=t.promo_banner_url,
                        store_description=t.store_description,
                        store_hours=t.store_hours,
                        store_accent_color=t.store_accent_color,
                        store_text_color=t.store_text_color,
                        store_header_bg=t.store_header_bg,
                        store_page_bg=t.store_page_bg,
                        store_layout=t.store_layout,
                        store_fulfillment_method=t.store_fulfillment_method,
                        store_whatsapp=t.store_whatsapp,
                        store_tables=t.store_tables,
                        og_title=t.og_title,
                        og_description=t.og_description,
                        og_image_url=t.og_image_url,
                        timezone=t.timezone,
                        currency=t.currency,
                        subscription_plan=t.subscription_plan,
                        is_active=t.is_active,
                        role=m.role,
                    )
                )
        return result

    async def add_member(
        self,
        tenant_id: str,
        current_user_id: str,
        data: AddTenantMemberRequest,
    ) -> TenantMemberResponse:
        """Adds a new team member to the tenant (requires OWNER or ADMIN role).

        If the target email does not have a user account yet, creates one directly
        using the supplied full_name and initial password so owners can onboard
        staff in one step.
        """
        # 1. Verify current user's membership and permission
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member:
            raise AuthorizationException("Anda bukan anggota dari toko ini.")

        if not has_sufficient_role(current_member.role, UserRole.ADMIN.value):
            raise AuthorizationException("Hanya Pemilik atau Admin yang bisa menambahkan karyawan.")

        if data.role == UserRole.OWNER and current_member.role != UserRole.OWNER.value:
            raise AuthorizationException("Hanya Pemilik yang dapat menetapkan peran Pemilik.")

        # 2. Find existing user or create a new employee account directly
        normalized_email = data.email.lower().strip()
        target_user = await self.user_repo.get_by_email(normalized_email)
        if not target_user:
            if not data.full_name or len(data.full_name.strip()) < 2:
                raise ValidationException(
                    "Email belum terdaftar. Isi nama lengkap karyawan (min. 2 karakter) untuk membuat akun baru."
                )
            if not data.password or len(data.password) < 6:
                raise ValidationException(
                    "Email belum terdaftar. Isi kata sandi awal (min. 6 karakter) agar karyawan bisa langsung masuk."
                )
            now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
            target_user = User(
                id=str(uuid.uuid4()),
                name=data.full_name.strip(),
                email=normalized_email,
                password_hash=hash_password(data.password),
                is_active=True,
                is_email_verified=True,
                email_verified_at=now_utc,
            )
            target_user = await self.user_repo.create(target_user)

        # 3. Check if already a member
        existing_member = await self.tenant_repo.get_member(tenant_id, target_user.id)
        if existing_member:
            raise ValidationException(f"Akun dengan email '{normalized_email}' sudah terdaftar di toko ini.")

        # 4. Validate optional branch placement (non-owner staff can be scoped to a branch)
        assigned_branch_id: Optional[str] = None
        assigned_branch_name: Optional[str] = None
        if data.branch_id and data.role != UserRole.OWNER:
            from sqlalchemy import select
            from app.models.branch import Branch
            branch = await self.session.scalar(
                select(Branch).where(
                    Branch.id == data.branch_id.strip(),
                    Branch.tenant_id == tenant_id,
                )
            )
            if not branch:
                raise ValidationException("Cabang penempatan tidak ditemukan pada toko ini.")
            assigned_branch_id = branch.id
            assigned_branch_name = branch.name

        # 5. Create membership
        new_member = TenantMember(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            user_id=target_user.id,
            role=data.role.value,
            branch_id=assigned_branch_id,
        )
        new_member = await self.tenant_repo.add_member(new_member)

        return TenantMemberResponse(
            id=new_member.id,
            tenant_id=new_member.tenant_id,
            user_id=new_member.user_id,
            role=new_member.role,
            branch_id=new_member.branch_id,
            branch_name=assigned_branch_name,
            created_at=new_member.created_at,
            user_name=target_user.name,
            user_email=target_user.email,
        )

    async def list_members(self, tenant_id: str, current_user_id: str) -> List[TenantMemberResponse]:
        """Lists all members of the tenant."""
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member:
            raise AuthorizationException("You are not a member of this business tenant.")

        members = await self.tenant_repo.get_tenant_members(tenant_id)
        branch_ids = {m.branch_id for m in members if getattr(m, "branch_id", None)}
        branch_map: dict[str, str] = {}
        if branch_ids:
            from sqlalchemy import select
            from app.models.branch import Branch
            rows = (
                await self.session.execute(
                    select(Branch.id, Branch.name).where(
                        Branch.tenant_id == tenant_id,
                        Branch.id.in_(branch_ids),
                    )
                )
            ).all()
            branch_map = {r.id: r.name for r in rows}

        response: List[TenantMemberResponse] = []
        for m in members:
            bid = getattr(m, "branch_id", None)
            response.append(
                TenantMemberResponse(
                    id=m.id,
                    tenant_id=m.tenant_id,
                    user_id=m.user_id,
                    role=m.role,
                    branch_id=bid,
                    branch_name=branch_map.get(bid) if bid else None,
                    created_at=m.created_at,
                    user_name=m.user.name if m.user else None,
                    user_email=m.user.email if m.user else None,
                )
            )
        return response

    async def update_member_role(
        self,
        tenant_id: str,
        member_id: str,
        current_user_id: str,
        new_role: Optional[str] = None,
        branch_id: Optional[str] = None,
        update_branch: bool = False,
    ) -> TenantMemberResponse:
        """Updates role and/or branch placement of an employee/member in the business tenant (requires OWNER or ADMIN)."""
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member or not has_sufficient_role(current_member.role, UserRole.ADMIN.value):
            raise AuthorizationException("Hanya Pemilik atau Admin yang bisa mengubah data karyawan.")

        target_member = await self.tenant_repo.get_member_by_id(member_id)
        if not target_member or target_member.tenant_id != tenant_id:
            raise EntityNotFoundException("Anggota Toko", member_id)

        if target_member.role == UserRole.OWNER.value:
            raise AuthorizationException("Jabatan dan penempatan Pemilik toko tidak dapat diubah.")

        if new_role is not None:
            if new_role == UserRole.OWNER.value and current_member.role != UserRole.OWNER.value:
                raise AuthorizationException("Hanya Pemilik yang dapat menetapkan peran Pemilik.")
            target_member.role = new_role

        assigned_branch_name: Optional[str] = None
        if update_branch:
            cleaned_bid = (branch_id or "").strip()
            if not cleaned_bid or cleaned_bid.lower() == "all" or target_member.role == UserRole.OWNER.value:
                target_member.branch_id = None
            else:
                from sqlalchemy import select
                from app.models.branch import Branch
                branch = await self.session.scalar(
                    select(Branch).where(
                        Branch.id == cleaned_bid,
                        Branch.tenant_id == tenant_id,
                    )
                )
                if not branch:
                    raise ValidationException("Cabang penempatan tidak ditemukan pada toko ini.")
                target_member.branch_id = branch.id
                assigned_branch_name = branch.name
        elif getattr(target_member, "branch_id", None):
            from sqlalchemy import select
            from app.models.branch import Branch
            assigned_branch_name = await self.session.scalar(
                select(Branch.name).where(
                    Branch.id == target_member.branch_id,
                    Branch.tenant_id == tenant_id,
                )
            )

        await self.session.flush()

        user = await self.user_repo.get_by_id(target_member.user_id)
        return TenantMemberResponse(
            id=target_member.id,
            tenant_id=target_member.tenant_id,
            user_id=target_member.user_id,
            role=target_member.role,
            branch_id=getattr(target_member, "branch_id", None),
            branch_name=assigned_branch_name,
            created_at=target_member.created_at,
            user_name=user.name if user else None,
            user_email=user.email if user else None,
        )

    async def remove_member(
        self,
        tenant_id: str,
        member_id: str,
        current_user_id: str,
    ) -> None:
        """Removes an employee/member from the tenant (requires OWNER or ADMIN)."""
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member or not has_sufficient_role(current_member.role, UserRole.ADMIN.value):
            raise AuthorizationException("Hanya Pemilik atau Admin yang bisa menghapus karyawan.")

        target_member = await self.tenant_repo.get_member_by_id(member_id)
        if not target_member or target_member.tenant_id != tenant_id:
            raise EntityNotFoundException("Anggota Toko", member_id)

        if target_member.role == UserRole.OWNER.value:
            raise ValidationException("Akun Pemilik toko tidak dapat dihapus.")

        if target_member.user_id == current_user_id:
            raise ValidationException("Anda tidak dapat menghapus akun Anda sendiri.")

        await self.tenant_repo.delete_member(target_member)

    async def create_invitation(
        self,
        tenant_id: str,
        current_user_id: str,
        data: CreateTenantInvitationRequest,
        request_origin: Optional[str] = None,
    ) -> TenantInvitationResponse:
        """Creates a pending staff invitation and emails the signup/join link to the target email."""
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member or not has_sufficient_role(current_member.role, UserRole.ADMIN.value):
            raise AuthorizationException("Hanya Pemilik atau Admin yang bisa mengundang karyawan.")

        if data.role == UserRole.OWNER and current_member.role != UserRole.OWNER.value:
            raise AuthorizationException("Hanya Pemilik yang dapat menetapkan peran Pemilik.")

        tenant = await self.tenant_repo.get_by_id(tenant_id)
        if not tenant:
            raise EntityNotFoundException("Tenant", tenant_id)

        normalized_email = data.email.lower().strip()
        target_user = await self.user_repo.get_by_email(normalized_email)
        if target_user:
            existing_member = await self.tenant_repo.get_member(tenant_id, target_user.id)
            if existing_member:
                raise ValidationException(
                    f"Akun dengan email '{normalized_email}' sudah terdaftar sebagai karyawan di toko ini."
                )

        assigned_branch_id: Optional[str] = None
        assigned_branch_name: Optional[str] = None
        if data.branch_id and data.role != UserRole.OWNER:
            from app.models.branch import Branch

            branch = await self.session.scalar(
                select(Branch).where(
                    Branch.id == data.branch_id.strip(),
                    Branch.tenant_id == tenant_id,
                )
            )
            if not branch:
                raise ValidationException("Cabang penempatan tidak ditemukan pada toko ini.")
            assigned_branch_id = branch.id
            assigned_branch_name = branch.name

        now = self._now_utc_naive()
        # Revoke any previous pending invitation for the same email in this tenant
        await self.session.execute(
            update(TenantInvitation)
            .where(
                TenantInvitation.tenant_id == tenant_id,
                func.lower(TenantInvitation.email) == normalized_email,
                TenantInvitation.status == "PENDING",
            )
            .values(status="REVOKED")
        )

        raw_token = secrets.token_urlsafe(32)
        expires_at = now + timedelta(days=INVITATION_TTL_DAYS)
        invite = TenantInvitation(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            branch_id=assigned_branch_id,
            invited_by_user_id=current_user_id,
            email=normalized_email,
            full_name=data.full_name.strip() if data.full_name else None,
            role=data.role.value,
            token_hash=self._hash_token(raw_token),
            status="PENDING",
            expires_at=expires_at,
        )
        self.session.add(invite)
        await self.session.flush()

        inviter_row = (
            await self.session.execute(
                select(User.name, User.email).where(User.id == current_user_id)
            )
        ).first()
        inviter_name = (inviter_row.name or inviter_row.email) if inviter_row else "Pemilik Toko"

        base_url = self._resolve_frontend_base_url(request_origin=request_origin)
        invite_url = f"{base_url}/invite/{raw_token}"

        email_sent = await self.email_service.send_staff_invitation_email(
            to_email=normalized_email,
            invitee_name=invite.full_name or (target_user.name if target_user else ""),
            business_name=tenant.business_name,
            role_label=ROLE_LABELS.get(invite.role, invite.role),
            branch_label=assigned_branch_name or "Semua Cabang",
            inviter_name=inviter_name,
            invite_url=invite_url,
            has_existing_account=bool(target_user),
        )

        return TenantInvitationResponse(
            id=invite.id,
            tenant_id=invite.tenant_id,
            email=invite.email,
            full_name=invite.full_name,
            role=invite.role,
            branch_id=invite.branch_id,
            branch_name=assigned_branch_name,
            status=invite.status,
            invited_by_name=inviter_name,
            expires_at=invite.expires_at,
            created_at=invite.created_at or now,
            email_sent=email_sent,
            invite_url=invite_url,
        )

    async def list_invitations(
        self, tenant_id: str, current_user_id: str
    ) -> List[TenantInvitationResponse]:
        """Lists pending (and recently expired) staff invitations for the tenant."""
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member:
            raise AuthorizationException("Anda bukan anggota dari toko ini.")

        rows = (
            await self.session.execute(
                select(TenantInvitation)
                .where(
                    TenantInvitation.tenant_id == tenant_id,
                    TenantInvitation.status == "PENDING",
                )
                .order_by(TenantInvitation.created_at.desc())
            )
        ).scalars().all()

        if not rows:
            return []

        branch_ids = {r.branch_id for r in rows if r.branch_id}
        branch_map: Dict[str, str] = {}
        if branch_ids:
            from app.models.branch import Branch

            b_rows = (
                await self.session.execute(
                    select(Branch.id, Branch.name).where(
                        Branch.tenant_id == tenant_id,
                        Branch.id.in_(branch_ids),
                    )
                )
            ).all()
            branch_map = {b.id: b.name for b in b_rows}

        inviter_ids = {r.invited_by_user_id for r in rows if r.invited_by_user_id}
        inviter_map: Dict[str, str] = {}
        if inviter_ids:
            u_rows = (
                await self.session.execute(
                    select(User.id, User.name, User.email).where(User.id.in_(inviter_ids))
                )
            ).all()
            inviter_map = {u.id: (u.name or u.email) for u in u_rows}

        now = self._now_utc_naive()
        result: List[TenantInvitationResponse] = []
        for inv in rows:
            effective_status = "EXPIRED" if inv.expires_at <= now else inv.status
            result.append(
                TenantInvitationResponse(
                    id=inv.id,
                    tenant_id=inv.tenant_id,
                    email=inv.email,
                    full_name=inv.full_name,
                    role=inv.role,
                    branch_id=inv.branch_id,
                    branch_name=branch_map.get(inv.branch_id) if inv.branch_id else None,
                    status=effective_status,
                    invited_by_name=inviter_map.get(inv.invited_by_user_id)
                    if inv.invited_by_user_id
                    else None,
                    expires_at=inv.expires_at,
                    created_at=inv.created_at,
                    email_sent=False,
                    invite_url=None,
                )
            )
        return result

    async def resend_invitation(
        self,
        tenant_id: str,
        invitation_id: str,
        current_user_id: str,
        request_origin: Optional[str] = None,
    ) -> TenantInvitationResponse:
        """Rotates token, extends expiry, and resends the invitation email."""
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member or not has_sufficient_role(current_member.role, UserRole.ADMIN.value):
            raise AuthorizationException("Hanya Pemilik atau Admin yang bisa mengirim ulang undangan.")

        invite = await self.session.scalar(
            select(TenantInvitation).where(
                TenantInvitation.id == invitation_id,
                TenantInvitation.tenant_id == tenant_id,
            )
        )
        if not invite:
            raise EntityNotFoundException("Undangan Karyawan", invitation_id)
        if invite.status == "ACCEPTED":
            raise ValidationException("Undangan ini sudah diterima oleh karyawan.")
        if invite.status == "REVOKED":
            raise ValidationException("Undangan ini sudah dibatalkan.")

        tenant = await self.tenant_repo.get_by_id(tenant_id)
        if not tenant:
            raise EntityNotFoundException("Tenant", tenant_id)

        target_user = await self.user_repo.get_by_email(invite.email)
        if target_user:
            existing_member = await self.tenant_repo.get_member(tenant_id, target_user.id)
            if existing_member:
                invite.status = "ACCEPTED"
                invite.accepted_at = self._now_utc_naive()
                invite.accepted_user_id = target_user.id
                await self.session.flush()
                raise ValidationException("Email tersebut sudah bergabung sebagai karyawan toko ini.")

        now = self._now_utc_naive()
        raw_token = secrets.token_urlsafe(32)
        invite.token_hash = self._hash_token(raw_token)
        invite.expires_at = now + timedelta(days=INVITATION_TTL_DAYS)
        invite.status = "PENDING"
        invite.invited_by_user_id = current_user_id
        await self.session.flush()

        branch_name: Optional[str] = None
        if invite.branch_id:
            from app.models.branch import Branch

            branch_name = await self.session.scalar(
                select(Branch.name).where(
                    Branch.id == invite.branch_id,
                    Branch.tenant_id == tenant_id,
                )
            )

        inviter_row = (
            await self.session.execute(
                select(User.name, User.email).where(User.id == current_user_id)
            )
        ).first()
        inviter_name = (inviter_row.name or inviter_row.email) if inviter_row else "Pemilik Toko"

        base_url = self._resolve_frontend_base_url(request_origin=request_origin)
        invite_url = f"{base_url}/invite/{raw_token}"

        email_sent = await self.email_service.send_staff_invitation_email(
            to_email=invite.email,
            invitee_name=invite.full_name or (target_user.name if target_user else ""),
            business_name=tenant.business_name,
            role_label=ROLE_LABELS.get(invite.role, invite.role),
            branch_label=branch_name or "Semua Cabang",
            inviter_name=inviter_name,
            invite_url=invite_url,
            has_existing_account=bool(target_user),
        )

        return TenantInvitationResponse(
            id=invite.id,
            tenant_id=invite.tenant_id,
            email=invite.email,
            full_name=invite.full_name,
            role=invite.role,
            branch_id=invite.branch_id,
            branch_name=branch_name,
            status=invite.status,
            invited_by_name=inviter_name,
            expires_at=invite.expires_at,
            created_at=invite.created_at or now,
            email_sent=email_sent,
            invite_url=invite_url,
        )

    async def revoke_invitation(
        self, tenant_id: str, invitation_id: str, current_user_id: str
    ) -> None:
        """Cancels a pending staff invitation."""
        current_member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not current_member or not has_sufficient_role(current_member.role, UserRole.ADMIN.value):
            raise AuthorizationException("Hanya Pemilik atau Admin yang bisa membatalkan undangan.")

        invite = await self.session.scalar(
            select(TenantInvitation).where(
                TenantInvitation.id == invitation_id,
                TenantInvitation.tenant_id == tenant_id,
            )
        )
        if not invite:
            raise EntityNotFoundException("Undangan Karyawan", invitation_id)

        invite.status = "REVOKED"
        await self.session.flush()

    async def get_public_invitation(self, raw_token: str) -> PublicInvitationInfoResponse:
        """Resolves a public staff invitation token for the signup/accept page."""
        cleaned_token = (raw_token or "").strip()
        if not cleaned_token:
            raise EntityNotFoundException("Undangan", "invalid")

        invite = await self.session.scalar(
            select(TenantInvitation).where(
                TenantInvitation.token_hash == self._hash_token(cleaned_token)
            )
        )
        if not invite:
            raise EntityNotFoundException("Undangan", "not_found")

        tenant = await self.tenant_repo.get_by_id(invite.tenant_id)
        if not tenant:
            raise EntityNotFoundException("Tenant", invite.tenant_id)

        branch_name: Optional[str] = None
        if invite.branch_id:
            from app.models.branch import Branch

            branch_name = await self.session.scalar(
                select(Branch.name).where(Branch.id == invite.branch_id)
            )

        inviter_name: Optional[str] = None
        if invite.invited_by_user_id:
            inviter_row = (
                await self.session.execute(
                    select(User.name, User.email).where(User.id == invite.invited_by_user_id)
                )
            ).first()
            if inviter_row:
                inviter_name = inviter_row.name or inviter_row.email

        now = self._now_utc_naive()
        effective_status = invite.status
        if effective_status == "PENDING" and invite.expires_at <= now:
            effective_status = "EXPIRED"

        existing_user = await self.user_repo.get_by_email(invite.email)

        return PublicInvitationInfoResponse(
            valid=effective_status == "PENDING",
            status=effective_status,
            email=invite.email,
            full_name=invite.full_name or (existing_user.name if existing_user else None),
            role=invite.role,
            tenant_id=tenant.id,
            tenant_name=tenant.business_name,
            tenant_logo_url=tenant.logo_url,
            branch_name=branch_name,
            invited_by_name=inviter_name,
            expires_at=invite.expires_at,
            has_existing_account=bool(existing_user),
        )

    async def accept_invitation(
        self, raw_token: str, data: AcceptInvitationRequest
    ) -> TokenResponse:
        """Accepts a staff invitation, creates/verifies the user account, adds them to the tenant, and returns auth tokens."""
        cleaned_token = (raw_token or "").strip()
        if not cleaned_token:
            raise ValidationException("Tautan undangan tidak valid.")

        invite = await self.session.scalar(
            select(TenantInvitation).where(
                TenantInvitation.token_hash == self._hash_token(cleaned_token)
            )
        )
        if not invite:
            raise EntityNotFoundException("Undangan", "not_found")

        now = self._now_utc_naive()
        if invite.status == "ACCEPTED":
            raise ValidationException("Undangan ini sudah digunakan. Silakan masuk lewat halaman Login.")
        if invite.status == "REVOKED":
            raise ValidationException("Undangan ini sudah dibatalkan oleh pemilik toko.")
        if invite.expires_at <= now:
            raise ValidationException("Tautan undangan sudah kedaluwarsa. Minta pemilik toko untuk kirim ulang.")

        tenant = await self.tenant_repo.get_by_id(invite.tenant_id)
        if not tenant or not tenant.is_active:
            raise EntityNotFoundException("Tenant", invite.tenant_id)

        target_user = await self.user_repo.get_by_email(invite.email)
        if not target_user:
            resolved_name = (data.full_name or invite.full_name or "").strip()
            if len(resolved_name) < 2:
                raise ValidationException("Nama lengkap wajib diisi minimal 2 karakter.")

            pwd = data.password
            if (
                len(pwd) < 8
                or not re.search(r"[A-Z]", pwd)
                or not re.search(r"[a-z]", pwd)
                or not re.search(r"[0-9]", pwd)
                or not re.search(r"[^A-Za-z0-9]", pwd)
            ):
                raise ValidationException(
                    "Kata sandi minimal 8 karakter dengan huruf besar, huruf kecil, angka, dan simbol."
                )

            target_user = User(
                id=str(uuid.uuid4()),
                name=resolved_name,
                email=invite.email,
                password_hash=hash_password(pwd),
                is_active=True,
                is_email_verified=True,
                email_verified_at=now,
            )
            target_user = await self.user_repo.create(target_user)
        else:
            if not target_user.is_active:
                raise AuthenticationException("Akun MITRA ini telah dinonaktifkan.")
            if not verify_password(data.password, target_user.password_hash):
                raise AuthenticationException(
                    "Kata sandi akun MITRA tidak sesuai. Masukkan kata sandi akun kamu yang sudah terdaftar."
                )
            if not target_user.is_email_verified:
                target_user.is_email_verified = True
                target_user.email_verified_at = now
                await self.session.flush()

        existing_member = await self.tenant_repo.get_member(invite.tenant_id, target_user.id)
        if not existing_member:
            new_member = TenantMember(
                id=str(uuid.uuid4()),
                tenant_id=invite.tenant_id,
                user_id=target_user.id,
                role=invite.role,
                branch_id=invite.branch_id if invite.role != UserRole.OWNER.value else None,
            )
            await self.tenant_repo.add_member(new_member)

        invite.status = "ACCEPTED"
        invite.accepted_at = now
        invite.accepted_user_id = target_user.id
        await self.session.flush()

        from app.services.auth_service import AuthService

        auth_service = AuthService(self.session)
        return await auth_service._build_token_response(
            target_user, preferred_tenant_id=invite.tenant_id
        )

    async def get_tenant(self, tenant_id: str, current_user_id: str) -> TenantResponse:
        """Retrieves tenant profile by ID (requires active tenant membership)."""
        tenant = await self.tenant_repo.get_by_id(tenant_id)
        if not tenant:
            raise EntityNotFoundException("Tenant", tenant_id)
        member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not member:
            raise AuthorizationException("You do not have access to this business tenant.")
        return TenantResponse(
            id=tenant.id,
            business_name=tenant.business_name,
            business_type=tenant.business_type,
            owner_id=tenant.owner_id,
            business_address=tenant.business_address,
            logo_url=tenant.logo_url,
            promo_banner_url=tenant.promo_banner_url,
            store_description=tenant.store_description,
            store_hours=tenant.store_hours,
            store_accent_color=tenant.store_accent_color,
            store_text_color=tenant.store_text_color,
            store_header_bg=tenant.store_header_bg,
            store_page_bg=tenant.store_page_bg,
            store_layout=tenant.store_layout,
            store_fulfillment_method=tenant.store_fulfillment_method,
            store_whatsapp=tenant.store_whatsapp,
            store_tables=tenant.store_tables,
            og_title=tenant.og_title,
            og_description=tenant.og_description,
            og_image_url=tenant.og_image_url,
            timezone=tenant.timezone,
            currency=tenant.currency,
            subscription_plan=tenant.subscription_plan,
            is_active=tenant.is_active,
            role=member.role,
        )

    async def update_tenant(
        self, tenant_id: str, current_user_id: str, data: UpdateTenantRequest
    ) -> TenantResponse:
        """Updates tenant details such as business name, address, and logo (requires OWNER or ADMIN)."""
        tenant = await self.tenant_repo.get_by_id(tenant_id)
        if not tenant:
            raise EntityNotFoundException("Tenant", tenant_id)
        member = await self.tenant_repo.get_member(tenant_id, current_user_id)
        if not member or not has_sufficient_role(member.role, UserRole.ADMIN.value):
            raise AuthorizationException("Only OWNER or ADMIN can update tenant profile.")

        if data.business_name is not None:
            tenant.business_name = data.business_name.strip()
        if data.business_type is not None:
            tenant.business_type = data.business_type.strip()
        if data.business_address is not None:
            tenant.business_address = data.business_address.strip()
        if data.logo_url is not None:
            tenant.logo_url = data.logo_url.strip() if data.logo_url else None
        if data.promo_banner_url is not None:
            tenant.promo_banner_url = data.promo_banner_url.strip() if data.promo_banner_url else None
        if data.store_description is not None:
            tenant.store_description = data.store_description.strip() if data.store_description else None
        if data.store_hours is not None:
            tenant.store_hours = data.store_hours.strip() if data.store_hours else None
        if data.store_accent_color is not None:
            tenant.store_accent_color = data.store_accent_color.strip() if data.store_accent_color else None
        if data.store_text_color is not None:
            tenant.store_text_color = data.store_text_color.strip() if data.store_text_color else None
        if data.store_header_bg is not None:
            tenant.store_header_bg = data.store_header_bg.strip() if data.store_header_bg else None
        if data.store_page_bg is not None:
            tenant.store_page_bg = data.store_page_bg.strip() if data.store_page_bg else None
        if data.store_layout is not None:
            tenant.store_layout = data.store_layout.strip() if data.store_layout else None
        if data.store_fulfillment_method is not None:
            tenant.store_fulfillment_method = data.store_fulfillment_method
        if data.store_whatsapp is not None:
            tenant.store_whatsapp = data.store_whatsapp.strip() if data.store_whatsapp else None
        if data.store_tables is not None:
            tenant.store_tables = data.store_tables.strip() if data.store_tables else None
        if data.og_title is not None:
            tenant.og_title = data.og_title.strip() if data.og_title.strip() else None
        if data.og_description is not None:
            tenant.og_description = data.og_description.strip() if data.og_description.strip() else None
        if data.og_image_url is not None:
            tenant.og_image_url = data.og_image_url.strip() if data.og_image_url.strip() else None
        if data.timezone is not None:
            tenant.timezone = data.timezone.strip()
        if data.currency is not None:
            tenant.currency = data.currency.strip()

        await self.session.commit()
        await self.session.refresh(tenant)

        return TenantResponse(
            id=tenant.id,
            business_name=tenant.business_name,
            business_type=tenant.business_type,
            owner_id=tenant.owner_id,
            business_address=tenant.business_address,
            logo_url=tenant.logo_url,
            promo_banner_url=tenant.promo_banner_url,
            store_description=tenant.store_description,
            store_hours=tenant.store_hours,
            store_accent_color=tenant.store_accent_color,
            store_text_color=tenant.store_text_color,
            store_header_bg=tenant.store_header_bg,
            store_page_bg=tenant.store_page_bg,
            store_layout=tenant.store_layout,
            store_fulfillment_method=tenant.store_fulfillment_method,
            store_whatsapp=tenant.store_whatsapp,
            store_tables=tenant.store_tables,
            og_title=tenant.og_title,
            og_description=tenant.og_description,
            og_image_url=tenant.og_image_url,
            timezone=tenant.timezone,
            currency=tenant.currency,
            subscription_plan=tenant.subscription_plan,
            is_active=tenant.is_active,
        )
