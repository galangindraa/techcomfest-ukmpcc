import os
from functools import lru_cache
from pathlib import Path
from typing import Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(BASE_DIR.parent / ".env"), str(BASE_DIR / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    APP_NAME: str = "MITRA"
    APP_ENV: str = "development"
    DEBUG: bool = False
    SECRET_KEY: str = "change_me_super_secret_key_mitra_ai_32bytes"
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: str = ""

    # AI & Google Gemini
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"

    # Database
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_USER: str = "root"
    DB_PASSWORD: str = ""
    DB_NAME: str = "mitra_db"
    DATABASE_URL: Optional[str] = None
    DB_SSL: bool = False
    DB_SSL_VERIFY: Optional[bool] = None
    DB_SSL_CA: str = ""
    DB_SSL_CA_PEM: str = ""

    # Redis Cache & Background Tasks
    REDIS_HOST: str = "localhost"
    REDIS_PORT: int = 6379
    REDIS_PASSWORD: Optional[str] = None
    REDIS_URL: Optional[str] = None
    UPSTASH_REDIS_REST_URL: Optional[str] = None
    UPSTASH_REDIS_REST_TOKEN: Optional[str] = None

    # WhatsApp Integration (Supports WAHA and Meta Cloud API)
    WHATSAPP_PROVIDER: str = "waha"  # "waha" or "cloud_api"
    WAHA_BASE_URL: str = "http://localhost:3000"
    WAHA_SESSION: str = "default"
    WAHA_API_KEY: Optional[str] = None
    WHATSAPP_ACCESS_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_VERIFY_TOKEN: str = "mitra_whatsapp_verify_token"
    WHATSAPP_APP_SECRET: str = ""

    # Midtrans platform account and tenant credential encryption
    MIDTRANS_PLATFORM_MERCHANT_ID: str = ""
    MIDTRANS_PLATFORM_CLIENT_KEY: str = ""
    MIDTRANS_PLATFORM_SERVER_KEY: str = ""
    MIDTRANS_PLATFORM_ENVIRONMENT: str = "SANDBOX"
    MIDTRANS_CREDENTIAL_ENCRYPTION_KEY: str = ""

    # Biteship Delivery / Courier API
    BITESHIP_API_KEY: str = ""
    BITESHIP_BASE_URL: str = "https://api.biteship.com"

    # File Storage
    UPLOAD_DIR: str = "storage/receipts"
    REPORT_DIR: str = "storage/reports"
    FIVEMANAGE_API_KEY: str = ""
    FIVEMANAGE_UPLOAD_URL: str = "https://api.fivemanage.com/api/v3/file/base64"

    # Security & JWT
    JWT_SECRET_KEY: str = "change_me_jwt_secret_key_at_least_32_chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30     # 30 days
    SUPER_ADMIN_EMAILS: str = ""  # Comma-separated emails allowed to access /api/v1/admin/*

    @property
    def super_admin_email_set(self) -> set[str]:
        return {
            e.strip().lower()
            for e in (self.SUPER_ADMIN_EMAILS or "").split(",")
            if e.strip()
        }

    def is_superadmin_email(self, email: Optional[str]) -> bool:
        if not email:
            return False
        return email.strip().lower() in self.super_admin_email_set

    # Business Defaults
    DEFAULT_CURRENCY: str = "IDR"
    DEFAULT_TIMEZONE: str = "Asia/Jakarta"

    # Frontend & Email (SMTP)
    FRONTEND_URL: str = "http://localhost:3001"
    BACKEND_PUBLIC_URL: str = ""
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@mitra.id"
    SMTP_FROM_NAME: str = "MITRA POS"
    SMTP_USE_TLS: bool = True

    # Google OAuth 2.0
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:3001/auth/google/callback"

    @property
    def google_oauth_configured(self) -> bool:
        """Returns True when Google OAuth client credentials are configured."""
        return bool(self.GOOGLE_CLIENT_ID.strip() and self.GOOGLE_CLIENT_SECRET.strip())

    @property
    def resolved_backend_public_url(self) -> str:
        """Resolves the backend's public URL for inbound webhooks (WAHA/Midtrans)."""
        explicit = (self.BACKEND_PUBLIC_URL or "").strip().rstrip("/")
        if explicit:
            return explicit
        vercel_host = (
            os.environ.get("VERCEL_PROJECT_PRODUCTION_URL")
            or os.environ.get("VERCEL_URL")
            or ""
        ).strip().rstrip("/")
        if vercel_host:
            if vercel_host.startswith(("http://", "https://")):
                return vercel_host
            return f"https://{vercel_host}"
        return "http://host.docker.internal:8000"

    @property
    def resolved_google_redirect_uri(self) -> str:
        """Uses explicit GOOGLE_REDIRECT_URI, or derives from non-local FRONTEND_URL when left on localhost default."""
        explicit = (self.GOOGLE_REDIRECT_URI or "").strip()
        frontend = (self.FRONTEND_URL or "").strip().rstrip("/")
        is_explicit_local = (
            not explicit
            or explicit.startswith("http://localhost:")
            or explicit.startswith("http://127.0.0.1:")
        )
        is_frontend_public = bool(
            frontend
            and not frontend.startswith("http://localhost")
            and not frontend.startswith("http://127.0.0.1")
        )
        if is_explicit_local and is_frontend_public:
            return f"{frontend}/auth/google/callback"
        return explicit or "http://localhost:3001/auth/google/callback"

    @property
    def use_db_ssl(self) -> bool:
        """Returns True when MySQL SSL/TLS should be enabled (e.g. Aiven/TiDB/cloud MySQL)."""
        if self.DB_SSL or self.DB_SSL_CA.strip() or self.DB_SSL_CA_PEM.strip():
            return True
        if self.DATABASE_URL:
            query_keys = {k.lower(): v.lower() for k, v in parse_qsl(urlsplit(self.DATABASE_URL).query)}
            ssl_mode = query_keys.get("ssl-mode") or query_keys.get("ssl_mode") or query_keys.get("sslmode") or ""
            if ssl_mode and ssl_mode not in ("disabled", "disable", "false", "0", "none"):
                return True
            if query_keys.get("ssl") in ("true", "1", "required"):
                return True
        return False

    @property
    def verify_db_ssl_cert(self) -> bool:
        """Follows MySQL ssl-mode semantics: REQUIRED encrypts without CA verify; VERIFY_CA/VERIFY_IDENTITY or CA cert verifies."""
        if self.DB_SSL_VERIFY is not None:
            return self.DB_SSL_VERIFY
        if self.DB_SSL_CA.strip() or self.DB_SSL_CA_PEM.strip():
            return True
        if self.DATABASE_URL:
            query_keys = {k.lower(): v.lower() for k, v in parse_qsl(urlsplit(self.DATABASE_URL).query)}
            ssl_mode = query_keys.get("ssl-mode") or query_keys.get("ssl_mode") or query_keys.get("sslmode") or ""
            if ssl_mode == "required":
                return False
        return True

    @property
    def async_database_url(self) -> str:
        """Returns asynchronous SQLAlchemy database URL using asyncmy driver."""
        if self.DATABASE_URL:
            url = self.DATABASE_URL.strip()
            if url.startswith("mysql://"):
                url = url.replace("mysql://", "mysql+asyncmy://", 1)
            elif url.startswith("mysql+pymysql://"):
                url = url.replace("mysql+pymysql://", "mysql+asyncmy://", 1)
            # Strip query flags unsupported by asyncmy (SSL is passed via connect_args)
            parsed = urlsplit(url)
            if parsed.query:
                filtered_q = [
                    (k, v)
                    for k, v in parse_qsl(parsed.query, keep_blank_values=True)
                    if k.lower() not in {"ssl-mode", "ssl_mode", "sslmode", "ssl"}
                ]
                url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, urlencode(filtered_q), parsed.fragment))
            return url

        pwd_part = f":{self.DB_PASSWORD}" if self.DB_PASSWORD else ""
        return (
            f"mysql+asyncmy://{self.DB_USER}{pwd_part}@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
        )

    @property
    def sync_database_url(self) -> str:
        """Returns synchronous database URL (useful for Alembic if needed)."""
        async_url = self.async_database_url
        return async_url.replace("mysql+asyncmy://", "mysql+pymysql://", 1)

    @property
    def resolved_redis_url(self) -> str:
        """Returns standard redis connection URL."""
        if self.REDIS_URL:
            return self.REDIS_URL.strip()
        if self.REDIS_PASSWORD:
            return f"redis://:{self.REDIS_PASSWORD}@{self.REDIS_HOST}:{self.REDIS_PORT}/0"
        return f"redis://{self.REDIS_HOST}:{self.REDIS_PORT}/0"

    @property
    def upstash_rest_credentials(self) -> Optional[tuple[str, str]]:
        """Returns (rest_url, rest_token) for Upstash HTTPS REST when configured or derivable from an Upstash REDIS_URL."""
        rest_url = (self.UPSTASH_REDIS_REST_URL or "").strip().rstrip("/")
        rest_token = (self.UPSTASH_REDIS_REST_TOKEN or "").strip()
        if rest_url and rest_token:
            return (rest_url, rest_token)
        raw_url = (self.REDIS_URL or "").strip()
        if raw_url:
            from urllib.parse import urlparse

            parsed = urlparse(raw_url)
            host = (parsed.hostname or "").lower()
            if host.endswith(".upstash.io") and parsed.password:
                return (f"https://{host}", parsed.password)
        return None

    @property
    def has_redis_configured(self) -> bool:
        return bool(self.upstash_rest_credentials or (self.REDIS_URL or "").strip())

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.lower() in ("production", "prod")

    @property
    def is_serverless(self) -> bool:
        return bool(os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))

    @property
    def storage_root(self) -> str:
        return "/tmp/mitra_storage" if self.is_serverless else "storage"

    @property
    def resolved_logos_dir(self) -> str:
        return os.path.join(self.storage_root, "logos")

    @property
    def resolved_products_dir(self) -> str:
        return os.path.join(self.storage_root, "products")

    @model_validator(mode="after")
    def _adjust_serverless_storage_paths(self):
        if self.is_serverless:
            if not os.path.isabs(self.UPLOAD_DIR):
                self.UPLOAD_DIR = os.path.join(self.storage_root, "receipts")
            if not os.path.isabs(self.REPORT_DIR):
                self.REPORT_DIR = os.path.join(self.storage_root, "reports")
        return self


@lru_cache()
def get_settings() -> Settings:
    """Returns singleton cached instance of application settings."""
    return Settings()
