from datetime import datetime
from decimal import Decimal
from typing import List
from pydantic import BaseModel


class TopSellingProductResponse(BaseModel):
    product_id: str
    product_name: str
    quantity_sold: Decimal
    unit: str
    total_revenue: Decimal


class ExpenseBreakdownResponse(BaseModel):
    category: str
    total_amount: Decimal
    percentage: float


class PeriodicReportResponse(BaseModel):
    period_type: str  # "daily", "weekly", "monthly"
    period_label: str
    start_date: datetime
    end_date: datetime
    total_income: Decimal
    total_expense: Decimal
    net_difference: Decimal
    total_transactions: int
    income_transactions_count: int
    expense_transactions_count: int
    top_products: List[TopSellingProductResponse] = []
    expense_breakdown: List[ExpenseBreakdownResponse] = []
