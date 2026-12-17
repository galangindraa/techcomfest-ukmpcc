from datetime import datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class StoreCustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    phone_number: str = Field(min_length=5, max_length=50)
    email: Optional[str] = None


class StoreCustomerUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    membership_tier: Optional[str] = None
    points: Optional[int] = None
    is_active: Optional[bool] = None


class StoreCustomerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    name: str
    phone_number: str
    email: Optional[str] = None
    membership_tier: str
    points: int
    total_orders: int
    total_spent: Decimal
    is_active: bool
    created_at: datetime
