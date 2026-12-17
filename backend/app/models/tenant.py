import uuid
from datetime import datetime
from typing import List, Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, utc_now
from app.core.security import UserRole


class Tenant(Base, TimestampMixin):
    """Business entity (tenant) model for multi-tenant isolation."""
    __tablename__ = "tenants"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    business_name: Mapped[str] = mapped_column(String(255), nullable=False)
    business_type: Mapped[str] = mapped_column(
        String(100),
        default="retail_or_fnb",
        nullable=False,
    )
    owner_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    business_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    logo_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    promo_banner_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    store_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    store_hours: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, default="07:00 - 22:00 WIB")
    store_accent_color: Mapped[Optional[str]] = mapped_column(String(20), nullable=True, default="#dc2626")
    store_text_color: Mapped[Optional[str]] = mapped_column(String(20), nullable=True, default="#0f172a")
    store_header_bg: Mapped[Optional[str]] = mapped_column(String(50), nullable=True, default="#1c130e")
    store_page_bg: Mapped[Optional[str]] = mapped_column(String(50), nullable=True, default="#f8fafc")
    store_layout: Mapped[Optional[str]] = mapped_column(String(50), nullable=True, default="grid")
    store_fulfillment_method: Mapped[str] = mapped_column(String(30), nullable=False, default="COUNTER_PICKUP", server_default="COUNTER_PICKUP")
    store_whatsapp: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    store_tables: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    og_title: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    og_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    og_image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    timezone: Mapped[str] = mapped_column(String(50), default="Asia/Jakarta", nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="IDR", nullable=False)
    subscription_plan: Mapped[str] = mapped_column(String(50), default="standard", nullable=False)
    subscription_started_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    subscription_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Relationships
    owner: Mapped["User"] = relationship(
        "User",
        back_populates="owned_tenants",
        foreign_keys=[owner_id],
        lazy="selectin",
    )
    members: Mapped[List["TenantMember"]] = relationship(
        "TenantMember",
        back_populates="tenant",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class TenantMember(Base):
    """Associates users with tenants along with their respective role."""
    __tablename__ = "tenant_members"
    __table_args__ = (
        UniqueConstraint("tenant_id", "user_id", name="uq_tenant_user_member"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    tenant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    role: Mapped[str] = mapped_column(
        String(50),
        default=UserRole.STAFF.value,
        nullable=False,
    )
    branch_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("branches.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=utc_now,
        nullable=False,
    )

    # Relationships
    tenant: Mapped["Tenant"] = relationship(
        "Tenant",
        back_populates="members",
        lazy="selectin",
    )
    user: Mapped["User"] = relationship(
        "User",
        back_populates="memberships",
        lazy="selectin",
    )


class TenantInvitation(Base, TimestampMixin):
    """Pending email invitation for onboarding a staff member into a tenant."""
    __tablename__ = "tenant_invitations"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    tenant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("tenants.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    branch_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("branches.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    invited_by_user_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    email: Mapped[str] = mapped_column(
        String(255),
        index=True,
        nullable=False,
    )
    full_name: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True,
    )
    role: Mapped[str] = mapped_column(
        String(50),
        default=UserRole.CASHIER.value,
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(
        String(128),
        unique=True,
        index=True,
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="PENDING",
        index=True,
        nullable=False,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
    )
    accepted_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )
    accepted_user_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
