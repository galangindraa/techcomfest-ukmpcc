from datetime import datetime, timezone
from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from app.config import get_settings
from app.database.connection import test_db_connection
from app.core.redis_client import test_redis_connection

router = APIRouter(prefix="/health", tags=["Health Check"])


@router.get("", summary="General Health Check")
async def health_check():
    """Returns general health and runtime status of the MITRA service."""
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "version": "1.0.0",
    }


@router.get("/database", summary="Database Health Check")
async def database_health():
    """Checks asynchronous MySQL database connectivity."""
    settings = get_settings()
    is_connected = await test_db_connection()
    status_str = "healthy" if is_connected else "degraded"
    http_status = status.HTTP_200_OK if is_connected else status.HTTP_503_SERVICE_UNAVAILABLE

    payload = {
        "status": status_str,
        "component": "database",
        "connected": is_connected,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    return JSONResponse(status_code=http_status, content=payload)


@router.get("/redis", summary="Redis Cache Health Check")
async def redis_health():
    """Checks local Redis cache connectivity."""
    is_connected = await test_redis_connection()
    status_str = "healthy" if is_connected else "degraded"
    # Redis is optional in Phase 1 as per spec, so return 200 with status info
    payload = {
        "status": status_str,
        "component": "redis",
        "connected": is_connected,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    return JSONResponse(status_code=status.HTTP_200_OK, content=payload)
