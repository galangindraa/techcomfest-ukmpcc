import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import EntityNotFoundException, ValidationException
from app.models.branch import Branch
from app.models.transaction import Transaction, TransactionItem
from app.repositories.transaction_repo import TransactionRepository
from app.schemas.finance import (
    FinancialSummaryResponse,
    TransactionCreate,
    TransactionResponse,
)
from app.services.inventory_service import InventoryService


class FinanceService:
    """Manages income, expense records, transaction items, and stock linking."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.repo = TransactionRepository(session)
        self.inventory_service = InventoryService(session)

    def _generate_transaction_number(self, prefix: str) -> str:
        wib_now = datetime.now(timezone(timedelta(hours=7)))
        date_str = wib_now.strftime("%Y%m%d")
        rand_str = uuid.uuid4().hex[:6].upper()
        return f"{prefix}-{date_str}-{rand_str}"

    async def record_transaction(
        self,
        tenant_id: str,
        data: TransactionCreate,
        user_id: Optional[str] = None,
        trusted_total: Optional[Decimal] = None,
        branch_id: Optional[str] = None,
    ) -> TransactionResponse:
        """
        Records an income or expense transaction with items.
        Automatically links sales items to recipe stock deduction.
        """
        tx_type = data.transaction_type.lower().strip()
        if tx_type not in ("income", "expense"):
            raise ValidationException("Transaction type must be 'income' or 'expense'.")

        prefix = "IN" if tx_type == "income" else "EX"
        tx_number = self._generate_transaction_number(prefix)

        # Calculate items & total amount
        calculated_total = Decimal("0.00")
        items_to_create = []

        for item_data in data.items:
            subtotal = item_data.quantity * item_data.unit_price
            calculated_total += subtotal
            items_to_create.append((item_data, subtotal))

        # Trusted server callers (e.g. discounted online orders) pass trusted_total;
        # public API callers always compute total from items when items exist.
        if trusted_total is not None:
            final_total = trusted_total
        else:
            final_total = data.total_amount if (data.total_amount is not None and not items_to_create) else calculated_total

        transaction = Transaction(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            transaction_number=tx_number,
            transaction_type=tx_type,
            category=data.category.strip() if data.category else "general",
            total_amount=final_total,
            transaction_date=data.transaction_date or datetime.now(timezone.utc).replace(tzinfo=None),
            payment_method=data.payment_method,
            description=data.description,
            source=data.source,
            created_by=user_id,
            branch_id=branch_id,
        )
        transaction = await self.repo.create(transaction)

        for item_data, subtotal in items_to_create:
            tx_item = TransactionItem(
                id=str(uuid.uuid4()),
                transaction_id=transaction.id,
                product_id=item_data.product_id,
                item_name=item_data.item_name.strip(),
                quantity=item_data.quantity,
                unit=item_data.unit,
                unit_price=item_data.unit_price,
                subtotal=subtotal,
            )
            self.session.add(tx_item)

            # If this is a sale (income) and has a product_id, trigger stock deduction
            if tx_type == "income" and item_data.product_id:
                await self.inventory_service.deduct_recipe_ingredients_for_sale(
                    tenant_id=tenant_id,
                    product_id=item_data.product_id,
                    quantity_sold=item_data.quantity,
                    transaction_id=transaction.id,
                    user_id=user_id,
                    branch_id=branch_id,
                )

        await self.session.flush()
        return await self.get_transaction(transaction.id, tenant_id)

    async def get_transaction(self, tx_id: str, tenant_id: str) -> TransactionResponse:
        tx = await self.repo.get_by_id_and_tenant(tx_id, tenant_id)
        if not tx:
            raise EntityNotFoundException("Transaction", tx_id)
        resp = TransactionResponse.model_validate(tx)
        if tx.branch_id:
            b_name = await self.session.scalar(
                select(Branch.name).where(Branch.id == tx.branch_id, Branch.tenant_id == tenant_id)
            )
            resp.branch_name = b_name
        return resp

    async def list_transactions(
        self,
        tenant_id: str,
        tx_type: Optional[str] = None,
        category: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        limit: int = 50,
        offset: int = 0,
        branch_id: Optional[str] = None,
    ) -> List[TransactionResponse]:
        txs = await self.repo.list_by_tenant(
            tenant_id=tenant_id,
            tx_type=tx_type,
            category=category,
            start_date=start_date,
            end_date=end_date,
            limit=limit,
            offset=offset,
            branch_id=branch_id,
        )
        branch_ids = {t.branch_id for t in txs if t.branch_id}
        branch_map = {}
        if branch_ids:
            b_rows = (
                await self.session.execute(
                    select(Branch.id, Branch.name).where(
                        Branch.tenant_id == tenant_id,
                        Branch.id.in_(branch_ids),
                    )
                )
            ).all()
            branch_map = {r.id: r.name for r in b_rows}

        responses: List[TransactionResponse] = []
        for t in txs:
            item = TransactionResponse.model_validate(t)
            if t.branch_id:
                item.branch_name = branch_map.get(t.branch_id)
            responses.append(item)
        return responses

    async def get_financial_summary(
        self,
        tenant_id: str,
        start_date: datetime,
        end_date: datetime,
        branch_id: Optional[str] = None,
    ) -> FinancialSummaryResponse:
        """Computes total income, total expense, and transaction count in range."""
        agg = await self.repo.get_financial_aggregate(tenant_id, start_date, end_date, branch_id=branch_id)
        return FinancialSummaryResponse(**agg)
