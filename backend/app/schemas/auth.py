import re
from datetime import datetime
from typing import Any, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator
from app.core.security import UserRole


class UserRegisterRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=255, description="Full name of user")
    email: EmailStr = Field(..., description="Unique email address")
    password: str = Field(..., min_length=6, max_length=128, description="Account password")
    phone_number: Optional[str] = Field(None, max_length=50, description="Phone / WhatsApp number")
    business_name: Optional[str] = Field(
        None,
        min_length=2,
        max_length=255,
        description="Optional initial business name to create immediately",
    )
    business_type: Optional[str] = Field(
        "coffee_shop",
        max_length=100,
        description="Type of business (e.g. coffee_shop, restaurant, retail)",
    )

    @model_validator(mode="before")
    @classmethod
    def handle_aliases(cls, data: Any) -> Any:
        if isinstance(data, dict):
            # Accept full_name as alias for name
            if not data.get("name") and data.get("full_name"):
                data["name"] = data["full_name"]
            # Accept phone as alias for phone_number
            if not data.get("phone_number") and data.get("phone"):
                data["phone_number"] = data["phone"]
        return data

    @model_validator(mode="after")
    def validate_name_required(self) -> "UserRegisterRequest":
        if not self.name or len(self.name.strip()) < 2:
            raise ValueError("Nama lengkap wajib diisi minimal 2 karakter.")
        return self


class UserLoginRequest(BaseModel):
    email: EmailStr = Field(..., description="User email")
    password: str = Field(..., description="User password")


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    email: str
    phone_number: Optional[str] = None
    is_active: bool
    is_email_verified: bool = False
    email_verified_at: Optional[datetime] = None
    is_superadmin: bool = False
    is_platform_owner: bool = False
    created_at: datetime


class TenantResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    business_name: str
    business_type: str
    owner_id: str
    business_address: Optional[str] = None
    logo_url: Optional[str] = None
    promo_banner_url: Optional[str] = None
    store_description: Optional[str] = None
    store_hours: Optional[str] = "07:00 - 22:00 WIB"
    store_accent_color: Optional[str] = "#dc2626"
    store_text_color: Optional[str] = "#0f172a"
    store_header_bg: Optional[str] = "#1c130e"
    store_page_bg: Optional[str] = "#f8fafc"
    store_layout: Optional[str] = "grid"
    store_fulfillment_method: Literal["TABLE_DELIVERY", "COUNTER_PICKUP"] = "COUNTER_PICKUP"
    store_whatsapp: Optional[str] = None
    store_tables: Optional[str] = None
    og_title: Optional[str] = None
    og_description: Optional[str] = None
    og_image_url: Optional[str] = None
    timezone: str = "Asia/Jakarta"
    currency: str = "IDR"
    subscription_plan: str = "standard"
    has_active_subscription: bool = False
    is_active: bool
    role: Optional[str] = None
    assigned_branch_id: Optional[str] = None
    assigned_branch_name: Optional[str] = None


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse
    tenants: List[TenantResponse] = []
    active_tenant_id: Optional[str] = None
    verification_sent: bool = False
    dev_verification_link: Optional[str] = None
    dev_otp_code: Optional[str] = None


class ResendVerificationRequest(BaseModel):
    email: EmailStr = Field(..., description="Registered email address")


class VerifyEmailRequest(BaseModel):
    token: Optional[str] = Field(None, description="Verification token from email link")
    email: Optional[EmailStr] = Field(None, description="Email when verifying with OTP code")
    otp_code: Optional[str] = Field(None, min_length=6, max_length=6, description="6-digit OTP code")

    @model_validator(mode="after")
    def validate_token_or_otp(self) -> "VerifyEmailRequest":
        if not self.token and not (self.email and self.otp_code):
            raise ValueError("Sertakan token verifikasi atau kombinasi email dan kode OTP.")
        return self


class ForgotPasswordRequest(BaseModel):
    email: EmailStr = Field(..., description="Registered account email")


class ResetPasswordRequest(BaseModel):
    token: Optional[str] = Field(None, description="Reset token from email link")
    email: Optional[EmailStr] = Field(None, description="Email when resetting with OTP code")
    otp_code: Optional[str] = Field(None, min_length=6, max_length=6, description="6-digit OTP code")
    new_password: str = Field(..., min_length=8, max_length=128, description="New strong password")

    @field_validator("new_password")
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        if not re.search(r"[A-Z]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu huruf kapital (A-Z).")
        if not re.search(r"[a-z]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu huruf kecil (a-z).")
        if not re.search(r"[0-9]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu angka (0-9).")
        if not re.search(r"[^A-Za-z0-9]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu simbol khusus.")
        return v

    @model_validator(mode="after")
    def validate_token_or_otp(self) -> "ResetPasswordRequest":
        if not self.token and not (self.email and self.otp_code):
            raise ValueError("Sertakan token reset atau kombinasi email dan kode OTP.")
        return self


class AuthActionResponse(BaseModel):
    status: str = "ok"
    message: str
    email_sent: bool = False
    dev_link: Optional[str] = None
    dev_otp_code: Optional[str] = None


class GoogleAuthUrlResponse(BaseModel):
    configured: bool
    auth_url: Optional[str] = None
    redirect_uri: str
    message: Optional[str] = None


class GoogleCallbackRequest(BaseModel):
    code: str = Field(..., min_length=1, description="Authorization code from Google OAuth")
    state: Optional[str] = Field(None, description="Signed OAuth state token")


class GoogleCallbackResponse(BaseModel):
    auth_scope: Literal["owner", "store_customer"] = "owner"
    # Owner fields
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None
    token_type: str = "bearer"
    expires_in: Optional[int] = None
    user: Optional[UserResponse] = None
    tenants: List[TenantResponse] = []
    active_tenant_id: Optional[str] = None
    # Store customer fields
    business_slug: Optional[str] = None
    requires_phone_verification: bool = False
    google_signup_token: Optional[str] = None
    google_profile: Optional[dict] = None
    customer: Optional[dict] = None
    customer_token: Optional[str] = None
    vouchers: List[dict] = []


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., description="Valid refresh token")


class RefreshTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserProfileResponse(BaseModel):
    user: UserResponse
    tenants: List[TenantResponse] = []


class UpdateProfileRequest(BaseModel):
    phone_number: Optional[str] = Field(None, min_length=8, max_length=30)
    name: Optional[str] = Field(None, min_length=2, max_length=255)


class CreateTenantRequest(BaseModel):
    business_name: str = Field(..., min_length=2, max_length=255)
    business_type: str = Field("coffee_shop", max_length=100)
    business_address: Optional[str] = None
    timezone: str = Field("Asia/Jakarta", max_length=50)
    currency: str = Field("IDR", max_length=10)


class UpdateTenantRequest(BaseModel):
    business_name: Optional[str] = Field(None, min_length=2, max_length=255)
    business_type: Optional[str] = None
    business_address: Optional[str] = None
    logo_url: Optional[str] = None
    promo_banner_url: Optional[str] = None
    timezone: Optional[str] = None
    currency: Optional[str] = None
    store_description: Optional[str] = None
    store_hours: Optional[str] = Field(None, max_length=100)
    store_accent_color: Optional[str] = Field(None, max_length=20)
    store_text_color: Optional[str] = Field(None, max_length=20)
    store_header_bg: Optional[str] = Field(None, max_length=50)
    store_page_bg: Optional[str] = Field(None, max_length=50)
    store_layout: Optional[str] = Field(None, max_length=50)
    store_fulfillment_method: Optional[Literal["TABLE_DELIVERY", "COUNTER_PICKUP"]] = None
    store_whatsapp: Optional[str] = Field(None, max_length=50)
    store_tables: Optional[str] = None
    og_title: Optional[str] = Field(None, max_length=160)
    og_description: Optional[str] = Field(None, max_length=500)
    og_image_url: Optional[str] = Field(None, max_length=500)


class AddTenantMemberRequest(BaseModel):
    email: EmailStr = Field(..., description="Email karyawan yang ditambahkan ke toko")
    role: UserRole = Field(UserRole.CASHIER, description="Peran di dalam toko")
    branch_id: Optional[str] = Field(None, description="ID cabang penempatan karyawan (kosong = semua cabang)")
    full_name: Optional[str] = Field(
        None,
        min_length=2,
        max_length=255,
        description="Nama lengkap karyawan (wajib jika akun email belum terdaftar)",
    )
    password: Optional[str] = Field(
        None,
        min_length=6,
        max_length=128,
        description="Kata sandi awal karyawan (wajib jika akun email belum terdaftar)",
    )

    @model_validator(mode="before")
    @classmethod
    def normalize_optional_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if not data.get("full_name") and data.get("name"):
                data["full_name"] = data["name"]
            for field_name in ("full_name", "password", "branch_id"):
                val = data.get(field_name)
                if isinstance(val, str) and not val.strip():
                    data[field_name] = None
        return data


class UpdateTenantMemberRequest(BaseModel):
    role: Optional[UserRole] = Field(None, description="Updated role within the business")
    branch_id: Optional[str] = Field(None, description="Assigned branch ID (empty or null = all branches)")


class TenantMemberResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    user_id: str
    role: str
    branch_id: Optional[str] = None
    branch_name: Optional[str] = None
    created_at: datetime
    user_name: Optional[str] = None
    user_email: Optional[str] = None


class CreateTenantInvitationRequest(BaseModel):
    email: EmailStr = Field(..., description="Email target karyawan (misal Gmail)")
    full_name: Optional[str] = Field(
        None,
        min_length=2,
        max_length=255,
        description="Nama lengkap karyawan (opsional, bisa diubah karyawan saat mendaftar)",
    )
    role: UserRole = Field(UserRole.CASHIER, description="Jabatan karyawan di toko")
    branch_id: Optional[str] = Field(
        None,
        description="ID cabang penempatan karyawan (kosong = semua cabang)",
    )

    @model_validator(mode="before")
    @classmethod
    def normalize_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if not data.get("full_name") and data.get("name"):
                data["full_name"] = data["name"]
            for field_name in ("full_name", "branch_id"):
                val = data.get(field_name)
                if isinstance(val, str) and not val.strip():
                    data[field_name] = None
        return data


class TenantInvitationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    email: str
    full_name: Optional[str] = None
    role: str
    branch_id: Optional[str] = None
    branch_name: Optional[str] = None
    status: str
    invited_by_name: Optional[str] = None
    expires_at: datetime
    created_at: datetime
    email_sent: bool = False
    invite_url: Optional[str] = None


class PublicInvitationInfoResponse(BaseModel):
    valid: bool
    status: str
    email: str
    full_name: Optional[str] = None
    role: str
    tenant_id: str
    tenant_name: str
    tenant_logo_url: Optional[str] = None
    branch_name: Optional[str] = None
    invited_by_name: Optional[str] = None
    expires_at: datetime
    has_existing_account: bool = False


class AcceptInvitationRequest(BaseModel):
    full_name: Optional[str] = Field(
        None,
        min_length=2,
        max_length=255,
        description="Nama lengkap karyawan (wajib jika belum punya akun MITRA)",
    )
    password: str = Field(
        ...,
        min_length=6,
        max_length=128,
        description="Kata sandi baru (akun baru) atau kata sandi akun MITRA yang sudah ada",
    )

    @model_validator(mode="before")
    @classmethod
    def normalize_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if not data.get("full_name") and data.get("name"):
                data["full_name"] = data["name"]
            val = data.get("full_name")
            if isinstance(val, str) and not val.strip():
                data["full_name"] = None
        return data
