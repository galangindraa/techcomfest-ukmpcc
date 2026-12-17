import asyncio
import sys
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from app.main import app, _sync_mysql_security_columns
from app.config import get_settings
from app.database.base import Base
from app.database.connection import get_engine, close_db_connection
from app.core.redis_client import close_redis_connection
import app.models  # noqa: F401


class _SelectorLoopPolicy(asyncio.DefaultEventLoopPolicy):
    def new_event_loop(self) -> asyncio.AbstractEventLoop:
        return asyncio.SelectorEventLoop()


@pytest.fixture(scope="session")
def event_loop_policy():
    """Use SelectorEventLoop on Windows so asyncmy TLS socket upgrades do not fail on IOCP."""
    if sys.platform == "win32":
        return _SelectorLoopPolicy()
    return asyncio.DefaultEventLoopPolicy()


@pytest.fixture(scope="session")
def settings():
    """Provides application settings for test suite."""
    return get_settings()


@pytest_asyncio.fixture(scope="session", autouse=True)
async def _prepare_and_cleanup_connections():
    """Ensures DB schema is synced once per test session and disposes pools cleanly on exit."""
    try:
        async with get_engine().begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
            await conn.run_sync(_sync_mysql_security_columns)
    except Exception:
        pass
    yield
    await close_db_connection()
    await close_redis_connection()


@pytest_asyncio.fixture
async def async_client():
    """Provides an asynchronous HTTP test client for FastAPI."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
