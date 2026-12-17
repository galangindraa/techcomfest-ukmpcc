from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class SupplierCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    contact_person: Optional[str] = None
    phone_number: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None


class SupplierResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    name: str
    contact_person: Optional[str] = None
    phone_number: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


class SupplierProductCreate(BaseModel):
    product_id: str = Field(...)
    supplier_price: Decimal = Field(..., ge=0)
    minimum_order_quantity: Decimal = Field(Decimal("1.000"), gt=0)
    estimated_lead_time_days: int = Field(1, ge=1)


class SupplierProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    supplier_id: str
    product_id: str
    product_name: Optional[str] = None
    supplier_price: Decimal
    minimum_order_quantity: Decimal
    estimated_lead_time_days: int


class PurchaseOrderItemCreate(BaseModel):
    product_id: str = Field(...)
    quantity: Decimal = Field(..., gt=0)
    unit_price: Optional[Decimal] = Field(None, ge=0)


class PurchaseOrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    product_id: str
    product_name: Optional[str] = None
    quantity: Decimal
    unit_price: Decimal
    subtotal: Decimal


class PurchaseOrderCreate(BaseModel):
    supplier_id: str = Field(...)
    items: List[PurchaseOrderItemCreate] = Field(..., min_length=1)
    notes: Optional[str] = None


class PurchaseOrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    supplier_id: str
    supplier_name: Optional[str] = None
    order_number: str
    status: str
    total_amount: Decimal
    requested_by: str
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    ordered_at: Optional[datetime] = None
    received_at: Optional[datetime] = None
    items: List[PurchaseOrderItemResponse] = []
    created_at: datetime
