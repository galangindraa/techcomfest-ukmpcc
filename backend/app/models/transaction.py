import uuid
from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from sqlalchemy import DateTime, ForeignKey, Index, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TenantMixin, TimestampMixin, utc_now


class Transaction(Base, TenantMixin, TimestampMixin):
    """Financial transaction record (Income / Expense)."""
    __tablename__ = "transactions"
    __table_args__ = (
        UniqueConstraint("tenant_id", "transaction_number", name="uq_tenant_tx_number"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    transaction_number: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    transaction_type: Mapped[str] = mapped_column(
        String(50),
        index=True,
        nullable=False,
        comment="income or expense",
    )
    category: Mapped[str] = mapped_column(
        String(100),
        index=True,
        default="general",
        nullable=False,
    )
    total_amount: Mapped[Decimal] = mapped_column(
        Numeric(15, 2),
        nullable=False,
    )
    transaction_date: Mapped[datetime] = mapped_column(
        DateTime,
        default=utc_now,
        index=True,
        nullable=False,
    )
    payment_method: Mapped[str] = mapped_column(
        String(50),
        default="cash",
        nullable=False,
    )
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source: Mapped[str] = mapped_column(
        String(50),
        default="manual",
        nullable=False,
        comment="manual, whatsapp, ocr, pos",
    )
    created_by: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    branch_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("branches.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )

    # Relationships
    items: Mapped[List["TransactionItem"]] = relationship(
        "TransactionItem",
        back_populates="transaction",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    receipt: Mapped[Optional["Receipt"]] = relationship(
        "Receipt",
        back_populates="transaction",
        uselist=False,
        lazy="selectin",
    )


class TransactionItem(Base):
    """Individual line item within a transaction."""
    __tablename__ = "transaction_items"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    transaction_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("transactions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    product_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("products.id", ondelete="SET NULL"),
        nullable=True,
    )
    item_name: Mapped[str] = mapped_column(String(255), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(15, 3),
        default=Decimal("1.000"),
        nullable=False,
    )
    unit: Mapped[str] = mapped_column(String(50), default="pcs", nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(
        Numeric(15, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    subtotal: Mapped[Decimal] = mapped_column(
        Numeric(15, 2),
        nullable=False,
    )

    # Relationships
    transaction: Mapped["Transaction"] = relationship("Transaction", back_populates="items")
    product: Mapped[Optional["Product"]] = relationship("Product", lazy="selectin")
