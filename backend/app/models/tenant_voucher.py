import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin


class TenantVoucher(Base, TimestampMixin):
    """Promotional voucher scoped to a tenant (business)."""
    __tablename__ = "tenant_vouchers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_tenant_voucher_code"),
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
    code: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    discount_type: Mapped[str] = mapped_column(String(20), default="PERCENT", nullable=False)  # PERCENT or FIXED
    discount_value: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    min_order: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"), nullable=False)
    max_discount: Mapped[Optional[Decimal]] = mapped_column(Numeric(15, 2), nullable=True)
    usage_limit: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    usage_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class CustomerVoucherUsage(Base, TimestampMixin):
    """Tracks which customer has used which voucher code."""
    __tablename__ = "customer_voucher_usages"
    __table_args__ = (
        UniqueConstraint("tenant_id", "customer_phone", "voucher_code", name="uq_customer_voucher_phone_code"),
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
    customer_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("store_customers.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    customer_phone: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    voucher_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("tenant_vouchers.id", ondelete="SET NULL"),
        nullable=True,
    )
    voucher_code: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    order_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("customer_orders.id", ondelete="SET NULL"),
        nullable=True,
    )
    discount_amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"), nullable=False)
