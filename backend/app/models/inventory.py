import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional
from sqlalchemy import DateTime, ForeignKey, Index, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TenantMixin, utc_now


class InventoryMovement(Base, TenantMixin):
    """Immutable audit trail for every change in inventory stock."""
    __tablename__ = "inventory_movements"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    product_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("products.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    branch_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("branches.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    movement_type: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        comment="PURCHASE, SALE, MANUAL_IN, MANUAL_OUT, ADJUSTMENT, WASTE, RETURN",
    )
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(15, 3),
        nullable=False,
    )
    previous_stock: Mapped[Decimal] = mapped_column(
        Numeric(15, 3),
        nullable=False,
    )
    new_stock: Mapped[Decimal] = mapped_column(
        Numeric(15, 3),
        nullable=False,
    )
    reference_type: Mapped[Optional[str]] = mapped_column(
        String(50),
        nullable=True,
        comment="transaction, purchase_order, ocr, manual",
    )
    reference_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        index=True,
        nullable=True,
    )
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=utc_now,
        index=True,
        nullable=False,
    )

    # Relationships
    product: Mapped["Product"] = relationship("Product", back_populates="movements", lazy="selectin")
