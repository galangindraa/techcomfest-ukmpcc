import pytest
from httpx import AsyncClient
from app.config import Settings
from app.core.exceptions import (
    MITRAException,
    EntityNotFoundException,
    ValidationException,
    InsufficientStockException,
    DuplicateTransactionException,
)
from app.core.logging import RedactingFormatter
from app.database.base import utc_now, TimestampMixin, TenantMixin
import logging


def test_settings_initialization(settings: Settings):
    """Verifies that Pydantic Settings loads environment configuration properly."""
    assert settings.APP_NAME == "MITRA"
    assert settings.API_V1_PREFIX == "/api/v1"
    assert "mysql+asyncmy://" in settings.async_database_url
    assert "redis://" in settings.resolved_redis_url
    assert settings.DEFAULT_CURRENCY == "IDR"
    assert settings.DEFAULT_TIMEZONE == "Asia/Jakarta"


def test_log_sensitive_redaction():
    """Verifies that secrets, passwords, and tokens are redacted from logs."""
    formatter = RedactingFormatter(fmt="%(message)s")
    record = logging.LogRecord(
        name="test",
        level=logging.INFO,
        pathname="",
        lineno=0,
        msg='Connecting with password="secret_password_123" and api_key=xyz987654321',
        args=(),
        exc_info=None,
    )
    formatted = formatter.format(record)
    assert "secret_password_123" not in formatted
    assert "xyz987654321" not in formatted
    assert "***REDACTED***" in formatted


def test_custom_domain_exceptions():
    """Verifies domain exception properties and status codes."""
    exc1 = EntityNotFoundException("Product", 101)
    assert exc1.status_code == 404
    assert exc1.code == "ENTITY_NOT_FOUND"
    assert "101" in exc1.message

    exc2 = InsufficientStockException("Arabica Beans", requested_qty=10.0, available_qty=2.5)
    assert exc2.status_code == 400
    assert exc2.code == "INSUFFICIENT_STOCK"
    assert exc2.details["requested_qty"] == 10.0
    assert exc2.details["available_qty"] == 2.5

    exc3 = DuplicateTransactionException("TX-2026-0001")
    assert exc3.status_code == 409
    assert exc3.code == "DUPLICATE_TRANSACTION"


def test_database_base_mixins():
    """Verifies timestamp generation and mixin structure."""
    now = utc_now()
    assert now is not None
    assert hasattr(TimestampMixin, "created_at")
    assert hasattr(TimestampMixin, "updated_at")
    assert hasattr(TenantMixin, "tenant_id")


@pytest.mark.asyncio
async def test_root_endpoint(async_client: AsyncClient):
    """Tests GET / root welcome endpoint."""
    response = await async_client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "MITRA"
    assert data["status"] == "online"
    assert data["docs"] == "/docs"


@pytest.mark.asyncio
async def test_health_check_endpoint(async_client: AsyncClient):
    """Tests GET /api/v1/health endpoint."""
    response = await async_client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "MITRA"
    assert "timestamp" in data


@pytest.mark.asyncio
async def test_health_redis_endpoint(async_client: AsyncClient):
    """Tests GET /api/v1/health/redis endpoint."""
    response = await async_client.get("/api/v1/health/redis")
    assert response.status_code == 200
    data = response.json()
    assert data["component"] == "redis"
    assert "status" in data
    assert "connected" in data


@pytest.mark.asyncio
async def test_health_database_endpoint(async_client: AsyncClient):
    """Tests GET /api/v1/health/database endpoint returns valid component structure."""
    response = await async_client.get("/api/v1/health/database")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["component"] == "database"
    assert data["engine"] == "MySQL (asyncmy)"
    assert data["connected"] is True


@pytest.mark.asyncio
async def test_live_connections():
    """Directly tests database and redis helper functions."""
    from app.database.connection import test_db_connection
    from app.core.redis_client import test_redis_connection

    assert await test_db_connection() is True
    assert await test_redis_connection() is True


@pytest.mark.asyncio
async def test_exception_handler(async_client: AsyncClient):
    """Verifies that MITRAException is caught by FastAPI and converted into structured JSON."""
    from app.main import app

    @app.get("/test-exception")
    async def trigger_exception():
        raise ValidationException("Invalid payload provided", details={"field": "amount"})

    response = await async_client.get("/test-exception")
    assert response.status_code == 422
    data = response.json()
    assert "error" in data
    assert data["error"]["code"] == "VALIDATION_ERROR"
    assert data["error"]["message"] == "Invalid payload provided"
    assert data["error"]["details"]["field"] == "amount"
