import time
from collections import defaultdict, deque
from typing import Deque, Dict, Optional, Tuple

from fastapi import Request, status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.logging import logger


# (max_requests, window_seconds, bucket_name)
def _match_rate_rule(method: str, path: str) -> Optional[Tuple[int, int, str]]:
    if method in ("OPTIONS", "HEAD"):
        return None
    if not path.startswith("/api/v1/"):
        return None

    # Auth brute-force protection
    if method == "POST" and path in (
        "/api/v1/auth/login",
        "/api/v1/auth/register",
        "/api/v1/auth/forgot-password",
        "/api/v1/auth/reset-password",
        "/api/v1/auth/verify-email",
        "/api/v1/auth/resend-verification",
    ):
        return (20, 60, "auth")

    # Store customer OTP / WhatsApp login spam protection
    if method == "POST" and (
        path.endswith("/customer/register/request-otp")
        or path.endswith("/customer/register/verify-otp")
        or path.endswith("/customer/login")
        or path.endswith("/customer/register")
        or path.endswith("/wa-login/start")
    ):
        return (12, 60, "customer_auth")

    # Public order spam protection
    if method == "POST" and path.startswith("/api/v1/store/") and path.endswith("/orders"):
        return (25, 60, "public_order")

    # AI / OCR Gemini quota protection
    if method == "POST" and path.startswith("/api/v1/ai/"):
        return (25, 60, "ai")

    return None


def _client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for")
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first
    xri = request.headers.get("x-real-ip")
    if xri and xri.strip():
        return xri.strip()
    return request.client.host if request.client else "unknown"


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window rate limiter (Redis-backed when available, memory fallback otherwise)."""

    def __init__(self, app):
        super().__init__(app)
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._redis_backoff_until: float = 0.0

    def _check_memory(self, key: str, limit: int, window: int) -> Tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window
        q = self._buckets[key]
        while q and q[0] <= cutoff:
            q.popleft()
        if len(q) >= limit:
            retry_after = max(1, int(window - (now - q[0])))
            return False, retry_after
        q.append(now)
        return True, 0

    async def dispatch(self, request: Request, call_next):
        rule = _match_rate_rule(request.method.upper(), request.url.path)
        if not rule:
            return await call_next(request)

        limit, window, bucket = rule
        ip = _client_ip(request)
        key = f"rl:{bucket}:{ip}"

        allowed = True
        retry_after = 0
        now_mono = time.monotonic()
        from app.config import get_settings

        settings = get_settings()
        use_redis = settings.has_redis_configured and now_mono >= self._redis_backoff_until

        if use_redis:
            try:
                from app.core.redis_client import get_redis_client

                redis_client = get_redis_client()
                count = await redis_client.incr(key)
                if count == 1:
                    await redis_client.expire(key, window)
                if count > limit:
                    ttl = await redis_client.ttl(key)
                    allowed = False
                    retry_after = max(1, int(ttl) if ttl and ttl > 0 else window)
            except Exception as exc:
                self._redis_backoff_until = now_mono + 60.0
                logger.debug(f"Rate limiter fallback to memory for 60s: {exc}")
                allowed, retry_after = self._check_memory(key, limit, window)
        else:
            allowed, retry_after = self._check_memory(key, limit, window)

        if not allowed:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={"Retry-After": str(retry_after)},
                content={
                    "error": {
                        "code": "RATE_LIMITED",
                        "message": f"Terlalu banyak permintaan. Silakan coba lagi dalam {retry_after} detik.",
                    }
                },
            )

        return await call_next(request)
