import asyncio
from typing import Any, Optional, Union
import httpx
import redis.asyncio as aioredis
from app.config import get_settings
from app.core.logging import logger


class UpstashRestRedisClient:
    """Serverless-friendly Redis client over Upstash HTTPS REST API (port 443)."""

    def __init__(self, base_url: str, token: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }

    async def _command(self, *args: Any) -> Any:
        transport = httpx.AsyncHTTPTransport(retries=2)
        async with httpx.AsyncClient(
            transport=transport,
            timeout=httpx.Timeout(8.0, connect=4.0),
        ) as client:
            resp = await client.post(
                self.base_url,
                headers=self.headers,
                json=list(args),
            )
            resp.raise_for_status()
            data = resp.json()
            if isinstance(data, dict) and data.get("error"):
                raise RuntimeError(str(data["error"]))
            return data.get("result") if isinstance(data, dict) else data

    async def ping(self) -> bool:
        result = await self._command("PING")
        return str(result).upper() == "PONG"

    async def incr(self, key: str) -> int:
        result = await self._command("INCR", key)
        return int(result)

    async def expire(self, key: str, seconds: int) -> bool:
        result = await self._command("EXPIRE", key, int(seconds))
        return bool(int(result))

    async def ttl(self, key: str) -> int:
        result = await self._command("TTL", key)
        return int(result)

    async def get(self, key: str) -> Optional[str]:
        result = await self._command("GET", key)
        return None if result is None else str(result)

    async def set(self, key: str, value: Any, ex: Optional[int] = None) -> bool:
        if ex is not None:
            result = await self._command("SET", key, str(value), "EX", int(ex))
        else:
            result = await self._command("SET", key, str(value))
        return str(result).upper() == "OK"

    async def delete(self, *keys: str) -> int:
        if not keys:
            return 0
        result = await self._command("DEL", *keys)
        return int(result)

    async def aclose(self) -> None:
        return None


RedisClientType = Union[aioredis.Redis, UpstashRestRedisClient]
_redis_client: Optional[RedisClientType] = None


def get_redis_client() -> RedisClientType:
    """Returns or initializes the async Redis client (prefers Upstash HTTPS REST when configured)."""
    global _redis_client
    settings = get_settings()
    upstash_creds = settings.upstash_rest_credentials
    if upstash_creds:
        rest_url, rest_token = upstash_creds
        if (
            not isinstance(_redis_client, UpstashRestRedisClient)
            or _redis_client.base_url != rest_url
        ):
            _redis_client = UpstashRestRedisClient(rest_url, rest_token)
        return _redis_client

    if isinstance(_redis_client, aioredis.Redis):
        try:
            current_loop = asyncio.get_running_loop()
            pool_loop = getattr(_redis_client.connection_pool, "_loop", None)
            if pool_loop is not None and pool_loop is not current_loop:
                _redis_client = None
        except RuntimeError:
            pass
    elif isinstance(_redis_client, UpstashRestRedisClient):
        _redis_client = None

    if _redis_client is None:
        _redis_client = aioredis.from_url(
            settings.resolved_redis_url,
            encoding="utf-8",
            decode_responses=True,
            protocol=2,
            socket_timeout=2.0,
            socket_connect_timeout=2.0,
        )
    return _redis_client


async def test_redis_connection() -> bool:
    """Pings the configured Redis server safely without throwing unhandled exceptions."""
    global _redis_client
    try:
        client = get_redis_client()
        pong = await client.ping()
        return bool(pong)
    except Exception as exc:
        err_msg = str(exc)
        if "loop is closed" in err_msg.lower() or "attached to a different loop" in err_msg.lower():
            try:
                _redis_client = None
                client = get_redis_client()
                pong = await client.ping()
                return bool(pong)
            except Exception:
                return False
        logger.debug(f"Redis ping check failed (Redis might be inactive): {exc!r}")
        return False


async def close_redis_connection() -> None:
    """Closes the Redis client connection pool gracefully."""
    global _redis_client
    if _redis_client is not None:
        try:
            await _redis_client.aclose()
        except Exception as exc:
            logger.debug(f"Error closing Redis client: {exc}")
        finally:
            _redis_client = None
