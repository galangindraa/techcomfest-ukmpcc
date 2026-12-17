from datetime import datetime
import uuid
from decimal import Decimal
from typing import List, Optional

from sqlalchemy import DateTime, Float, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TenantMixin, TimestampMixin, utc_now


class CustomerOrder(Base, TenantMixin, TimestampMixin):
    __tablename__ = "customer_orders"
    __table_args__ = (UniqueConstraint("tenant_id", "order_number", name="uq_tenant_customer_order_number"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    order_number: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    access_token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    customer_name: Mapped[str] = mapped_column(String(255), nullable=False)
    customer_phone: Mapped[str] = mapped_column(String(50), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    fulfillment_method: Mapped[str] = mapped_column(String(30), nullable=False, default="COUNTER_PICKUP", server_default="COUNTER_PICKUP")
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="PENDING_PAYMENT")
    payment_status: Mapped[str] = mapped_column(String(30), nullable=False, default="PENDING")
    total_amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    points_redeemed: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    points_discount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    financial_transaction_id: Mapped[Optional[str]] = mapped_column(ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True, unique=True)
    branch_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("branches.id", ondelete="SET NULL"), index=True, nullable=True)
    split_code: Mapped[Optional[str]] = mapped_column(String(24), nullable=True, unique=True, index=True)
    split_mode: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)

    # Delivery & Biteship courier fields
    delivery_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delivery_area_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    delivery_postal_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    delivery_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    delivery_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    delivery_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    courier_company: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    courier_type: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    courier_service_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    shipping_fee: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False, default=Decimal("0.00"), server_default="0.00")
    biteship_order_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)
    biteship_tracking_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    biteship_waybill_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    delivery_status: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    driver_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    driver_phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    tracking_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    items: Mapped[List["CustomerOrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan", lazy="selectin")
    split_shares: Mapped[List["OrderSplitShare"]] = relationship(
        back_populates="order",
        cascade="all, delete-orphan",
        order_by="OrderSplitShare.share_number",
        lazy="selectin",
    )


class CustomerOrderItem(Base):
    __tablename__ = "customer_order_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    order_id: Mapped[str] = mapped_column(ForeignKey("customer_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id: Mapped[Optional[str]] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name: Mapped[str] = mapped_column(String(255), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(Numeric(15, 3), nullable=False)
    unit: Mapped[str] = mapped_column(String(50), nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    subtotal: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    order: Mapped[CustomerOrder] = relationship(back_populates="items")


class OrderSplitShare(Base, TenantMixin, TimestampMixin):
    __tablename__ = "order_split_shares"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    order_id: Mapped[str] = mapped_column(ForeignKey("customer_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    share_number: Mapped[int] = mapped_column(Integer, nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(15, 2), nullable=False)
    items_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="PENDING", server_default="PENDING")
    payment_method: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    paid_by_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    order: Mapped[CustomerOrder] = relationship(back_populates="split_shares")
