import uuid
import pytest
from httpx import AsyncClient
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    decode_token,
    create_refresh_token,
)
from app.core.exceptions import AuthenticationException


def test_password_hashing():
    """Verifies that bcrypt hashing generates secure hashes and verifies correctly."""
    pwd = "KopiEnak123!"
    hashed = hash_password(pwd)
    assert hashed != pwd
    assert verify_password(pwd, hashed) is True
    assert verify_password("WrongPassword!", hashed) is False


def test_jwt_token_flow():
    """Verifies JWT generation and decoding."""
    payload = {"sub": "user-uuid-123", "email": "owner@kopijaya.com"}
    token = create_access_token(payload)
    decoded = decode_token(token)
    assert decoded["sub"] == "user-uuid-123"
    assert decoded["email"] == "owner@kopijaya.com"
    assert decoded["type"] == "access"

    refresh = create_refresh_token(payload)
    decoded_refresh = decode_token(refresh)
    assert decoded_refresh["type"] == "refresh"


@pytest.mark.asyncio
async def test_register_and_login_flow(async_client: AsyncClient):
    """Tests user registration with an initial business tenant, then logs in."""
    unique_suffix = uuid.uuid4().hex[:8]
    email = f"budi_{unique_suffix}@mitra.id"
    phone = f"0812{unique_suffix[:8]}"
    register_payload = {
        "name": "Budi Santoso",
        "email": email,
        "password": "Password123!",
        "phone_number": phone,
        "business_name": "Kopi Senja Utama",
        "business_type": "coffee_shop",
    }

    # 1. Register
    response = await async_client.post("/api/v1/auth/register", json=register_payload)
    assert response.status_code == 201
    data = response.json()
    assert "access_token" in data
    assert "refresh_token" in data
    assert data["user"]["email"] == email
    assert len(data["tenants"]) == 1
    assert data["tenants"][0]["business_name"] == "Kopi Senja Utama"
    assert data["tenants"][0]["role"] == "OWNER"

    # 2. Duplicate registration should fail with 422
    dup_res = await async_client.post("/api/v1/auth/register", json=register_payload)
    assert dup_res.status_code == 422
    assert "already registered" in dup_res.json()["error"]["message"]

    # 3. Login with correct password
    login_res = await async_client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert login_res.status_code == 200
    login_data = login_res.json()
    assert "access_token" in login_data
    access_token = login_data["access_token"]
    refresh_token = login_data["refresh_token"]

    # 4. Login with wrong password
    bad_login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # 5. Get current profile (/auth/me) with Bearer token
    me_res = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert me_res.status_code == 200
    me_data = me_res.json()
    assert me_data["user"]["name"] == "Budi Santoso"
    assert len(me_data["tenants"]) == 1
    assert me_data["tenants"][0]["role"] == "OWNER"

    # 6. Refresh token
    refresh_res = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert refresh_res.status_code == 200
    assert "access_token" in refresh_res.json()

    # 7. Logout
    logout_res = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert logout_res.status_code == 200


@pytest.mark.asyncio
async def test_email_verification_and_forgot_reset_password_flow(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    """Tests email verification (OTP/link) and forgot/reset password flow end-to-end."""
    async def _mock_send_email(*args, **kwargs):
        return False

    monkeypatch.setattr(
        "app.services.email_service.EmailService.send_email",
        _mock_send_email,
    )
    unique_suffix = uuid.uuid4().hex[:8]
    email = f"verif_{unique_suffix}@mitra.id"
    register_payload = {
        "name": "Sari Pemilik",
        "email": email,
        "password": "Password123!",
        "business_name": f"Kopi Verif {unique_suffix}",
    }

    # 1. Register creates unverified user and dev preview token/OTP (since SMTP is unset)
    reg_res = await async_client.post("/api/v1/auth/register", json=register_payload)
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["user"]["is_email_verified"] is False
    assert reg_data["verification_sent"] is True
    otp_code = reg_data.get("dev_otp_code")
    assert otp_code and len(otp_code) == 6

    # 2. Wrong OTP fails verification
    bad_verif = await async_client.post(
        "/api/v1/auth/verify-email",
        json={"email": email, "otp_code": "000000" if otp_code != "000000" else "999999"},
    )
    assert bad_verif.status_code == 422

    # 3. Correct OTP verifies email
    verif_res = await async_client.post(
        "/api/v1/auth/verify-email",
        json={"email": email, "otp_code": otp_code},
    )
    assert verif_res.status_code == 200

    # Reusing same OTP fails
    reuse_verif = await async_client.post(
        "/api/v1/auth/verify-email",
        json={"email": email, "otp_code": otp_code},
    )
    assert reuse_verif.status_code == 422

    # 4. Login confirms is_email_verified == True
    login_res = await async_client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["is_email_verified"] is True

    # 5. Forgot password generates reset token & OTP
    forgot_res = await async_client.post(
        "/api/v1/auth/forgot-password",
        json={"email": email},
    )
    assert forgot_res.status_code == 200
    reset_otp = forgot_res.json().get("dev_otp_code")
    assert reset_otp and len(reset_otp) == 6

    # 6. Weak password rejected (422)
    weak_reset = await async_client.post(
        "/api/v1/auth/reset-password",
        json={"email": email, "otp_code": reset_otp, "new_password": "weak"},
    )
    assert weak_reset.status_code == 422

    # 7. Strong password reset succeeds (200)
    reset_res = await async_client.post(
        "/api/v1/auth/reset-password",
        json={"email": email, "otp_code": reset_otp, "new_password": "NewPassword456!"},
    )
    assert reset_res.status_code == 200

    # 8. Old password fails, new password works, and reset OTP cannot be reused
    old_login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert old_login.status_code == 401

    new_login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "NewPassword456!"},
    )
    assert new_login.status_code == 200

    reuse_reset = await async_client.post(
        "/api/v1/auth/reset-password",
        json={"email": email, "otp_code": reset_otp, "new_password": "AnotherPassword789!"},
    )
    assert reuse_reset.status_code == 422


@pytest.mark.asyncio
async def test_google_oauth_url_and_callback_flow(
    async_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
):
    """Tests Google OAuth URL generation and new/existing user login callback."""
    from urllib.parse import parse_qs, urlparse
    from app.config import get_settings
    from app.services.auth_service import AuthService

    settings = get_settings()
    orig_id = settings.GOOGLE_CLIENT_ID
    orig_secret = settings.GOOGLE_CLIENT_SECRET

    try:
        # 1. Unconfigured returns configured=False cleanly
        settings.GOOGLE_CLIENT_ID = ""
        settings.GOOGLE_CLIENT_SECRET = ""
        unconf_res = await async_client.get("/api/v1/auth/google/url?mode=login")
        assert unconf_res.status_code == 200
        assert unconf_res.json()["configured"] is False
        assert unconf_res.json()["auth_url"] is None

        # 2. Configured returns valid Google OAuth URL with signed state
        settings.GOOGLE_CLIENT_ID = "test-google-client-id"
        settings.GOOGLE_CLIENT_SECRET = "test-google-client-secret"

        url_res = await async_client.get(
            "/api/v1/auth/google/url",
            params={"mode": "register", "business_name": "Kopi Awan"},
        )
        assert url_res.status_code == 200
        url_data = url_res.json()
        assert url_data["configured"] is True
        parsed = urlparse(url_data["auth_url"])
        assert parsed.netloc == "accounts.google.com"
        state = parse_qs(parsed.query)["state"][0]

        # 3. Invalid state fails cleanly (401)
        bad_cb = await async_client.post(
            "/api/v1/auth/google/callback",
            json={"code": "dummy-code", "state": "invalid.jwt.state"},
        )
        assert bad_cb.status_code == 401

        # 4. Valid code exchanges mocked Google userinfo -> registers verified user & tenant
        unique_email = f"google_{uuid.uuid4().hex[:8]}@gmail.com"

        async def fake_fetch_userinfo(self, code: str):
            assert code == "auth-code-123"
            return {
                "sub": "google-sub-12345",
                "email": unique_email,
                "email_verified": True,
                "name": "Galang Google",
            }

        monkeypatch.setattr(AuthService, "_fetch_google_userinfo", fake_fetch_userinfo)

        reg_cb = await async_client.post(
            "/api/v1/auth/google/callback",
            json={"code": "auth-code-123", "state": state},
        )
        assert reg_cb.status_code == 200
        reg_data = reg_cb.json()
        assert reg_data["user"]["email"] == unique_email
        assert reg_data["user"]["is_email_verified"] is True
        assert len(reg_data["tenants"]) == 1
        assert reg_data["tenants"][0]["business_name"] == "Kopi Awan"
        assert reg_data["tenants"][0]["role"] == "OWNER"

        # 5. Subsequent login with same Google email reuses existing user and tenant
        login_url_res = await async_client.get("/api/v1/auth/google/url?mode=login")
        login_state = parse_qs(urlparse(login_url_res.json()["auth_url"]).query)["state"][0]

        login_cb = await async_client.post(
            "/api/v1/auth/google/callback",
            json={"code": "auth-code-123", "state": login_state},
        )
        assert login_cb.status_code == 200
        login_data = login_cb.json()
        assert login_data["user"]["id"] == reg_data["user"]["id"]
        assert len(login_data["tenants"]) == 1
    finally:
        settings.GOOGLE_CLIENT_ID = orig_id
        settings.GOOGLE_CLIENT_SECRET = orig_secret
