from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.transaction import Transaction, TransactionItem
from app.repositories.base import BaseRepository


class TransactionRepository(BaseRepository[Transaction]):
    """Data access repository for financial transactions and reporting aggregates."""

    def __init__(self, session: AsyncSession) -> None:
        super().__init__(Transaction, session)

    async def get_by_id_and_tenant(self, tx_id: str, tenant_id: str) -> Optional[Transaction]:
        stmt = (
            select(Transaction)
            .options(selectinload(Transaction.items))
            .where(
                Transaction.id == tx_id,
                Transaction.tenant_id == tenant_id,
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_number_and_tenant(
        self,
        transaction_number: str,
        tenant_id: str,
    ) -> Optional[Transaction]:
        stmt = (
            select(Transaction)
            .options(selectinload(Transaction.items))
            .where(
                Transaction.transaction_number == transaction_number,
                Transaction.tenant_id == tenant_id,
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_by_tenant(
        self,
        tenant_id: str,
        tx_type: Optional[str] = None,
        category: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        limit: int = 50,
        offset: int = 0,
        branch_id: Optional[str] = None,
    ) -> List[Transaction]:
        stmt = select(Transaction).options(selectinload(Transaction.items)).where(Transaction.tenant_id == tenant_id)
        if branch_id:
            stmt = stmt.where(Transaction.branch_id == branch_id)
        if tx_type:
            stmt = stmt.where(Transaction.transaction_type == tx_type.lower())
        if category:
            stmt = stmt.where(Transaction.category == category)
        if start_date:
            stmt = stmt.where(Transaction.transaction_date >= start_date)
        if end_date:
            stmt = stmt.where(Transaction.transaction_date <= end_date)
        stmt = stmt.order_by(Transaction.transaction_date.desc()).offset(offset).limit(limit)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_financial_aggregate(
        self,
        tenant_id: str,
        start_date: datetime,
        end_date: datetime,
        branch_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Calculates total income, total expense, and transaction counts in a given range."""
        income_conditions = [
            Transaction.tenant_id == tenant_id,
            Transaction.transaction_type == "income",
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        ]
        expense_conditions = [
            Transaction.tenant_id == tenant_id,
            Transaction.transaction_type == "expense",
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        ]
        if branch_id:
            income_conditions.append(Transaction.branch_id == branch_id)
            expense_conditions.append(Transaction.branch_id == branch_id)

        income_stmt = select(
            func.coalesce(func.sum(Transaction.total_amount), Decimal("0.00")).label("total"),
            func.count(Transaction.id).label("count"),
        ).where(*income_conditions)
        income_res = await self.session.execute(income_stmt)
        income_row = income_res.one()

        expense_stmt = select(
            func.coalesce(func.sum(Transaction.total_amount), Decimal("0.00")).label("total"),
            func.count(Transaction.id).label("count"),
        ).where(*expense_conditions)
        expense_res = await self.session.execute(expense_stmt)
        expense_row = expense_res.one()

        total_income = Decimal(str(income_row.total))
        total_expense = Decimal(str(expense_row.total))
        net_diff = total_income - total_expense

        return {
            "total_income": total_income,
            "total_expense": total_expense,
            "net_difference": net_diff,
            "income_count": int(income_row.count),
            "expense_count": int(expense_row.count),
            "period_start": start_date,
            "period_end": end_date,
        }

    async def get_expense_breakdown(
        self,
        tenant_id: str,
        start_date: datetime,
        end_date: datetime,
        branch_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Groups expenses by category and calculates percentages."""
        conditions = [
            Transaction.tenant_id == tenant_id,
            Transaction.transaction_type == "expense",
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        ]
        if branch_id:
            conditions.append(Transaction.branch_id == branch_id)
        stmt = select(
            Transaction.category,
            func.coalesce(func.sum(Transaction.total_amount), Decimal("0.00")).label("total"),
        ).where(*conditions).group_by(Transaction.category).order_by(desc("total"))

        result = await self.session.execute(stmt)
        rows = result.all()
        grand_total = sum((Decimal(str(r.total)) for r in rows), Decimal("0.00"))

        breakdown = []
        for r in rows:
            amount = Decimal(str(r.total))
            pct = float((amount / grand_total * 100).quantize(Decimal("0.01"))) if grand_total > 0 else 0.0
            breakdown.append({
                "category": r.category,
                "total_amount": amount,
                "percentage": pct,
            })
        return breakdown

    async def get_top_selling_products(
        self,
        tenant_id: str,
        start_date: datetime,
        end_date: datetime,
        limit: int = 5,
        branch_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Finds top selling products during a date range from income transactions."""
        conditions = [
            Transaction.tenant_id == tenant_id,
            Transaction.transaction_type == "income",
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        ]
        if branch_id:
            conditions.append(Transaction.branch_id == branch_id)
        stmt = select(
            TransactionItem.product_id,
            TransactionItem.item_name,
            TransactionItem.unit,
            func.sum(TransactionItem.quantity).label("quantity_sold"),
            func.sum(TransactionItem.subtotal).label("total_revenue"),
        ).join(
            Transaction, Transaction.id == TransactionItem.transaction_id
        ).where(*conditions).group_by(
            TransactionItem.product_id,
            TransactionItem.item_name,
            TransactionItem.unit,
        ).order_by(desc("total_revenue")).limit(limit)

        result = await self.session.execute(stmt)
        rows = result.all()
        return [
            {
                "product_id": r.product_id or "custom",
                "product_name": r.item_name,
                "unit": r.unit,
                "quantity_sold": Decimal(str(r.quantity_sold)),
                "total_revenue": Decimal(str(r.total_revenue)),
            }
            for r in rows
        ]
