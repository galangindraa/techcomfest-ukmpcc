import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.core.logging import logger
from app.core.exceptions import MITRAException
from app.core.rate_limit import RateLimitMiddleware
from app.database.connection import close_db_connection, test_db_connection
from app.core.redis_client import close_redis_connection, test_redis_connection
from app.api.v1.router import api_v1_router


def _validate_production_secrets(settings) -> None:
    """Fails closed if production starts with weak or placeholder security secrets."""
    if not settings.is_production:
        return
    if (
        not settings.JWT_SECRET_KEY
        or settings.JWT_SECRET_KEY == "change_me_jwt_secret_key_at_least_32_chars"
        or len(settings.JWT_SECRET_KEY) < 32
    ):
        raise RuntimeError("Insecure JWT_SECRET_KEY configured for production.")
    if (
        not settings.SECRET_KEY
        or settings.SECRET_KEY == "change_me_super_secret_key_mitra_ai_32bytes"
        or len(settings.SECRET_KEY) < 32
    ):
        raise RuntimeError("Insecure SECRET_KEY configured for production.")
    if len((settings.MIDTRANS_CREDENTIAL_ENCRYPTION_KEY or "").strip()) < 32:
        raise RuntimeError("MIDTRANS_CREDENTIAL_ENCRYPTION_KEY must be >= 32 characters in production.")
    if not (settings.WHATSAPP_APP_SECRET or settings.WAHA_API_KEY):
        raise RuntimeError("WHATSAPP_APP_SECRET or WAHA_API_KEY must be configured in production.")


def _sync_mysql_security_columns(sync_conn) -> None:
    """Idempotently aligns new security columns/constraints when running on existing MySQL DBs."""
    from sqlalchemy import text

    if sync_conn.dialect.name != "mysql":
        return

    col_checks = [
        ("users", "token_version", "ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 1"),
        ("users", "is_superadmin", "ALTER TABLE users ADD COLUMN is_superadmin TINYINT(1) NOT NULL DEFAULT 0"),
        ("transactions", "branch_id", "ALTER TABLE transactions ADD COLUMN branch_id VARCHAR(36) NULL"),
        ("attendances", "branch_id", "ALTER TABLE attendances ADD COLUMN branch_id VARCHAR(36) NULL"),
        ("customer_orders", "branch_id", "ALTER TABLE customer_orders ADD COLUMN branch_id VARCHAR(36) NULL"),
        ("inventory_movements", "branch_id", "ALTER TABLE inventory_movements ADD COLUMN branch_id VARCHAR(36) NULL"),
        ("branches", "is_main", "ALTER TABLE branches ADD COLUMN is_main TINYINT(1) NOT NULL DEFAULT 0"),
        ("tenant_members", "branch_id", "ALTER TABLE tenant_members ADD COLUMN branch_id VARCHAR(36) NULL"),
        (
            "store_customers",
            "is_email_verified",
            "ALTER TABLE store_customers ADD COLUMN is_email_verified TINYINT(1) NOT NULL DEFAULT 0",
        ),
        (
            "store_customer_otps",
            "failed_attempts",
            "ALTER TABLE store_customer_otps ADD COLUMN failed_attempts INT NOT NULL DEFAULT 0",
        ),
        (
            "auth_verification_tokens",
            "failed_attempts",
            "ALTER TABLE auth_verification_tokens ADD COLUMN failed_attempts INT NOT NULL DEFAULT 0",
        ),
        (
            "customer_orders",
            "points_redeemed",
            "ALTER TABLE customer_orders ADD COLUMN points_redeemed INT NOT NULL DEFAULT 0",
        ),
        (
            "customer_orders",
            "points_discount",
            "ALTER TABLE customer_orders ADD COLUMN points_discount DECIMAL(15, 2) NOT NULL DEFAULT 0.00",
        ),
        ("tenants", "promo_banner_url", "ALTER TABLE tenants ADD COLUMN promo_banner_url VARCHAR(500) NULL"),
        ("tenants", "store_tables", "ALTER TABLE tenants ADD COLUMN store_tables TEXT NULL"),
        ("tenants", "og_title", "ALTER TABLE tenants ADD COLUMN og_title VARCHAR(160) NULL"),
        ("tenants", "og_description", "ALTER TABLE tenants ADD COLUMN og_description TEXT NULL"),
        ("tenants", "og_image_url", "ALTER TABLE tenants ADD COLUMN og_image_url VARCHAR(500) NULL"),
        ("customer_orders", "delivery_address", "ALTER TABLE customer_orders ADD COLUMN delivery_address TEXT NULL"),
        ("customer_orders", "delivery_area_id", "ALTER TABLE customer_orders ADD COLUMN delivery_area_id VARCHAR(120) NULL"),
        ("customer_orders", "delivery_postal_code", "ALTER TABLE customer_orders ADD COLUMN delivery_postal_code VARCHAR(20) NULL"),
        ("customer_orders", "delivery_latitude", "ALTER TABLE customer_orders ADD COLUMN delivery_latitude DOUBLE NULL"),
        ("customer_orders", "delivery_longitude", "ALTER TABLE customer_orders ADD COLUMN delivery_longitude DOUBLE NULL"),
        ("customer_orders", "delivery_note", "ALTER TABLE customer_orders ADD COLUMN delivery_note TEXT NULL"),
        ("customer_orders", "courier_company", "ALTER TABLE customer_orders ADD COLUMN courier_company VARCHAR(60) NULL"),
        ("customer_orders", "courier_type", "ALTER TABLE customer_orders ADD COLUMN courier_type VARCHAR(60) NULL"),
        ("customer_orders", "courier_service_name", "ALTER TABLE customer_orders ADD COLUMN courier_service_name VARCHAR(120) NULL"),
        ("customer_orders", "shipping_fee", "ALTER TABLE customer_orders ADD COLUMN shipping_fee DECIMAL(15, 2) NOT NULL DEFAULT 0.00"),
        ("customer_orders", "biteship_order_id", "ALTER TABLE customer_orders ADD COLUMN biteship_order_id VARCHAR(120) NULL"),
        ("customer_orders", "biteship_tracking_id", "ALTER TABLE customer_orders ADD COLUMN biteship_tracking_id VARCHAR(120) NULL"),
        ("customer_orders", "biteship_waybill_id", "ALTER TABLE customer_orders ADD COLUMN biteship_waybill_id VARCHAR(120) NULL"),
        ("customer_orders", "delivery_status", "ALTER TABLE customer_orders ADD COLUMN delivery_status VARCHAR(50) NULL"),
        ("customer_orders", "driver_name", "ALTER TABLE customer_orders ADD COLUMN driver_name VARCHAR(150) NULL"),
        ("customer_orders", "driver_phone", "ALTER TABLE customer_orders ADD COLUMN driver_phone VARCHAR(50) NULL"),
        ("customer_orders", "tracking_url", "ALTER TABLE customer_orders ADD COLUMN tracking_url VARCHAR(500) NULL"),
        ("customer_orders", "split_code", "ALTER TABLE customer_orders ADD COLUMN split_code VARCHAR(24) NULL"),
        ("customer_orders", "split_mode", "ALTER TABLE customer_orders ADD COLUMN split_mode VARCHAR(20) NULL"),
        ("products", "is_delivery_available", "ALTER TABLE products ADD COLUMN is_delivery_available TINYINT(1) NOT NULL DEFAULT 1"),
        ("store_customers", "saved_address", "ALTER TABLE store_customers ADD COLUMN saved_address TEXT NULL"),
        ("store_customers", "saved_area_id", "ALTER TABLE store_customers ADD COLUMN saved_area_id VARCHAR(120) NULL"),
        ("store_customers", "saved_postal_code", "ALTER TABLE store_customers ADD COLUMN saved_postal_code VARCHAR(20) NULL"),
        ("store_customers", "saved_latitude", "ALTER TABLE store_customers ADD COLUMN saved_latitude DOUBLE NULL"),
        ("store_customers", "saved_longitude", "ALTER TABLE store_customers ADD COLUMN saved_longitude DOUBLE NULL"),
        ("store_customers", "saved_delivery_note", "ALTER TABLE store_customers ADD COLUMN saved_delivery_note VARCHAR(500) NULL"),
    ]
    for table_name, col_name, ddl in col_checks:
        exists = sync_conn.execute(
            text(
                "SELECT 1 FROM information_schema.columns "
                "WHERE table_schema = DATABASE() AND table_name = :tbl AND column_name = :col LIMIT 1"
            ),
            {"tbl": table_name, "col": col_name},
        ).first()
        if not exists:
            sync_conn.execute(text(ddl))

    otp_len = sync_conn.execute(
        text(
            "SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.columns "
            "WHERE table_schema = DATABASE() AND table_name = 'auth_verification_tokens' AND column_name = 'otp_code'"
        )
    ).scalar()
    if otp_len is not None and int(otp_len) < 128:
        sync_conn.execute(
            text("ALTER TABLE auth_verification_tokens MODIFY COLUMN otp_code VARCHAR(128) NOT NULL")
        )


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan context manager for startup and shutdown routines."""
    settings = get_settings()
    _validate_production_secrets(settings)
    logger.info(f"Starting {settings.APP_NAME} in '{settings.APP_ENV}' mode...")

    # Ensure required storage directories exist
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    os.makedirs(settings.REPORT_DIR, exist_ok=True)

    if not settings.is_serverless or os.environ.get("AUTO_SYNC_SCHEMA", "").lower() == "true":
        # Verify initial database connectivity (non-fatal during cold start)
        db_ok = await test_db_connection()
        if db_ok:
            logger.info("Database connected successfully.")
            try:
                from app.database.connection import get_engine
                from app.database.base import Base
                import app.models  # ensure models are registered
                async with get_engine().begin() as conn:
                    await conn.run_sync(Base.metadata.create_all)
                    await conn.run_sync(_sync_mysql_security_columns)
                logger.info("Database schemas verified and synchronized.")
            except Exception as exc:
                logger.warning(f"Could not auto-sync schema: {exc}")
        else:
            logger.warning("Could not connect to MySQL on startup.")

        # Verify Redis connectivity
        redis_ok = await test_redis_connection()
        if redis_ok:
            logger.info(f"Redis connected successfully: {settings.REDIS_HOST}:{settings.REDIS_PORT}")
        else:
            logger.info(f"Redis is inactive or unreachable at {settings.REDIS_HOST}:{settings.REDIS_PORT} (optional in Phase 1).")

    yield

    # Teardown connection pools cleanly
    logger.info("Initiating graceful shutdown...")
    await close_db_connection()
    await close_redis_connection()
    logger.info(f"{settings.APP_NAME} shutdown complete.")


def create_application() -> FastAPI:
    """Factory function to instantiate and configure the FastAPI application."""
    settings = get_settings()

    app = FastAPI(
        title=settings.APP_NAME,
        description=(
            "MITRA (Multi-Agent Business Operator) API — "
            "AI-powered multi-agent business operating system for MSMEs / UMKM."
        ),
        version="1.0.0",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
        lifespan=lifespan,
    )

    # CORS configuration (explicit origin whitelist, never wildcard with credentials)
    allowed_origins = {
        o.strip().rstrip("/")
        for o in (settings.CORS_ORIGINS or "").split(",")
        if o.strip()
    }
    if settings.FRONTEND_URL:
        allowed_origins.add(settings.FRONTEND_URL.strip().rstrip("/"))
    if not settings.is_production:
        allowed_origins.update({
            "http://localhost:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3001",
        })

    app.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(allowed_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Tenant-ID", "X-Branch-ID", "X-Requested-With", "X-KDS-Token"],
    )
    app.add_middleware(RateLimitMiddleware)

    # Custom exception handler for MITRA domain exceptions
    @app.exception_handler(MITRAException)
    async def mitra_exception_handler(request: Request, exc: MITRAException):
        logger.warning(f"Domain exception on {request.method} {request.url.path}: {exc.code} - {exc.message}")
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                }
            },
        )

    # Global unhandled exception handler
    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        logger.error(f"Unhandled error on {request.method} {request.url.path}: {exc}", exc_info=True)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected internal server error occurred.",
                    "details": str(exc) if settings.DEBUG else None,
                }
            },
        )

    # Root endpoint
    @app.get("/", tags=["Root"])
    async def root():
        return {
            "name": settings.APP_NAME,
            "version": "1.0.0",
            "status": "online",
            "docs": None if settings.is_production else "/docs",
            "api": settings.API_V1_PREFIX,
        }

    # Mount API v1 router
    app.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)

    # Mount only public static asset subdirectories (keep storage/receipts and storage/reports private)
    from fastapi.staticfiles import StaticFiles
    os.makedirs(settings.resolved_logos_dir, exist_ok=True)
    os.makedirs(settings.resolved_products_dir, exist_ok=True)
    app.mount("/storage/logos", StaticFiles(directory=settings.resolved_logos_dir), name="storage_logos")
    app.mount("/storage/products", StaticFiles(directory=settings.resolved_products_dir), name="storage_products")

    return app


app = create_application()
