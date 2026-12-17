import logging
import re
import sys
from typing import Any
from app.config import get_settings

# Sensitive keys and patterns to redact from logs
SENSITIVE_KEYS = [
    "password",
    "secret",
    "token",
    "api_key",
    "authorization",
    "gemini_api_key",
    "jwt_secret_key",
]

SENSITIVE_PATTERN = re.compile(
    r'(?i)("?(?:' + '|'.join(SENSITIVE_KEYS) + r')"?[=:]\s*["\']?)([^"\'\s,;]+)(["\']?)'
)


class RedactingFormatter(logging.Formatter):
    """Custom formatter that automatically redacts sensitive data from log records."""

    def format(self, record: logging.LogRecord) -> str:
        original = super().format(record)
        # Redact patterns matching sensitive keys
        return SENSITIVE_PATTERN.sub(r"\1***REDACTED***\3", original)


def setup_logging() -> logging.Logger:
    """Configures structured console logging for the application."""
    settings = get_settings()
    log_level = logging.DEBUG if settings.DEBUG else logging.INFO

    logger = logging.getLogger("mitra")
    logger.setLevel(log_level)

    # Avoid duplicate handlers if setup_logging is called multiple times
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setLevel(log_level)

        formatter = RedactingFormatter(
            fmt="%(asctime)s [%(levelname)s] [%(name)s.%(module)s:%(lineno)d] %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)

    # Configure root logger with same level
    logging.getLogger().setLevel(log_level)

    return logger


logger = setup_logging()
