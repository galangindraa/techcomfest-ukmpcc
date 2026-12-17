from typing import Literal, Optional
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, require_role
from app.core.exceptions import EntityNotFoundException
from app.core.security import UserRole
from app.database.base import utc_now
from app.models.fraud_alert import FraudAlert
from app.services.fraud_detection_service import FraudDetectionService

router = APIRouter(prefix="/fraud", tags=["AI Fraud Guard"])


class UpdateFraudAlertStatusRequest(BaseModel):
    status: Literal["OPEN", "INVESTIGATING", "RESOLVED", "FALSE_POSITIVE"]
    review_notes: Optional[str] = Field(None, max_length=500)


@router.get("/overview", summary="Get AI Fraud Guard risk score and alerts for active branch")
async def get_fraud_overview(
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = FraudDetectionService(db)
    result = await service.get_overview(
        tenant_id=ctx.tenant_id,
        branch_id=ctx.branch_id,
        auto_scan_if_empty=True,
    )
    await db.commit()
    return result


@router.post("/scan", summary="Run fresh Hybrid AI Fraud Audit on active branch")
async def trigger_fraud_scan(
    lookback_days: int = Query(default=30, ge=7, le=90),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = FraudDetectionService(db)
    result = await service.run_branch_audit(
        tenant_id=ctx.tenant_id,
        branch_id=ctx.branch_id,
        lookback_days=lookback_days,
    )
    await db.commit()
    return result


@router.patch("/alerts/{alert_id}", summary="Update fraud alert review status")
async def update_fraud_alert_status(
    alert_id: str,
    data: UpdateFraudAlertStatusRequest,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    alert = await db.scalar(
        select(FraudAlert).where(
            FraudAlert.id == alert_id,
            FraudAlert.tenant_id == ctx.tenant_id,
        )
    )
    if not alert:
        raise EntityNotFoundException("Temuan Fraud", alert_id)

    alert.status = data.status
    alert.reviewed_by = ctx.user.id
    alert.reviewed_at = utc_now()
    if data.review_notes is not None:
        alert.review_notes = data.review_notes.strip() or None

    await db.commit()
    return {
        "id": alert.id,
        "status": alert.status,
        "reviewed_at": alert.reviewed_at.isoformat() if alert.reviewed_at else None,
        "review_notes": alert.review_notes,
    }
