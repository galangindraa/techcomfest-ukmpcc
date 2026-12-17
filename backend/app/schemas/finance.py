from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class TransactionItemCreate(BaseModel):
    product_id: Optional[str] = None
    item_name: str = Field(..., min_length=1, max_length=255)
    quantity: Decimal = Field(Decimal("1.000"), gt=0)
    unit: str = Field("pcs", max_length=50)
    unit_price: Decimal = Field(..., ge=0)


class TransactionItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    product_id: Optional[str] = None
    item_name: str
    quantity: Decimal
    unit: str
    unit_price: Decimal
    subtotal: Decimal


class TransactionCreate(BaseModel):
    transaction_type: str = Field(..., description="'income' or 'expense'")
    category: str = Field("general", max_length=100)
    total_amount: Optional[Decimal] = Field(None, ge=0)
    payment_method: str = Field("cash", max_length=50)
    description: Optional[str] = None
    source: str = Field("manual", max_length=50)
    transaction_date: Optional[datetime] = None
    items: List[TransactionItemCreate] = []


class TransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    transaction_number: str
    transaction_type: str
    category: str
    total_amount: Decimal
    transaction_date: datetime
    payment_method: str
    description: Optional[str] = None
    source: str
    branch_id: Optional[str] = None
    branch_name: Optional[str] = None
    items: List[TransactionItemResponse] = []
    created_at: datetime


class FinancialSummaryResponse(BaseModel):
    total_income: Decimal
    total_expense: Decimal
    net_difference: Decimal  # Selisih pemasukan dan pengeluaran (bukan laba bersih)
    income_count: int
    expense_count: int
    period_start: datetime
    period_end: datetime
