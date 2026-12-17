from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, require_plan_feature, require_role
from app.core.security import UserRole
from app.schemas.reporting import (
    ExpenseBreakdownResponse,
    PeriodicReportResponse,
    TopSellingProductResponse,
)
from app.services.reporting_service import ReportingService

router = APIRouter(prefix="/reports", tags=["Reporting & Analytics"])


@router.get("/daily", response_model=PeriodicReportResponse, summary="Get daily business report")
async def get_daily_report(
    target_date: Optional[datetime] = Query(None),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = ReportingService(db)
    return await service.get_daily_report(ctx.tenant_id, target_date)


@router.get("/weekly", response_model=PeriodicReportResponse, summary="Get weekly business report")
async def get_weekly_report(
    target_date: Optional[datetime] = Query(None),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = ReportingService(db)
    return await service.get_weekly_report(ctx.tenant_id, target_date)


@router.get("/monthly", response_model=PeriodicReportResponse, summary="Get monthly business report")
async def get_monthly_report(
    year: int = Query(...),
    month: int = Query(..., ge=1, le=12),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = ReportingService(db)
    return await service.get_monthly_report(ctx.tenant_id, year, month)


@router.get("/top-products", response_model=List[TopSellingProductResponse], summary="Get top selling products")
async def get_top_selling_products(
    start_date: datetime = Query(...),
    end_date: datetime = Query(...),
    limit: int = Query(5, ge=1, le=50),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    report = await ReportingService(db).get_report_for_range(ctx.tenant_id, start_date, end_date)
    return report.top_products[:limit]


@router.get("/expense-breakdown", response_model=List[ExpenseBreakdownResponse], summary="Get expense category breakdown")
async def get_expense_breakdown(
    start_date: datetime = Query(...),
    end_date: datetime = Query(...),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    report = await ReportingService(db).get_report_for_range(ctx.tenant_id, start_date, end_date)
    return report.expense_breakdown


@router.get("/export/excel", summary="Export Excel operational and financial report")
async def export_excel_report(
    start_date: datetime = Query(...),
    end_date: datetime = Query(...),
    ctx: TenantContext = Depends(require_plan_feature("financial_export", UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = ReportingService(db)
    filepath = await service.export_excel_report(ctx.tenant_id, start_date, end_date)
    return FileResponse(
        path=filepath,
        filename=f"laporan_bisnis_{ctx.tenant_id[:8]}.xlsx",
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
