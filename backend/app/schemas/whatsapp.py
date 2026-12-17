"""Pydantic schemas for WhatsApp per-tenant configuration."""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class WASetupRequest(BaseModel):
    """Request to set up WAHA for a tenant."""
    waha_base_url: Optional[str] = Field(
        default=None,
        description="Base URL of the WAHA instance (defaults to server WAHA_BASE_URL)",
        examples=["http://localhost:3000", "https://your-waha.example.com"],
    )
    waha_api_key: Optional[str] = Field(
        default=None,
        description="Optional API key for the WAHA instance",
    )
    auto_reply: bool = Field(
        default=True,
        description="Whether to auto-process incoming messages with AI agents",
    )


class WAUpdateRequest(BaseModel):
    """Request to update WAHA configuration."""
    waha_base_url: Optional[str] = None
    waha_api_key: Optional[str] = None
    auto_reply: Optional[bool] = None
    is_enabled: Optional[bool] = None


class WAConfigResponse(BaseModel):
    """Response with WhatsApp configuration details."""
    id: str
    tenant_id: str
    session_name: str
    waha_base_url: str
    status: str
    phone_number: Optional[str] = None
    is_enabled: bool
    auto_reply: bool
    webhook_url: Optional[str] = None
    connected_at: Optional[datetime] = None
    disconnected_at: Optional[datetime] = None
    last_message_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class WAQRCodeResponse(BaseModel):
    """Response containing QR code for WhatsApp pairing."""
    session_name: str
    status: str
    qr_code: Optional[str] = Field(
        None,
        description="QR code data (base64 image or text) — scan this in WhatsApp",
    )
    qr_expires_at: Optional[datetime] = None
    message: str


class WAStatusResponse(BaseModel):
    """Current WhatsApp connection status."""
    session_name: Optional[str] = None
    status: str
    phone_number: Optional[str] = None
    is_enabled: bool = False
    auto_reply: bool = False
    connected_at: Optional[datetime] = None
    last_message_at: Optional[datetime] = None
    message: str


class WADisconnectResponse(BaseModel):
    """Response after disconnecting WhatsApp."""
    session_name: str
    status: str
    message: str
