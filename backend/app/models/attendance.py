import uuid
from datetime import datetime, date
from typing import Optional
from sqlalchemy import Date, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, utc_now


class Attendance(Base, TimestampMixin):
    """Employee attendance tracking model."""
    __tablename__ = "attendances"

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
    employee_name: Mapped[str] = mapped_column(String(255), nullable=False)
    attendance_date: Mapped[date] = mapped_column(Date, nullable=False, default=date.today)
    clock_in: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    clock_out: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="Hadir", nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
