import hashlib
import hmac
import secrets
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urlencode

import httpx
import jwt
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.exceptions import AuthenticationException, ValidationException
from app.core.security import (
    UserRole,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models.auth_token import AuthVerificationToken
from app.models.tenant import Tenant, TenantInvitation, TenantMember
from app.models.user import User
from app.repositories.tenant_repo import TenantRepository
from app.repositories.user_repo import UserRepository
from app.schemas.auth import (
    AuthActionResponse,
    GoogleAuthUrlResponse,
    GoogleCallbackResponse,
    RefreshTokenResponse,
    ResetPasswordRequest,
    TenantResponse,
    TokenResponse,
    UserProfileResponse,
    UserRegisterRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.services.email_service import EmailService


_OAUTH_NONCE_LOCK = threading.Lock()
_CONSUMED_OAUTH_NONCES: Dict[str, float] = {}


def _consume_oauth_nonce(nonce: str, exp_ts: float) -> bool:
    now_ts = time.time()
    with _OAUTH_NONCE_LOCK:
        expired = [k for k, v in _CONSUMED_OAUTH_NONCES.items() if v < now_ts]
        for k in expired:
            _CONSUMED_OAUTH_NONCES.pop(k, None)
        if nonce in _CONSUMED_OAUTH_NONCES:
            return False
        _CONSUMED_OAUTH_NONCES[nonce] = exp_ts
        return True


class AuthService:
    """Authentication and user session management service."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.user_repo = UserRepository(session)
        self.tenant_repo = TenantRepository(session)
        self.settings = get_settings()
        self.email_service = EmailService()

    @staticmethod
    def _now_utc_naive() -> datetime:
        return datetime.now(timezone.utc).replace(tzinfo=None)

    @staticmethod
    def _hash_token(raw_token: str) -> str:
        return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()

    async def _issue_auth_token(
        self, user: User, purpose: str, ttl_minutes: int
    ) -> Tuple[str, str]:
        now = self._now_utc_naive()
        await self.session.execute(
            update(AuthVerificationToken)
            .where(
                AuthVerificationToken.user_id == user.id,
                AuthVerificationToken.purpose == purpose,
                AuthVerificationToken.used_at.is_(None),
            )
            .values(used_at=now)
        )

        raw_token = secrets.token_urlsafe(32)
        otp_code = f"{secrets.randbelow(1000000):06d}"
        record = AuthVerificationToken(
            id=str(uuid.uuid4()),
            user_id=user.id,
            email=user.email,
            purpose=purpose,
            token_hash=self._hash_token(raw_token),
            otp_code=self._hash_token(otp_code),
            failed_attempts=0,
            expires_at=now + timedelta(minutes=ttl_minutes),
        )
        self.session.add(record)
        await self.session.flush()
        return raw_token, otp_code

    def _dev_preview_fields(self, link: str, otp_code: str, email_sent: bool) -> Dict[str, Optional[str]]:
        if not email_sent and not self.settings.is_production and self.settings.DEBUG:
            return {"dev_link": link, "dev_otp_code": otp_code}
        return {"dev_link": None, "dev_otp_code": None}

    async def _accept_pending_invitations_for_user(self, user: User) -> Optional[str]:
        """Auto-attaches a newly registered or Google-authenticated user to any valid pending staff invitations."""
        now = self._now_utc_naive()
        normalized_email = (user.email or "").lower().strip()
        if not normalized_email:
            return None

        rows = (
            await self.session.execute(
                select(TenantInvitation)
                .where(
                    func.lower(TenantInvitation.email) == normalized_email,
                    TenantInvitation.status == "PENDING",
                    TenantInvitation.expires_at > now,
                )
                .order_by(TenantInvitation.created_at.desc())
            )
        ).scalars().all()

        first_joined_tenant_id: Optional[str] = None
        for invite in rows:
            existing_member = await self.tenant_repo.get_member(invite.tenant_id, user.id)
            if not existing_member:
                new_member = TenantMember(
                    id=str(uuid.uuid4()),
                    tenant_id=invite.tenant_id,
                    user_id=user.id,
                    role=invite.role,
                    branch_id=invite.branch_id if invite.role != UserRole.OWNER.value else None,
                )
                await self.tenant_repo.add_member(new_member)
            invite.status = "ACCEPTED"
            invite.accepted_at = now
            invite.accepted_user_id = user.id
            if not first_joined_tenant_id:
                first_joined_tenant_id = invite.tenant_id

        if rows:
            await self.session.flush()
        return first_joined_tenant_id

    async def register(self, data: UserRegisterRequest) -> TokenResponse:
        """Registers a new user and optionally initializes their primary tenant."""
        # 1. Uniqueness check
        existing_email = await self.user_repo.get_by_email(data.email)
        if existing_email:
            raise ValidationException(f"Email '{data.email}' is already registered.")

        if data.phone_number:
            existing_phone = await self.user_repo.get_by_phone(data.phone_number)
            if existing_phone:
                raise ValidationException(f"Phone number '{data.phone_number}' is already registered.")

        # 2. Create user (unverified until email confirmation)
        user = User(
            id=str(uuid.uuid4()),
            name=data.name.strip(),
            email=data.email.lower().strip(),
            phone_number=data.phone_number.strip() if data.phone_number else None,
            password_hash=hash_password(data.password),
            is_active=True,
            is_email_verified=False,
        )
        user = await self.user_repo.create(user)

        # 3. Auto-attach any pending staff invitations for this email
        invited_tenant_id = await self._accept_pending_invitations_for_user(user)

        # 4. Create primary tenant if business_name is supplied
        active_tenant_id: Optional[str] = invited_tenant_id

        if data.business_name:
            tenant = Tenant(
                id=str(uuid.uuid4()),
                business_name=data.business_name.strip(),
                business_type=data.business_type or "coffee_shop",
                owner_id=user.id,
                timezone=self.settings.DEFAULT_TIMEZONE,
                currency=self.settings.DEFAULT_CURRENCY,
                subscription_plan="free",
                is_active=True,
            )
            tenant = await self.tenant_repo.create(tenant)

            member = TenantMember(
                id=str(uuid.uuid4()),
                tenant_id=tenant.id,
                user_id=user.id,
                role=UserRole.OWNER.value,
            )
            await self.tenant_repo.add_member(member)
            if not active_tenant_id:
                active_tenant_id = tenant.id

        # 5. Issue verification email token & OTP
        raw_token, otp_code = await self._issue_auth_token(
            user, purpose="EMAIL_VERIFICATION", ttl_minutes=24 * 60
        )
        verify_url = (
            f"{self.settings.FRONTEND_URL.rstrip('/')}/verify-email"
            f"?token={raw_token}&email={quote(user.email)}"
        )
        email_sent = await self.email_service.send_verification_email(
            user.email, user.name, verify_url, otp_code
        )
        preview = self._dev_preview_fields(verify_url, otp_code, email_sent)

        # 6. Build JWT token response including all memberships
        token_res = await self._build_token_response(user, preferred_tenant_id=active_tenant_id)
        token_res.verification_sent = True
        token_res.dev_verification_link = preview["dev_link"]
        token_res.dev_otp_code = preview["dev_otp_code"]
        return token_res

    async def _provision_owner_tenant(
        self,
        user: User,
        business_name: str,
        business_type: str = "coffee_shop",
    ) -> Tenant:
        """Creates a default free-tier tenant and binds user as OWNER."""
        tenant = Tenant(
            id=str(uuid.uuid4()),
            business_name=business_name.strip(),
            business_type=business_type or "coffee_shop",
            owner_id=user.id,
            timezone=self.settings.DEFAULT_TIMEZONE,
            currency=self.settings.DEFAULT_CURRENCY,
            subscription_plan="free",
            is_active=True,
        )
        tenant = await self.tenant_repo.create(tenant)
        member = TenantMember(
            id=str(uuid.uuid4()),
            tenant_id=tenant.id,
            user_id=user.id,
            role=UserRole.OWNER.value,
        )
        await self.tenant_repo.add_member(member)
        return tenant

    async def _build_token_response(
        self, user: User, preferred_tenant_id: Optional[str] = None
    ) -> TokenResponse:
        """Loads active tenant memberships and signs access & refresh JWT tokens."""
        memberships = await self.tenant_repo.get_user_memberships(user.id)
        tenants_response: List[TenantResponse] = []
        active_tenant_id: Optional[str] = None

        now = self._now_utc_naive()
        member_branch_ids = {getattr(m, "branch_id", None) for m in memberships if getattr(m, "branch_id", None)}
        branch_name_map: dict[str, str] = {}
        if member_branch_ids:
            from sqlalchemy import select
            from app.models.branch import Branch
            b_rows = (
                await self.session.execute(
                    select(Branch.id, Branch.name).where(Branch.id.in_(member_branch_ids))
                )
            ).all()
            branch_name_map = {r.id: r.name for r in b_rows}

        for m in memberships:
            t = m.tenant
            if t and t.is_active:
                is_sub = bool(
                    (t.subscription_plan or "").lower() in {"starter", "pro", "enterprise", "growth"}
                    and t.subscription_expires_at
                    and t.subscription_expires_at > now
                )
                mbid = getattr(m, "branch_id", None) if m.role.upper() != "OWNER" else None
                tenants_response.append(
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
                        has_active_subscription=is_sub,
                        is_active=t.is_active,
                        role=m.role,
                        assigned_branch_id=mbid,
                        assigned_branch_name=branch_name_map.get(mbid) if mbid else None,
                    )
                )

        if tenants_response:
            if preferred_tenant_id and any(t.id == preferred_tenant_id for t in tenants_response):
                active_tenant_id = preferred_tenant_id
            else:
                active_tenant_id = tenants_response[0].id

        token_payload = {
            "sub": user.id,
            "email": user.email,
            "tenant_id": active_tenant_id,
            "tv": int(getattr(user, "token_version", 1)),
        }
        access_token = create_access_token(token_payload)
        refresh_token = create_refresh_token(token_payload)

        user_resp = UserResponse.model_validate(user)
        is_owner = self.settings.is_superadmin_email(user.email)
        user_resp.is_platform_owner = is_owner
        user_resp.is_superadmin = bool(is_owner or getattr(user, "is_superadmin", False))
        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=self.settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            user=user_resp,
            tenants=tenants_response,
            active_tenant_id=active_tenant_id,
        )

    async def login(self, email: str, password: str) -> TokenResponse:
        """Authenticates user credentials and returns active tenant context."""
        user = await self.user_repo.get_by_email(email)
        if not user or not verify_password(password, user.password_hash):
            raise AuthenticationException("Invalid email or password.")

        if not user.is_active:
            raise AuthenticationException("This account has been deactivated.")

        return await self._build_token_response(user)

    async def logout(self, user_id: str) -> None:
        """Revokes all existing JWTs for the user by rotating token_version."""
        user = await self.user_repo.get_by_id(user_id)
        if user:
            user.token_version = int(getattr(user, "token_version", 1)) + 1
            await self.session.flush()

    async def refresh_token(self, refresh_token: str) -> RefreshTokenResponse:
        """Validates refresh token and generates a fresh access token."""
        payload = decode_token(refresh_token)
        if payload.get("type") != "refresh":
            raise AuthenticationException("Invalid token type. Refresh token required.")

        user_id = payload.get("sub")
        if not user_id:
            raise AuthenticationException("Invalid token payload.")

        user = await self.user_repo.get_by_id(user_id)
        if not user or not user.is_active:
            raise AuthenticationException("User is no longer active.")

        token_version = payload.get("tv")
        if token_version is None or int(token_version) != int(getattr(user, "token_version", 1)):
            raise AuthenticationException("Refresh token has been revoked. Please log in again.")

        token_payload = {
            "sub": user.id,
            "email": user.email,
            "tenant_id": payload.get("tenant_id"),
            "tv": int(getattr(user, "token_version", 1)),
        }
        access_token = create_access_token(token_payload)

        return RefreshTokenResponse(
            access_token=access_token,
            token_type="bearer",
            expires_in=self.settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        )

    async def get_profile(self, user_id: str) -> UserProfileResponse:
        """Retrieves user profile and associated business tenants."""
        user = await self.user_repo.get_by_id(user_id)
        if not user:
            raise AuthenticationException("User not found.")

        memberships = await self.tenant_repo.get_user_memberships(user.id)
        tenants_response: List[TenantResponse] = []
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        member_branch_ids = {getattr(m, "branch_id", None) for m in memberships if getattr(m, "branch_id", None)}
        branch_name_map: dict[str, str] = {}
        if member_branch_ids:
            from sqlalchemy import select
            from app.models.branch import Branch
            b_rows = (
                await self.session.execute(
                    select(Branch.id, Branch.name).where(Branch.id.in_(member_branch_ids))
                )
            ).all()
            branch_name_map = {r.id: r.name for r in b_rows}

        for m in memberships:
            t = m.tenant
            if t and t.is_active:
                is_sub = bool(
                    (t.subscription_plan or "").lower() in {"starter", "pro", "enterprise", "growth"}
                    and t.subscription_expires_at
                    and t.subscription_expires_at > now
                )
                mbid = getattr(m, "branch_id", None) if m.role.upper() != "OWNER" else None
                tenants_response.append(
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
                        has_active_subscription=is_sub,
                        is_active=t.is_active,
                        role=m.role,
                        assigned_branch_id=mbid,
                        assigned_branch_name=branch_name_map.get(mbid) if mbid else None,
                    )
                )

        user_resp = UserResponse.model_validate(user)
        is_owner = self.settings.is_superadmin_email(user.email)
        user_resp.is_platform_owner = is_owner
        user_resp.is_superadmin = bool(is_owner or getattr(user, "is_superadmin", False))
        return UserProfileResponse(
            user=user_resp,
            tenants=tenants_response,
        )

    async def resend_verification(self, email: str) -> AuthActionResponse:
        """Generates a fresh email verification token and sends the verification email."""
        normalized_email = email.lower().strip()
        user = await self.user_repo.get_by_email(normalized_email)
        if not user or not user.is_active:
            return AuthActionResponse(
                status="ok",
                message="Jika email terdaftar, tautan verifikasi baru telah dikirim.",
                email_sent=False,
            )

        if user.is_email_verified:
            return AuthActionResponse(
                status="ok",
                message="Email akun Anda sudah terverifikasi. Silakan langsung masuk.",
                email_sent=False,
            )

        now = self._now_utc_naive()
        recent_stmt = (
            select(AuthVerificationToken)
            .where(
                AuthVerificationToken.user_id == user.id,
                AuthVerificationToken.purpose == "EMAIL_VERIFICATION",
                AuthVerificationToken.used_at.is_(None),
            )
            .order_by(AuthVerificationToken.created_at.desc())
            .limit(1)
        )
        recent = (await self.session.execute(recent_stmt)).scalar_one_or_none()
        if recent and (now - recent.created_at).total_seconds() < 45:
            raise ValidationException(
                "Mohon tunggu beberapa saat (45 detik) sebelum mengirim ulang email verifikasi."
            )

        raw_token, otp_code = await self._issue_auth_token(
            user, purpose="EMAIL_VERIFICATION", ttl_minutes=24 * 60
        )
        verify_url = (
            f"{self.settings.FRONTEND_URL.rstrip('/')}/verify-email"
            f"?token={raw_token}&email={quote(user.email)}"
        )
        email_sent = await self.email_service.send_verification_email(
            user.email, user.name, verify_url, otp_code
        )
        preview = self._dev_preview_fields(verify_url, otp_code, email_sent)
        return AuthActionResponse(
            status="ok",
            message="Email verifikasi baru telah dikirim. Silakan cek kotak masuk atau folder spam Anda.",
            email_sent=email_sent,
            dev_link=preview["dev_link"],
            dev_otp_code=preview["dev_otp_code"],
        )

    async def _verify_and_consume_auth_token(
        self,
        *,
        purpose: str,
        raw_token: Optional[str],
        email: Optional[str],
        otp_code: Optional[str],
        invalid_msg: str,
    ) -> AuthVerificationToken:
        """Verifies a link token or hashed 6-digit OTP with attempt lockout and atomic consumption."""
        now = self._now_utc_naive()
        if raw_token:
            stmt = (
                select(AuthVerificationToken)
                .where(
                    AuthVerificationToken.purpose == purpose,
                    AuthVerificationToken.used_at.is_(None),
                    AuthVerificationToken.token_hash == self._hash_token(raw_token.strip()),
                )
                .with_for_update()
            )
            record = (await self.session.execute(stmt)).scalar_one_or_none()
            if not record or record.expires_at < now:
                raise ValidationException(invalid_msg)
        else:
            normalized_email = (email or "").lower().strip()
            otp_clean = (otp_code or "").strip()
            stmt = (
                select(AuthVerificationToken)
                .where(
                    AuthVerificationToken.purpose == purpose,
                    AuthVerificationToken.used_at.is_(None),
                    AuthVerificationToken.email == normalized_email,
                )
                .order_by(AuthVerificationToken.created_at.desc())
                .limit(1)
                .with_for_update()
            )
            record = (await self.session.execute(stmt)).scalar_one_or_none()
            if not record or record.expires_at < now:
                raise ValidationException(invalid_msg)
            if record.failed_attempts >= 5:
                record.used_at = now
                await self.session.commit()
                raise ValidationException("Terlalu banyak percobaan kode salah. Silakan minta kode baru.")
            if not hmac.compare_digest(record.otp_code, self._hash_token(otp_clean)):
                record.failed_attempts += 1
                if record.failed_attempts >= 5:
                    record.used_at = now
                await self.session.commit()
                raise ValidationException(invalid_msg)

        claimed = await self.session.execute(
            update(AuthVerificationToken)
            .where(
                AuthVerificationToken.id == record.id,
                AuthVerificationToken.used_at.is_(None),
            )
            .values(used_at=now)
        )
        if (claimed.rowcount or 0) != 1:
            raise ValidationException(invalid_msg)
        return record

    async def verify_email(self, data: VerifyEmailRequest) -> AuthActionResponse:
        """Marks the user's email as verified using a valid link token or 6-digit OTP."""
        now = self._now_utc_naive()
        record = await self._verify_and_consume_auth_token(
            purpose="EMAIL_VERIFICATION",
            raw_token=data.token,
            email=data.email,
            otp_code=data.otp_code,
            invalid_msg="Tautan atau kode verifikasi tidak valid atau sudah kedaluwarsa.",
        )

        user = await self.user_repo.get_by_id(record.user_id)
        if not user or not user.is_active:
            raise AuthenticationException("Akun tidak ditemukan atau tidak aktif.")

        user.is_email_verified = True
        user.email_verified_at = now
        await self.session.execute(
            update(AuthVerificationToken)
            .where(
                AuthVerificationToken.user_id == user.id,
                AuthVerificationToken.purpose == "EMAIL_VERIFICATION",
                AuthVerificationToken.used_at.is_(None),
            )
            .values(used_at=now)
        )
        await self.session.flush()

        return AuthActionResponse(
            status="ok",
            message="Email berhasil diverifikasi! Akun bisnis Anda kini aktif.",
            email_sent=False,
        )

    async def forgot_password(self, email: str) -> AuthActionResponse:
        """Creates a password reset token/OTP and sends reset instructions via email."""
        normalized_email = email.lower().strip()
        generic_msg = (
            "Jika email terdaftar di sistem kami, tautan dan kode reset kata sandi telah dikirim."
        )
        user = await self.user_repo.get_by_email(normalized_email)
        if not user or not user.is_active:
            return AuthActionResponse(
                status="ok",
                message=generic_msg,
                email_sent=False,
            )

        now = self._now_utc_naive()
        recent_stmt = (
            select(AuthVerificationToken)
            .where(
                AuthVerificationToken.user_id == user.id,
                AuthVerificationToken.purpose == "PASSWORD_RESET",
                AuthVerificationToken.used_at.is_(None),
            )
            .order_by(AuthVerificationToken.created_at.desc())
            .limit(1)
        )
        recent = (await self.session.execute(recent_stmt)).scalar_one_or_none()
        if recent and (now - recent.created_at).total_seconds() < 30:
            raise ValidationException(
                "Mohon tunggu 30 detik sebelum meminta ulang kode reset kata sandi."
            )

        raw_token, otp_code = await self._issue_auth_token(
            user, purpose="PASSWORD_RESET", ttl_minutes=30
        )
        reset_url = (
            f"{self.settings.FRONTEND_URL.rstrip('/')}/reset-password"
            f"?token={raw_token}&email={quote(user.email)}"
        )
        email_sent = await self.email_service.send_password_reset_email(
            user.email, user.name, reset_url, otp_code
        )
        preview = self._dev_preview_fields(reset_url, otp_code, email_sent)
        return AuthActionResponse(
            status="ok",
            message=generic_msg,
            email_sent=email_sent,
            dev_link=preview["dev_link"],
            dev_otp_code=preview["dev_otp_code"],
        )

    async def reset_password(self, data: ResetPasswordRequest) -> AuthActionResponse:
        """Resets user's password after validating token or email+OTP and revokes old tokens."""
        now = self._now_utc_naive()
        record = await self._verify_and_consume_auth_token(
            purpose="PASSWORD_RESET",
            raw_token=data.token,
            email=data.email,
            otp_code=data.otp_code,
            invalid_msg="Tautan atau kode reset kata sandi tidak valid atau sudah kedaluwarsa.",
        )

        user = await self.user_repo.get_by_id(record.user_id)
        if not user or not user.is_active:
            raise AuthenticationException("Akun tidak ditemukan atau tidak aktif.")

        user.password_hash = hash_password(data.new_password)
        user.token_version = int(getattr(user, "token_version", 1)) + 1
        if not user.is_email_verified:
            user.is_email_verified = True
            user.email_verified_at = now

        await self.session.execute(
            update(AuthVerificationToken)
            .where(
                AuthVerificationToken.user_id == user.id,
                AuthVerificationToken.purpose == "PASSWORD_RESET",
                AuthVerificationToken.used_at.is_(None),
            )
            .values(used_at=now)
        )
        await self.session.flush()

        return AuthActionResponse(
            status="ok",
            message="Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.",
            email_sent=False,
        )

    def _create_google_state(
        self,
        mode: str,
        business_name: Optional[str] = None,
        auth_scope: str = "owner",
        business_slug: Optional[str] = None,
        client_platform: str = "web",
    ) -> str:
        """Generates a signed short-lived state JWT for Google OAuth CSRF protection."""
        now = datetime.now(timezone.utc)
        payload = {
            "purpose": "google_oauth_state",
            "mode": "register" if mode == "register" else "login",
            "auth_scope": "store_customer" if auth_scope == "store_customer" else "owner",
            "business_name": (business_name or "").strip()[:100],
            "business_slug": (business_slug or "").strip()[:100],
            "client": "ios" if client_platform == "ios" else "web",
            "nonce": secrets.token_urlsafe(12),
            "iat": now,
            "exp": now + timedelta(minutes=15),
        }
        return jwt.encode(
            payload,
            self.settings.JWT_SECRET_KEY,
            algorithm=self.settings.JWT_ALGORITHM,
        )

    def _decode_google_state(
        self,
        state: Optional[str],
        expected_nonce: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Validates signed Google OAuth state token, optional cookie binding, and single-use nonce."""
        if not state:
            raise AuthenticationException(
                "Sesi Google OAuth tidak valid. Silakan ulangi dari halaman masuk."
            )
        try:
            payload = jwt.decode(
                state,
                self.settings.JWT_SECRET_KEY,
                algorithms=[self.settings.JWT_ALGORITHM],
            )
        except jwt.ExpiredSignatureError:
            raise AuthenticationException(
                "Sesi Google OAuth telah kedaluwarsa. Silakan coba lagi."
            )
        except jwt.InvalidTokenError:
            raise AuthenticationException(
                "Sesi Google OAuth tidak valid. Silakan coba lagi."
            )
        if payload.get("purpose") != "google_oauth_state":
            raise AuthenticationException("Sesi Google OAuth tidak valid.")

        state_nonce = str(payload.get("nonce") or "")
        if not state_nonce:
            raise AuthenticationException("Nonce Google OAuth tidak valid.")
        if expected_nonce is not None:
            if not expected_nonce or not hmac.compare_digest(expected_nonce, state_nonce):
                raise AuthenticationException(
                    "Sesi Google OAuth tidak cocok. Silakan ulangi dari halaman masuk."
                )
        exp_ts = float(payload.get("exp") or (time.time() + 900))
        if not _consume_oauth_nonce(state_nonce, exp_ts):
            raise AuthenticationException(
                "Sesi Google OAuth sudah digunakan. Silakan ulangi proses masuk."
            )
        return payload

    def get_google_auth_url(
        self,
        mode: str = "login",
        business_name: Optional[str] = None,
        auth_scope: str = "owner",
        business_slug: Optional[str] = None,
        client_platform: str = "web",
    ) -> GoogleAuthUrlResponse:
        """Builds Google OAuth 2.0 authorization URL when credentials are configured."""
        redirect_uri = self.settings.resolved_google_redirect_uri
        if not self.settings.google_oauth_configured:
            return GoogleAuthUrlResponse(
                configured=False,
                auth_url=None,
                redirect_uri=redirect_uri,
                message=(
                    "Google OAuth belum dikonfigurasi pada server. "
                    "Tambahkan GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di backend/.env."
                ),
            )

        state = self._create_google_state(
            mode=mode,
            business_name=business_name,
            auth_scope=auth_scope,
            business_slug=business_slug,
            client_platform=client_platform,
        )
        params = {
            "client_id": self.settings.GOOGLE_CLIENT_ID.strip(),
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "access_type": "online",
            "prompt": "select_account",
        }
        auth_url = f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"
        return GoogleAuthUrlResponse(
            configured=True,
            auth_url=auth_url,
            redirect_uri=redirect_uri,
        )

    async def _fetch_google_userinfo(self, code: str) -> Dict[str, Any]:
        """Exchanges Google OAuth authorization code and fetches verified Google user profile."""
        async with httpx.AsyncClient(timeout=15.0) as client:
            token_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": self.settings.GOOGLE_CLIENT_ID.strip(),
                    "client_secret": self.settings.GOOGLE_CLIENT_SECRET.strip(),
                    "redirect_uri": self.settings.resolved_google_redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            if token_res.status_code != 200:
                raise AuthenticationException(
                    "Gagal memverifikasi otorisasi Google. Silakan ulangi proses masuk."
                )

            google_access_token = token_res.json().get("access_token")
            if not google_access_token:
                raise AuthenticationException(
                    "Token akses Google tidak diterima. Silakan coba lagi."
                )

            userinfo_res = await client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {google_access_token}"},
            )
            if userinfo_res.status_code != 200:
                raise AuthenticationException(
                    "Gagal mengambil profil akun Google Anda. Silakan coba lagi."
                )
            return userinfo_res.json()

    async def google_callback(
        self,
        code: str,
        state: Optional[str] = None,
        expected_nonce: Optional[str] = None,
    ) -> GoogleCallbackResponse:
        """Logs in or registers either an owner account or a tenant store customer via Google OAuth."""
        if not self.settings.google_oauth_configured:
            raise ValidationException(
                "Google OAuth belum dikonfigurasi pada server."
            )

        state_payload = self._decode_google_state(state, expected_nonce=expected_nonce)
        userinfo = await self._fetch_google_userinfo(code)

        email = (userinfo.get("email") or "").lower().strip()
        email_verified = bool(userinfo.get("email_verified"))
        if not email or not email_verified:
            raise AuthenticationException(
                "Akun Google Anda tidak memiliki alamat email yang terverifikasi."
            )

        display_name = (
            userinfo.get("name") or email.split("@")[0] or "Mitra User"
        ).strip()[:255]

        auth_scope = state_payload.get("auth_scope", "owner")
        if auth_scope == "store_customer":
            from app.api.v1.store import (
                _ensure_tenant_customer_from_source,
                _issue_customer_session_payload,
                _resolve_tenant,
                _serialize_customer,
            )
            from app.models.store_customer import StoreCustomer

            business_slug = (state_payload.get("business_slug") or "").strip()
            tenant = (
                await _resolve_tenant(self.session, business_slug)
                if business_slug
                else None
            )

            customer = None
            if tenant:
                customer = await self.session.scalar(
                    select(StoreCustomer).where(
                        StoreCustomer.tenant_id == tenant.id,
                        func.lower(StoreCustomer.email) == email,
                        StoreCustomer.is_email_verified.is_(True),
                        StoreCustomer.is_active.is_(True),
                    )
                )

            # Global SSO lookup across all stores so verified customers don't repeat OTP per store
            if not customer:
                global_match = await self.session.scalar(
                    select(StoreCustomer)
                    .where(
                        func.lower(StoreCustomer.email) == email,
                        StoreCustomer.is_email_verified.is_(True),
                        StoreCustomer.is_active.is_(True),
                    )
                    .order_by(StoreCustomer.updated_at.desc())
                )
                if global_match and global_match.phone_number:
                    if tenant:
                        customer = await _ensure_tenant_customer_from_source(
                            self.session, tenant, global_match
                        )
                    else:
                        token = create_access_token(
                            {
                                "sub": global_match.id,
                                "tenant_id": global_match.tenant_id,
                                "phone": global_match.phone_number,
                                "email": global_match.email,
                                "name": global_match.name,
                                "role": "CUSTOMER",
                                "scope": "global_customer",
                            },
                            expires_delta=timedelta(days=30),
                        )
                        return GoogleCallbackResponse(
                            auth_scope="store_customer",
                            business_slug="",
                            requires_phone_verification=False,
                            customer=_serialize_customer(global_match),
                            customer_token=token,
                            vouchers=[],
                        )

            if tenant and customer and customer.phone_number:
                session_data = await _issue_customer_session_payload(
                    self.session,
                    tenant,
                    customer,
                    f"Selamat datang kembali di {tenant.business_name}, {customer.name}!",
                )
                return GoogleCallbackResponse(
                    auth_scope="store_customer",
                    business_slug=business_slug,
                    requires_phone_verification=False,
                    customer=session_data["customer"],
                    customer_token=session_data["token"],
                    vouchers=session_data["vouchers"],
                )

            now_utc = datetime.now(timezone.utc)
            signup_token = jwt.encode(
                {
                    "purpose": "store_google_signup",
                    "tenant_id": tenant.id if tenant else None,
                    "business_slug": business_slug,
                    "email": email,
                    "name": display_name,
                    "iat": now_utc,
                    "exp": now_utc + timedelta(minutes=20),
                },
                self.settings.JWT_SECRET_KEY,
                algorithm=self.settings.JWT_ALGORITHM,
            )
            return GoogleCallbackResponse(
                auth_scope="store_customer",
                business_slug=business_slug,
                requires_phone_verification=True,
                google_signup_token=signup_token,
                google_profile={"name": display_name, "email": email},
            )

        pending_business = (state_payload.get("business_name") or "").strip()
        fallback_business = pending_business if len(pending_business) >= 2 else f"Usaha {display_name}"
        now = self._now_utc_naive()

        user = await self.user_repo.get_by_email(email)
        invited_tenant_id: Optional[str] = None
        if not user:
            user = User(
                id=str(uuid.uuid4()),
                name=display_name,
                email=email,
                phone_number=None,
                password_hash=hash_password(secrets.token_urlsafe(32)),
                is_active=True,
                is_email_verified=True,
                email_verified_at=now,
            )
            user = await self.user_repo.create(user)
            invited_tenant_id = await self._accept_pending_invitations_for_user(user)
            if not invited_tenant_id:
                await self._provision_owner_tenant(user, fallback_business)
        else:
            if not user.is_active:
                raise AuthenticationException("This account has been deactivated.")
            if not user.is_email_verified:
                user.is_email_verified = True
                user.email_verified_at = now
                user.password_hash = hash_password(secrets.token_urlsafe(32))
                user.token_version = int(getattr(user, "token_version", 1)) + 1
                await self.session.flush()

            invited_tenant_id = await self._accept_pending_invitations_for_user(user)
            memberships = await self.tenant_repo.get_user_memberships(user.id)
            if not memberships:
                await self._provision_owner_tenant(user, fallback_business)

        token_res = await self._build_token_response(
            user, preferred_tenant_id=invited_tenant_id
        )
        return GoogleCallbackResponse(**token_res.model_dump(), auth_scope="owner")
