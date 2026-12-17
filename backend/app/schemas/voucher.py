from datetime import datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class VoucherCreate(BaseModel):
    code: str = Field(min_length=2, max_length=50)
    title: str = Field(min_length=2, max_length=255)
    description: Optional[str] = None
    discount_type: str = Field(default="PERCENT")  # "PERCENT" or "FIXED"
    discount_value: Decimal = Field(gt=0)
    min_order: Decimal = Field(default=Decimal("0.00"), ge=0)
    max_discount: Optional[Decimal] = Field(default=None, ge=0)
    usage_limit: Optional[int] = Field(default=None, gt=0)
    is_active: bool = True
    expires_at: Optional[datetime] = None


class VoucherUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    discount_type: Optional[str] = None
    discount_value: Optional[Decimal] = None
    min_order: Optional[Decimal] = None
    max_discount: Optional[Decimal] = None
    usage_limit: Optional[int] = None
    is_active: Optional[bool] = None
    expires_at: Optional[datetime] = None


class VoucherResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    code: str
    title: str
    description: Optional[str] = None
    discount_type: str
    discount_value: Decimal
    min_order: Decimal
    max_discount: Optional[Decimal] = None
    usage_limit: Optional[int] = None
    usage_count: int = 0
    is_active: bool
    expires_at: Optional[datetime] = None
    created_at: datetime
