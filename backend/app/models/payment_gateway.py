import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, JSON, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, utc_now


class TenantPaymentGateway(Base, TimestampMixin):
    """Tenant-owned Midtrans merchant account; server key is AES-GCM ciphertext."""
    __tablename__ = "tenant_payment_gateways"
    __table_args__ = (UniqueConstraint("tenant_id", "provider", name="uq_tenant_payment_provider"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(30), nullable=False, default="midtrans")
    merchant_id: Mapped[str] = mapped_column(String(100), nullable=False)
    client_key: Mapped[str] = mapped_column(String(255), nullable=False)
    encrypted_server_key: Mapped[str] = mapped_column(Text, nullable=False)
    environment: Mapped[str] = mapped_column(String(20), nullable=False, default="SANDBOX")
    connection_status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class MidtransPayment(Base, TimestampMixin):
    """Durable Midtrans payment reference, scoped to its tenant and resolved merchant."""
    __tablename__ = "midtrans_payments"
    __table_args__ = (
        UniqueConstraint("order_id", name="uq_midtrans_payment_order_id"),
        Index("ix_midtrans_payment_tenant_status", "tenant_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    payment_type: Mapped[str] = mapped_column(String(30), nullable=False)  # SUBSCRIPTION or CAFE_ORDER
    business_reference_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, index=True)
    order_id: Mapped[str] = mapped_column(String(50), nullable=False)
    gateway_id: Mapped[Optional[str]] = mapped_column(ForeignKey("tenant_payment_gateways.id", ondelete="SET NULL"), nullable=True)
    merchant_id_used: Mapped[str] = mapped_column(String(100), nullable=False)
    client_key_used: Mapped[str] = mapped_column(String(255), nullable=False)
    encrypted_server_key_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    environment: Mapped[str] = mapped_column(String(20), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="IDR")
    snap_token: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    redirect_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="PENDING")
    midtrans_transaction_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    fraud_status: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    refunded_amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))
    pending_refund_amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))
    subscription_applied_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class MidtransWebhookEvent(Base):
    """Durable, idempotent record of verified Midtrans notification events."""
    __tablename__ = "midtrans_webhook_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    payment_id: Mapped[str] = mapped_column(ForeignKey("midtrans_payments.id", ondelete="CASCADE"), nullable=False, index=True)
    event_key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    transaction_status: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    status_code: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    gross_amount: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    fraud_status: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    received_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utc_now)
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    result: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
