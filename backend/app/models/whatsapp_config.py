"""WhatsApp configuration model — per-tenant WAHA session management."""

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, utc_now


class WASessionStatus(str):
    """WAHA session lifecycle statuses."""
    DISCONNECTED = "DISCONNECTED"
    CONNECTING = "CONNECTING"
    SCAN_QR = "SCAN_QR"
    CONNECTED = "CONNECTED"
    FAILED = "FAILED"


class WhatsAppConfig(Base, TimestampMixin):
    """
    Stores per-tenant WAHA WhatsApp configuration.

    Each tenant can have one active WhatsApp connection.
    The session_name is unique per tenant and used to manage
    WAHA sessions independently.
    """
    __tablename__ = "whatsapp_configs"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )

    # Tenant FK — explicit foreign key instead of TenantMixin
    tenant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
        unique=True,
        comment="Each tenant can have only one WhatsApp config",
    )

    # WAHA connection settings
    session_name: Mapped[str] = mapped_column(
        String(100),
        unique=True,
        nullable=False,
        comment="Unique WAHA session name, e.g. 'tenant_<short_id>'",
    )
    waha_base_url: Mapped[str] = mapped_column(
        String(500),
        nullable=False,
        default="http://localhost:3000",
        comment="Base URL of the WAHA instance this tenant connects to",
    )
    waha_api_key: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
        comment="Optional WAHA API key for authenticated instances",
    )

    # Connection state
    status: Mapped[str] = mapped_column(
        String(20),
        default=WASessionStatus.DISCONNECTED,
        nullable=False,
    )
    phone_number: Mapped[Optional[str]] = mapped_column(
        String(20),
        nullable=True,
        comment="Connected WhatsApp phone number (set after successful pairing)",
    )
    qr_code: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
        comment="Current QR code data for scanning (base64 or text)",
    )
    qr_expires_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )

    # Webhook
    webhook_url: Mapped[Optional[str]] = mapped_column(
        String(500),
        nullable=True,
        comment="Auto-configured webhook URL pointing to this MITRA instance",
    )

    # Feature toggles
    is_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
        comment="Whether this WhatsApp integration is active",
    )
    auto_reply: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False,
        comment="Whether incoming messages are automatically processed by AI agents",
    )

    # Metadata
    connected_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    disconnected_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    last_message_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
        comment="Timestamp of last processed inbound message",
    )
