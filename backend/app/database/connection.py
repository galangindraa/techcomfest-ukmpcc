import ssl
from typing import Optional
from urllib.parse import urlsplit
from sqlalchemy import text
from sqlalchemy.pool import NullPool
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from app.config import get_settings
from app.core.logging import logger

_engine: Optional[AsyncEngine] = None
_session_factory: Optional[async_sessionmaker[AsyncSession]] = None


def _build_connect_args(settings) -> dict:
    args: dict = {"connect_timeout": 20}
    if not settings.use_db_ssl:
        return args
    ca_path = (settings.DB_SSL_CA or "").strip()
    ca_pem = (settings.DB_SSL_CA_PEM or "").replace("\\n", "\n").strip()
    if ca_path:
        ssl_ctx = ssl.create_default_context(cafile=ca_path)
    elif ca_pem:
        ssl_ctx = ssl.create_default_context(cadata=ca_pem)
    else:
        ssl_ctx = ssl.create_default_context()
    if not settings.verify_db_ssl_cert:
        ssl_ctx.check_hostname = False
        ssl_ctx.verify_mode = ssl.CERT_NONE
    args["ssl"] = ssl_ctx
    return args


def get_engine() -> AsyncEngine:
    """Returns or creates the asynchronous SQLAlchemy engine."""
    global _engine
    if _engine is None:
        settings = get_settings()
        parsed = urlsplit(settings.async_database_url)
        display_target = f"{parsed.hostname or settings.DB_HOST}:{parsed.port or settings.DB_PORT}{(parsed.path or '/' + settings.DB_NAME)}"
        logger.info(
            f"Initializing MySQL async engine: {display_target} (ssl={settings.use_db_ssl}, verify={settings.verify_db_ssl_cert})"
        )
        engine_kwargs: dict = {
            "echo": settings.DEBUG and not settings.is_production,
            "pool_pre_ping": True,
            "connect_args": _build_connect_args(settings),
        }
        if settings.is_serverless:
            engine_kwargs["poolclass"] = NullPool
        else:
            engine_kwargs["pool_recycle"] = 3600
            engine_kwargs["pool_size"] = 10
            engine_kwargs["max_overflow"] = 20

        _engine = create_async_engine(
            settings.async_database_url,
            **engine_kwargs,
        )
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """Returns or creates the async sessionmaker."""
    global _session_factory
    if _session_factory is None:
        engine = get_engine()
        _session_factory = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
    return _session_factory


async def test_db_connection() -> bool:
    """Tests the MySQL connection by executing a simple SELECT 1 query."""
    try:
        engine = get_engine()
        async with engine.connect() as conn:
            result = await conn.execute(text("SELECT 1"))
            scalar = result.scalar()
            return scalar == 1
    except Exception as exc:
        logger.warning(f"Database connection check failed: {exc}")
        return False


async def close_db_connection() -> None:
    """Disposes the engine connection pool cleanly on application shutdown."""
    global _engine, _session_factory
    if _engine is not None:
        logger.info("Closing MySQL async database engine pool.")
        await _engine.dispose()
        _engine = None
        _session_factory = None
