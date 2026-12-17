from typing import Literal, Optional
from urllib.parse import parse_qs, urlparse

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_current_user, get_db
from app.config import get_settings
from app.models.user import User
from app.schemas.auth import (
    AuthActionResponse,
    ForgotPasswordRequest,
    GoogleAuthUrlResponse,
    GoogleCallbackRequest,
    GoogleCallbackResponse,
    RefreshTokenRequest,
    RefreshTokenResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserLoginRequest,
    UserProfileResponse,
    UserRegisterRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookie(response: Response, token: str) -> None:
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


def _clear_auth_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key="mitra_token",
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
        path="/",
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user",
)
async def register(
    data: UserRegisterRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """
    Registers a new user and optionally provisions an initial business tenant.
    Returns access & refresh tokens immediately.
    """
    service = AuthService(db)
    result = await service.register(data)
    _set_auth_cookie(response, result.access_token)
    return result


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Log in with email and password",
)
async def login(
    data: UserLoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Authenticates credentials and returns JWT tokens along with business tenants."""
    service = AuthService(db)
    result = await service.login(data.email, data.password)
    _set_auth_cookie(response, result.access_token)
    return result


@router.post(
    "/refresh",
    response_model=RefreshTokenResponse,
    summary="Refresh access token",
)
async def refresh_token(
    data: RefreshTokenRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Exchanges a valid refresh token for a newly signed access token."""
    service = AuthService(db)
    result = await service.refresh_token(data.refresh_token)
    _set_auth_cookie(response, result.access_token)
    return result


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Log out user session",
)
async def logout(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Logs out user session, revokes active tokens, and clears HttpOnly session cookie."""
    service = AuthService(db)
    await service.logout(current_user.id)
    _clear_auth_cookie(response)
    return {"status": "ok", "message": "Successfully logged out."}


@router.get(
    "/me",
    response_model=UserProfileResponse,
    summary="Get current user profile and business tenants",
)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns profile information and tenant access details for the authenticated user."""
    service = AuthService(db)
    return await service.get_profile(current_user.id)


@router.patch(
    "/me",
    response_model=UserResponse,
    summary="Update current user profile (e.g. WhatsApp phone number)",
)
async def update_me(
    data: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Updates authenticated user's phone number or name."""
    if data.phone_number is not None:
        from sqlalchemy import select
        from app.core.exceptions import ValidationException

        digits = "".join(filter(str.isdigit, data.phone_number))
        if len(digits) < 8:
            raise ValidationException("Nomor WhatsApp minimal 8 digit angka.")

        candidates = [digits]
        if digits.startswith("628"):
            candidates.append("08" + digits[3:])
        elif digits.startswith("08"):
            candidates.append("62" + digits[1:])

        existing = (
            await db.execute(
                select(User).where(User.phone_number.in_(candidates), User.id != current_user.id)
            )
        ).scalar_one_or_none()
        if existing:
            raise ValidationException("Nomor WhatsApp tersebut sudah digunakan oleh akun lain.")

        current_user.phone_number = digits
    if data.name is not None and data.name.strip():
        current_user.name = data.name.strip()
    await db.flush()
    await db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.post(
    "/resend-verification",
    response_model=AuthActionResponse,
    summary="Resend email verification link and OTP",
)
async def resend_verification(
    data: ResendVerificationRequest,
    db: AsyncSession = Depends(get_db),
):
    """Sends a new email verification link and 6-digit OTP to an unverified user."""
    service = AuthService(db)
    return await service.resend_verification(data.email)


@router.post(
    "/verify-email",
    response_model=AuthActionResponse,
    summary="Verify user email with token or OTP",
)
async def verify_email(
    data: VerifyEmailRequest,
    db: AsyncSession = Depends(get_db),
):
    """Confirms a user's email address using a verification token or email + 6-digit OTP."""
    service = AuthService(db)
    return await service.verify_email(data)


@router.post(
    "/forgot-password",
    response_model=AuthActionResponse,
    summary="Request password reset link and OTP",
)
async def forgot_password(
    data: ForgotPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Sends password reset link and 6-digit OTP if the email is registered."""
    service = AuthService(db)
    return await service.forgot_password(data.email)


@router.post(
    "/reset-password",
    response_model=AuthActionResponse,
    summary="Reset password with token or OTP",
)
async def reset_password(
    data: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Updates the user's password after verifying the reset token or email + OTP."""
    service = AuthService(db)
    return await service.reset_password(data)


@router.get(
    "/google/url",
    response_model=GoogleAuthUrlResponse,
    summary="Get Google OAuth 2.0 authorization URL",
)
async def get_google_auth_url(
    response: Response,
    mode: Literal["login", "register"] = Query("login"),
    business_name: Optional[str] = Query(None, max_length=100),
    auth_scope: Literal["owner", "store_customer"] = Query("owner"),
    business_slug: Optional[str] = Query(None, max_length=100),
    client_platform: Literal["web", "ios"] = Query("web"),
    db: AsyncSession = Depends(get_db),
):
    """Returns Google OAuth authorization redirect URL or configuration status."""
    service = AuthService(db)
    result = service.get_google_auth_url(
        mode=mode,
        business_name=business_name,
        auth_scope=auth_scope,
        business_slug=business_slug,
        client_platform=client_platform,
    )
    if result.configured and result.auth_url:
        state_vals = parse_qs(urlparse(result.auth_url).query).get("state")
        if state_vals:
            import jwt as pyjwt
            settings = get_settings()
            state_payload = pyjwt.decode(
                state_vals[0],
                settings.JWT_SECRET_KEY,
                algorithms=[settings.JWT_ALGORITHM],
            )
            nonce = str(state_payload.get("nonce") or "")
            if nonce:
                response.set_cookie(
                    key="mitra_oauth_nonce",
                    value=nonce,
                    httponly=True,
                    samesite="lax",
                    secure=settings.is_production,
                    max_age=900,
                    path="/",
                )
    return result


@router.post(
    "/google/callback",
    response_model=GoogleCallbackResponse,
    summary="Authenticate or register user or store customer via Google OAuth code",
)
async def google_callback(
    data: GoogleCallbackRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Exchanges Google OAuth code for user profile and signs in / registers owner or store customer."""
    service = AuthService(db)
    settings = get_settings()
    expected_nonce = request.cookies.get("mitra_oauth_nonce") or ""
    result = await service.google_callback(
        code=data.code,
        state=data.state,
        expected_nonce=expected_nonce,
    )
    response.delete_cookie(
        key="mitra_oauth_nonce",
        httponly=True,
        samesite="lax",
        secure=settings.is_production,
        path="/",
    )
    if result.access_token:
        _set_auth_cookie(response, result.access_token)
    return result
