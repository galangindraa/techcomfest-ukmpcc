from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Any, Dict, Optional
import bcrypt
import jwt
from app.config import get_settings
from app.core.exceptions import AuthenticationException


class UserRole(str, Enum):
    """User roles within a tenant."""
    OWNER = "OWNER"
    ADMIN = "ADMIN"
    CASHIER = "CASHIER"
    STAFF = "STAFF"


ROLE_HIERARCHY: Dict[str, int] = {
    UserRole.OWNER.value: 4,
    UserRole.ADMIN.value: 3,
    UserRole.CASHIER.value: 2,
    UserRole.STAFF.value: 1,
}


def hash_password(password: str) -> str:
    """Hashes a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    pwd_bytes = password.encode("utf-8")
    return bcrypt.hashpw(pwd_bytes, salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plaintext password against a bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except Exception:
        return False


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """Generates a signed JWT access token."""
    settings = get_settings()
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode.update({
        "exp": expire,
        "iat": now,
        "type": "access",
    })
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """Generates a signed JWT refresh token."""
    settings = get_settings()
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    to_encode.update({
        "exp": expire,
        "iat": now,
        "type": "refresh",
    })
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str) -> Dict[str, Any]:
    """Decodes and validates a JWT token."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload
    except jwt.ExpiredSignatureError:
        raise AuthenticationException("Token has expired.")
    except jwt.InvalidTokenError:
        raise AuthenticationException("Invalid authentication token.")


def has_sufficient_role(current_role: str, minimum_required_role: str) -> bool:
    """Checks whether current_role meets or exceeds minimum_required_role."""
    current_level = ROLE_HIERARCHY.get(current_role.upper(), 0)
    required_level = ROLE_HIERARCHY.get(minimum_required_role.upper(), 0)
    return current_level >= required_level
