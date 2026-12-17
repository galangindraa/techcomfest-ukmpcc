from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from app.services.reporting_service import ReportingService

WIB_TZ = timezone(timedelta(hours=7))


async def get_report_tool(
    session: AsyncSession,
    tenant_id: str,
    period_type: str = "weekly",
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Generates financial and operational report for the specified period (WIB), scoped to branch if provided."""
    service = ReportingService(session)
    now_wib = datetime.now(WIB_TZ)

    if period_type == "daily":
        rep = await service.get_daily_report(tenant_id, now_wib, branch_id=branch_id)
    elif period_type == "monthly":
        rep = await service.get_monthly_report(tenant_id, now_wib.year, now_wib.month, branch_id=branch_id)
    else:
        rep = await service.get_weekly_report(tenant_id, now_wib, branch_id=branch_id)

    return {
        "status": "success",
        "period_type": rep.period_type,
        "period_label": rep.period_label,
        "branch_id": branch_id,
        "total_income": float(rep.total_income),
        "total_expense": float(rep.total_expense),
        "net_difference": float(rep.net_difference),
        "income_count": rep.income_transactions_count,
        "expense_count": rep.expense_transactions_count,
        "top_products": [p.model_dump() for p in rep.top_products],
    }
