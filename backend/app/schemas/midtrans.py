from datetime import datetime
from decimal import Decimal
from typing import Any, Optional

from pydantic import BaseModel, Field, SecretStr, field_validator


class MidtransCredentialsIn(BaseModel):
    merchant_id: str = Field(min_length=1, max_length=100)
    client_key: str = Field(min_length=1, max_length=255)
    server_key: SecretStr = Field(min_length=1, max_length=500)
    environment: str = "SANDBOX"

    @field_validator("environment")
    @classmethod
    def normalize_environment(cls, value: str) -> str:
        normalized = value.strip().upper()
        if normalized not in {"SANDBOX", "PRODUCTION"}:
            raise ValueError("environment must be SANDBOX or PRODUCTION")
        return normalized


class MidtransConnectionStatus(BaseModel):
    provider: str = "midtrans"
    merchant_id: Optional[str] = None
    client_key_masked: Optional[str] = None
    environment: Optional[str] = None
    connection_status: str = "DISCONNECTED"
    is_active: bool = False
    is_connected: bool = False
    verified_at: Optional[datetime] = None


class MidtransPaymentResponse(BaseModel):
    payment_id: str
    reference_id: str
    order_id: Optional[str] = None
    snap_token: Optional[str] = None
    client_key: str
    environment: str
    payment_status: str
    payment_type: Optional[str] = None
    payment_method: Optional[str] = None
    redirect_url: Optional[str] = None
    amount: Decimal
    currency: str = "IDR"
    qr_code_url: Optional[str] = None
    qr_string: Optional[str] = None
    va_numbers: list[dict[str, Any]] = Field(default_factory=list)
    bill_key: Optional[str] = None
    biller_code: Optional[str] = None
    expiry_time: Optional[str] = None
    actions: list[dict[str, Any]] = Field(default_factory=list)
    created_at: Optional[datetime] = None


class MidtransRefundIn(BaseModel):
    amount: Optional[Decimal] = Field(default=None, gt=0)
    reason: Optional[str] = Field(default=None, max_length=255)
