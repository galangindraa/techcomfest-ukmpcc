from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import TenantContext, get_db, get_tenant_context, require_role
from app.core.security import UserRole, has_sufficient_role
from app.schemas.finance import (
    FinancialSummaryResponse,
    TransactionCreate,
    TransactionResponse,
)
from app.services.finance_service import FinanceService

router = APIRouter(prefix="/finance", tags=["Finance Management"])


@router.post("/income", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED, summary="Record business income")
async def record_income(
    data: TransactionCreate,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    data.transaction_type = "income"
    service = FinanceService(db)
    return await service.record_transaction(ctx.tenant_id, data, user_id=ctx.user.id, branch_id=ctx.branch_id)


@router.post("/expense", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED, summary="Record business expense")
async def record_expense(
    data: TransactionCreate,
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    data.transaction_type = "expense"
    service = FinanceService(db)
    return await service.record_transaction(ctx.tenant_id, data, user_id=ctx.user.id, branch_id=ctx.branch_id)


@router.get("/transactions", response_model=List[TransactionResponse], summary="List transactions")
async def list_transactions(
    transaction_type: Optional[str] = Query(None, description="'income' or 'expense'"),
    category: Optional[str] = Query(None),
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    ctx: TenantContext = Depends(require_role(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    effective_type = transaction_type
    if not has_sufficient_role(ctx.role, UserRole.ADMIN.value):
        effective_type = "income"
    service = FinanceService(db)
    return await service.list_transactions(
        tenant_id=ctx.tenant_id,
        tx_type=effective_type,
        category=category,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
        branch_id=ctx.branch_id,
    )


@router.get("/transactions/{transaction_id}", response_model=TransactionResponse, summary="Get transaction details")
async def get_transaction(
    transaction_id: str,
    ctx: TenantContext = Depends(require_role(UserRole.CASHIER)),
    db: AsyncSession = Depends(get_db),
):
    service = FinanceService(db)
    return await service.get_transaction(transaction_id, ctx.tenant_id)


@router.get("/summary", response_model=FinancialSummaryResponse, summary="Get financial summary")
async def get_financial_summary(
    start_date: datetime = Query(...),
    end_date: datetime = Query(...),
    ctx: TenantContext = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
):
    service = FinanceService(db)
    return await service.get_financial_summary(ctx.tenant_id, start_date, end_date, branch_id=ctx.branch_id)
