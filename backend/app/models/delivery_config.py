import uuid
from typing import Optional

from sqlalchemy import Boolean, Float, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TenantMixin, TimestampMixin


class TenantDeliveryConfig(Base, TenantMixin, TimestampMixin):
    """Per-tenant Biteship logistics & instant delivery configuration."""

    __tablename__ = "tenant_delivery_configs"
    __table_args__ = (
        UniqueConstraint("tenant_id", "provider", name="uq_tenant_delivery_provider"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    provider: Mapped[str] = mapped_column(String(40), nullable=False, default="biteship")
    is_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    environment: Mapped[str] = mapped_column(String(20), nullable=False, default="SANDBOX")
    api_key_encrypted: Mapped[str] = mapped_column(Text, nullable=False)
    api_key_masked: Mapped[str] = mapped_column(String(64), nullable=False)

    origin_contact_name: Mapped[str] = mapped_column(String(150), nullable=False)
    origin_contact_phone: Mapped[str] = mapped_column(String(50), nullable=False)
    origin_address: Mapped[str] = mapped_column(Text, nullable=False)
    origin_area_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    origin_area_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    origin_postal_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    origin_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    origin_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    enabled_couriers: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="gojek,grab",
    )
