from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context, require_role
from app.core.exceptions import EntityNotFoundException, ValidationException
from app.core.security import UserRole
from app.models.notification import ApprovalRequest, Notification
from app.schemas.notification import ApprovalActionRequest, ApprovalResponse, NotificationResponse

router = APIRouter(prefix="/notifications", tags=["Notification Center & Approvals"])


@router.get("", response_model=List[NotificationResponse], summary="List business notifications")
async def list_notifications(
    status_filter: Optional[str] = Query(None, alias="status", description="'pending', 'read', etc."),
    limit: int = Query(50, ge=1, le=100),
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    query = select(Notification).where(Notification.tenant_id == ctx.tenant_id)
    if status_filter:
        query = query.where(Notification.status == status_filter)
    query = query.order_by(Notification.created_at.desc()).limit(limit)
    rows = await db.scalars(query)
    return list(rows.all())


@router.patch("/{notification_id}/read", response_model=NotificationResponse, summary="Mark notification as read")
async def mark_notification_read(
    notification_id: str,
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    notif = await db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.tenant_id == ctx.tenant_id,
        ).with_for_update()
    )
    if not notif:
        raise EntityNotFoundException("Notification", notification_id)
    notif.status = "read"
    await db.flush()
    return notif


@router.post("/read-all", summary="Mark all notifications as read")
async def mark_all_notifications_read(
    ctx: TenantContext = Depends(get_tenant_context),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        update(Notification)
        .where(Notification.tenant_id == ctx.tenant_id, Notification.status != "read")
        .values(status="read")
    )
    await db.execute(stmt)
    await db.flush()
    return {"status": "ok", "message": "All notifications marked as read."}


@router.get("/approvals", response_model=List[ApprovalResponse], summary="List approval requests")
async def list_approvals(
    status_filter: Optional[str] = Query(None, alias="status", description="'PENDING', 'APPROVED', 'REJECTED'"),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    query = select(ApprovalRequest).where(ApprovalRequest.tenant_id == ctx.tenant_id)
    if status_filter:
        query = query.where(ApprovalRequest.status == status_filter.upper())
    query = query.order_by(ApprovalRequest.created_at.desc()).limit(50)
    rows = await db.scalars(query)
    results = []
    for app in rows.all():
        resp = ApprovalResponse(
            id=app.id,
            tenant_id=app.tenant_id,
            request_type=app.request_type,
            reference_id=app.reference_id,
            requested_action=app.requested_action,
            status=app.status,
            requested_by=app.requested_by,
            approved_by=app.approved_by,
            approved_at=app.approved_at,
            expires_at=app.expires_at,
            created_at=app.created_at,
            requester_name=app.requester.name if app.requester else None,
        )
        results.append(resp)
    return results


@router.post("/approvals/{approval_id}/action", response_model=ApprovalResponse, summary="Approve or reject a request")
async def take_approval_action(
    approval_id: str,
    data: ApprovalActionRequest,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    app = await db.scalar(
        select(ApprovalRequest).where(
            ApprovalRequest.id == approval_id,
            ApprovalRequest.tenant_id == ctx.tenant_id,
        ).with_for_update()
    )
    if not app:
        raise EntityNotFoundException("Approval Request", approval_id)

    action = data.action.strip().upper()
    if action not in ("APPROVE", "REJECT"):
        raise ValidationException("Action must be 'APPROVE' or 'REJECT'.")

    app.status = "APPROVED" if action == "APPROVE" else "REJECTED"
    app.approved_by = ctx.user.id
    app.approved_at = datetime.now(timezone.utc).replace(tzinfo=None)
    await db.flush()

    return ApprovalResponse(
        id=app.id,
        tenant_id=app.tenant_id,
        request_type=app.request_type,
        reference_id=app.reference_id,
        requested_action=app.requested_action,
        status=app.status,
        requested_by=app.requested_by,
        approved_by=app.approved_by,
        approved_at=app.approved_at,
        expires_at=app.expires_at,
        created_at=app.created_at,
        requester_name=app.requester.name if app.requester else None,
    )
