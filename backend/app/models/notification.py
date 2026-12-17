import uuid
from datetime import datetime
from typing import Optional
from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TenantMixin, utc_now


class Notification(Base, TenantMixin):
    """System and operational alerts (e.g., low stock, pending approvals)."""
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    notification_type: Mapped[str] = mapped_column(
        String(50),
        index=True,
        nullable=False,
        comment="low_stock, critical_stock, approval_needed, system",
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(50),
        default="pending",
        nullable=False,
        comment="pending, sent, read",
    )
    channel: Mapped[str] = mapped_column(
        String(50),
        default="whatsapp",
        nullable=False,
        comment="whatsapp, web, email",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=utc_now,
        index=True,
        nullable=False,
    )
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class AgentLog(Base, TenantMixin):
    """Execution audit trail for Multi-Agent AI invocations."""
    __tablename__ = "agent_logs"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    conversation_id: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("conversations.id", ondelete="SET NULL"),
        nullable=True,
    )
    agent_name: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    intent: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    input_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    output_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    execution_status: Mapped[str] = mapped_column(
        String(50),
        default="success",
        nullable=False,
        comment="success, error, requires_approval",
    )
    execution_time_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=utc_now,
        index=True,
        nullable=False,
    )


class ApprovalRequest(Base, TenantMixin):
    """Business operations requiring human owner/admin authorization."""
    __tablename__ = "approval_requests"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    request_type: Mapped[str] = mapped_column(
        String(100),
        index=True,
        nullable=False,
        comment="purchase_order, large_expense",
    )
    reference_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    requested_action: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(50),
        default="PENDING",
        nullable=False,
        comment="PENDING, APPROVED, REJECTED, EXPIRED",
    )
    requested_by: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    approved_by: Mapped[Optional[str]] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=utc_now,
        index=True,
        nullable=False,
    )

    # Relationships
    requester: Mapped["User"] = relationship("User", foreign_keys=[requested_by], lazy="selectin")
    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approved_by], lazy="selectin")
