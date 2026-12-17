import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin


class StoreCustomer(Base, TimestampMixin):
    """Customer / Buyer account scoped to a tenant (business)."""
    __tablename__ = "store_customers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "phone_number", name="uq_tenant_customer_phone"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    tenant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone_number: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    is_email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    membership_tier: Mapped[str] = mapped_column(String(50), default="MEMBER_REGULER", nullable=False)
    points: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_orders: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_spent: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"), nullable=False)
    saved_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    saved_area_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    saved_postal_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    saved_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    saved_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    saved_delivery_note: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class StoreCustomerOtp(Base, TimestampMixin):
    """Pending WhatsApp (WAHA) OTP registration challenge scoped to a tenant."""
    __tablename__ = "store_customer_otps"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    tenant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    phone_number: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    otp_hash: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    auth_source: Mapped[str] = mapped_column(String(30), default="manual", nullable=False)
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class WALoginChallenge(Base, TimestampMixin):
    """
    Reverse-OTP (JIWA+ style) WhatsApp login challenge.
    Customer sends a prefilled WhatsApp message containing `id` (UUID) to the MITRA WAHA bot,
    the webhook verifies the sender's WhatsApp phone number, and the client polls/refreshes to receive a global customer JWT.
    """
    __tablename__ = "wa_login_challenges"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    tenant_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("tenants.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    bot_phone: Mapped[str] = mapped_column(String(30), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="PENDING", nullable=False, index=True)
    verified_phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    verified_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    customer_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    consumed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
