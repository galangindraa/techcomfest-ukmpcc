from typing import Any, Optional


class MITRAException(Exception):
    """Base exception for all domain exceptions in MITRA."""

    def __init__(
        self,
        message: str,
        code: str = "INTERNAL_ERROR",
        status_code: int = 500,
        details: Optional[Any] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.details = details or {}


class EntityNotFoundException(MITRAException):
    """Raised when a requested resource does not exist."""

    def __init__(self, entity_name: str, identifier: Any) -> None:
        super().__init__(
            message=f"{entity_name} with identifier '{identifier}' was not found.",
            code="ENTITY_NOT_FOUND",
            status_code=404,
            details={"entity": entity_name, "identifier": str(identifier)},
        )


class ValidationException(MITRAException):
    """Raised when business or domain validation fails."""

    def __init__(self, message: str, details: Optional[Any] = None) -> None:
        super().__init__(
            message=message,
            code="VALIDATION_ERROR",
            status_code=422,
            details=details,
        )


class AuthenticationException(MITRAException):
    """Raised when user credentials are invalid or expired."""

    def __init__(self, message: str = "Invalid authentication credentials.") -> None:
        super().__init__(
            message=message,
            code="UNAUTHENTICATED",
            status_code=401,
        )


class AuthorizationException(MITRAException):
    """Raised when user lacks permissions for an operation."""

    def __init__(self, message: str = "Operation not permitted.") -> None:
        super().__init__(
            message=message,
            code="FORBIDDEN",
            status_code=403,
        )


class TenantMismatchException(AuthorizationException):
    """Raised when an operation attempts to access data outside the tenant boundary."""

    def __init__(self, tenant_id: str) -> None:
        super().__init__(
            message=f"Access denied: Resource does not belong to tenant '{tenant_id}'."
        )
        self.code = "TENANT_MISMATCH"
        self.status_code = 403


class InsufficientStockException(MITRAException):
    """Raised when attempting to reduce stock beyond available quantity."""

    def __init__(
        self,
        product_name: str,
        requested_qty: float,
        available_qty: float,
    ) -> None:
        super().__init__(
            message=(
                f"Insufficient stock for '{product_name}'. "
                f"Requested: {requested_qty}, Available: {available_qty}."
            ),
            code="INSUFFICIENT_STOCK",
            status_code=400,
            details={
                "product_name": product_name,
                "requested_qty": requested_qty,
                "available_qty": available_qty,
            },
        )


class DuplicateTransactionException(MITRAException):
    """Raised when an operation attempts to record a duplicate transaction."""

    def __init__(self, transaction_ref: str) -> None:
        super().__init__(
            message=f"Transaction '{transaction_ref}' has already been recorded.",
            code="DUPLICATE_TRANSACTION",
            status_code=409,
            details={"reference": transaction_ref},
        )


class NotFoundException(MITRAException):
    """Raised when a requested resource or configuration is not found."""

    def __init__(self, message: str = "Resource not found.") -> None:
        super().__init__(
            message=message,
            code="NOT_FOUND",
            status_code=404,
        )


class ExternalServiceException(MITRAException):
    """Raised when external APIs (Gemini, WhatsApp, Redis) fail."""

    def __init__(self, service_name: str, message: str) -> None:
        super().__init__(
            message=f"External service '{service_name}' failed: {message}",
            code="EXTERNAL_SERVICE_ERROR",
            status_code=502,
            details={"service": service_name},
        )
