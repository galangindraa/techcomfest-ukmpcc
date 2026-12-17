from typing import Optional

from sqlalchemy import Boolean, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin


class SubscriptionPlan(Base, TimestampMixin):
    """Database-backed subscription tier definition with prices, branch caps, and real feature entitlements."""

    __tablename__ = "subscription_plans"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    monthly_price: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    yearly_price: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_branches: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, default=None)
    entitlements: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    features: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
