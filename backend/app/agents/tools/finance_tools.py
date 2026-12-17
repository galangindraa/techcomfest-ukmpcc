from decimal import Decimal
from typing import Any, Dict, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from app.schemas.finance import TransactionCreate, TransactionItemCreate
from app.services.finance_service import FinanceService


async def record_expense_tool(
    session: AsyncSession,
    tenant_id: str,
    user_id: str,
    amount: float,
    category: str = "raw_material",
    description: str = "",
    product_name: Optional[str] = None,
    quantity: float = 1.0,
    unit: str = "pcs",
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Records an expense transaction in the database via FinanceService."""
    service = FinanceService(session)
    items = []
    if product_name:
        items.append(
            TransactionItemCreate(
                item_name=product_name,
                quantity=Decimal(str(quantity)),
                unit=unit,
                unit_price=Decimal(str(amount / quantity if quantity > 0 else amount)),
            )
        )

    payload = TransactionCreate(
        transaction_type="expense",
        category=category,
        total_amount=Decimal(str(amount)),
        payment_method="cash",
        description=description or f"Pengeluaran {category}",
        source="whatsapp_ai",
        items=items,
    )
    result = await service.record_transaction(tenant_id, payload, user_id=user_id, branch_id=branch_id)
    return {
        "status": "success",
        "transaction_id": result.id,
        "transaction_number": result.transaction_number,
        "type": "expense",
        "category": result.category,
        "amount": float(result.total_amount),
        "description": result.description,
        "branch_id": branch_id,
    }


async def record_income_tool(
    session: AsyncSession,
    tenant_id: str,
    user_id: str,
    amount: float,
    description: str = "Penjualan harian",
    product_id: Optional[str] = None,
    product_name: Optional[str] = None,
    quantity: float = 1.0,
    branch_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Records an income transaction in the database via FinanceService."""
    service = FinanceService(session)
    items = []
    if product_name:
        items.append(
            TransactionItemCreate(
                product_id=product_id,
                item_name=product_name,
                quantity=Decimal(str(quantity)),
                unit="cup",
                unit_price=Decimal(str(amount / quantity if quantity > 0 else amount)),
            )
        )

    payload = TransactionCreate(
        transaction_type="income",
        category="sales",
        total_amount=Decimal(str(amount)),
        payment_method="qris",
        description=description,
        source="whatsapp_ai",
        items=items,
    )
    result = await service.record_transaction(tenant_id, payload, user_id=user_id, branch_id=branch_id)
    return {
        "status": "success",
        "transaction_number": result.transaction_number,
        "type": "income",
        "amount": float(result.total_amount),
        "description": result.description,
        "branch_id": branch_id,
    }
