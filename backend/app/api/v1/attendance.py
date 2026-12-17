from datetime import date, datetime, timedelta, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context
from app.core.exceptions import ValidationException
from app.core.security import UserRole, has_sufficient_role
from app.models.attendance import Attendance
from app.models.branch import Branch

router = APIRouter(prefix="/attendance", tags=["Employee Attendance"])

WIB_TZ = timezone(timedelta(hours=7))
MONTHS_ID = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
]


def _today_wib() -> date:
    return datetime.now(WIB_TZ).date()


def _format_date_id(d: date) -> str:
    return f"{d.day:02d} {MONTHS_ID[d.month - 1]} {d.year}"


def _to_wib(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).astimezone(WIB_TZ)
    return dt.astimezone(WIB_TZ)


def _format_time_wib(dt: Optional[datetime]) -> Optional[str]:
    wib_dt = _to_wib(dt)
    return wib_dt.strftime("%H:%M") if wib_dt else None


def _format_duration(clock_in: Optional[datetime], clock_out: Optional[datetime]) -> Optional[str]:
    if not clock_in or not clock_out:
        return None
    diff_seconds = int((clock_out - clock_in).total_seconds())
    if diff_seconds < 0:
        return None
    hours = diff_seconds // 3600
    minutes = (diff_seconds % 3600) // 60
    if hours > 0 and minutes > 0:
        return f"{hours} jam {minutes} mnt"
    if hours > 0:
        return f"{hours} jam"
    return f"{minutes} mnt"


def _resolve_employee_name(ctx: TenantContext, requested_name: Optional[str]) -> str:
    is_manager = has_sufficient_role(ctx.role, UserRole.ADMIN.value)
    if is_manager and requested_name and requested_name.strip():
        return requested_name.strip()
    own_name = (ctx.user.name or ctx.user.email or "").strip()
    if not own_name:
        raise ValidationException("Nama karyawan tidak ditemukan.")
    return own_name


def _to_response(rec: Attendance, branch_name: Optional[str] = None) -> "AttendanceResponse":
    return AttendanceResponse(
        id=rec.id,
        employee_name=rec.employee_name,
        attendance_date=_format_date_id(rec.attendance_date),
        attendance_date_iso=rec.attendance_date.isoformat(),
        clock_in=_format_time_wib(rec.clock_in),
        clock_out=_format_time_wib(rec.clock_out),
        work_duration=_format_duration(rec.clock_in, rec.clock_out),
        status=rec.status,
        notes=rec.notes,
        branch_id=rec.branch_id,
        branch_name=branch_name,
    )


async def _load_branch_names(db: AsyncSession, tenant_id: str, records: List[Attendance]) -> dict[str, str]:
    ids = {r.branch_id for r in records if r.branch_id}
    if not ids:
        return {}
    rows = (
        await db.execute(
            select(Branch.id, Branch.name).where(
                Branch.tenant_id == tenant_id,
                Branch.id.in_(ids),
            )
        )
    ).all()
    return {r.id: r.name for r in rows}


class AttendanceClockInRequest(BaseModel):
    employee_name: Optional[str] = Field(None, max_length=255)
    notes: Optional[str] = None


class AttendanceClockOutRequest(BaseModel):
    employee_name: Optional[str] = Field(None, max_length=255)
    notes: Optional[str] = None


class AttendanceResponse(BaseModel):
    id: str
    employee_name: str
    attendance_date: str
    attendance_date_iso: str
    clock_in: Optional[str] = None
    clock_out: Optional[str] = None
    work_duration: Optional[str] = None
    status: str
    notes: Optional[str] = None
    branch_id: Optional[str] = None
    branch_name: Optional[str] = None


@router.get("/today", response_model=List[AttendanceResponse])
async def get_today_attendance(
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves employee attendance records for today (WIB)."""
    today = _today_wib()
    conditions = [
        Attendance.tenant_id == ctx.tenant_id,
        Attendance.attendance_date == today,
    ]
    if ctx.branch_id:
        conditions.append(Attendance.branch_id == ctx.branch_id)
    if not has_sufficient_role(ctx.role, UserRole.ADMIN.value):
        own_name = (ctx.user.name or "").strip().lower()
        conditions.append(func.lower(Attendance.employee_name) == own_name)

    stmt = (
        select(Attendance)
        .where(*conditions)
        .order_by(Attendance.clock_in.desc().nullslast())
    )
    rows = list((await db.scalars(stmt)).all())
    bmap = await _load_branch_names(db, ctx.tenant_id, rows)
    return [_to_response(r, bmap.get(r.branch_id) if r.branch_id else None) for r in rows]


@router.get("/history", response_model=List[AttendanceResponse])
async def get_attendance_history(
    days: int = Query(default=7, ge=1, le=90),
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves employee attendance history for the last N days (WIB)."""
    today = _today_wib()
    start_date = today - timedelta(days=days - 1)
    conditions = [
        Attendance.tenant_id == ctx.tenant_id,
        Attendance.attendance_date >= start_date,
    ]
    if ctx.branch_id:
        conditions.append(Attendance.branch_id == ctx.branch_id)
    if not has_sufficient_role(ctx.role, UserRole.ADMIN.value):
        own_name = (ctx.user.name or "").strip().lower()
        conditions.append(func.lower(Attendance.employee_name) == own_name)

    stmt = (
        select(Attendance)
        .where(*conditions)
        .order_by(
            Attendance.attendance_date.desc(),
            Attendance.clock_in.desc().nullslast(),
        )
    )
    rows = list((await db.scalars(stmt)).all())
    bmap = await _load_branch_names(db, ctx.tenant_id, rows)
    return [_to_response(r, bmap.get(r.branch_id) if r.branch_id else None) for r in rows]


@router.post("/clock-in", response_model=AttendanceResponse, status_code=status.HTTP_201_CREATED)
async def clock_in(
    data: AttendanceClockInRequest,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """Records employee clock in (WIB date, UTC stored timestamp)."""
    today = _today_wib()
    target_name = _resolve_employee_name(ctx, data.employee_name)
    existing = await db.scalar(
        select(Attendance).where(
            Attendance.tenant_id == ctx.tenant_id,
            func.lower(Attendance.employee_name) == target_name.lower(),
            Attendance.attendance_date == today,
        )
    )
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if existing:
        if existing.clock_in:
            raise ValidationException(
                f"{existing.employee_name} sudah tercatat jam masuk hari ini pada pukul {_format_time_wib(existing.clock_in)} WIB."
            )
        existing.clock_in = now_utc
        existing.status = "Hadir"
        if ctx.branch_id:
            existing.branch_id = ctx.branch_id
        if data.notes:
            existing.notes = data.notes.strip()
        await db.flush()
        rec = existing
    else:
        rec = Attendance(
            tenant_id=ctx.tenant_id,
            branch_id=ctx.branch_id,
            employee_name=target_name,
            attendance_date=today,
            clock_in=now_utc,
            status="Hadir",
            notes=data.notes.strip() if data.notes else None,
        )
        db.add(rec)
        await db.flush()

    return _to_response(rec, ctx.branch.name if ctx.branch else None)


@router.post("/clock-out", response_model=AttendanceResponse)
async def clock_out(
    data: AttendanceClockOutRequest,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    """Records employee clock out for an existing clock-in today (WIB)."""
    today = _today_wib()
    target_name = _resolve_employee_name(ctx, data.employee_name)
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    rec = await db.scalar(
        select(Attendance).where(
            Attendance.tenant_id == ctx.tenant_id,
            func.lower(Attendance.employee_name) == target_name.lower(),
            Attendance.attendance_date == today,
        )
    )
    if not rec or not rec.clock_in:
        raise ValidationException(
            f"{target_name} belum tercatat jam masuk hari ini. Catat jam masuk terlebih dahulu."
        )
    if rec.clock_out:
        raise ValidationException(
            f"{rec.employee_name} sudah tercatat jam pulang hari ini pada pukul {_format_time_wib(rec.clock_out)} WIB."
        )

    rec.clock_out = now_utc
    rec.status = "Pulang"
    if data.notes and data.notes.strip():
        rec.notes = f"{rec.notes} | {data.notes.strip()}" if rec.notes else data.notes.strip()
    await db.flush()

    return _to_response(rec)
