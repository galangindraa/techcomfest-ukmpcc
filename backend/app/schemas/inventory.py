from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


class ProductCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    sku: Optional[str] = Field(None, max_length=100)
    category: str = Field("general", max_length=100)
    description: Optional[str] = None
    image_url: Optional[str] = None
    product_type: str = Field("raw_material", max_length=50)
    unit: str = Field("pcs", max_length=50)
    selling_price: Decimal = Field(Decimal("0.00"), ge=0)
    purchase_price: Decimal = Field(Decimal("0.00"), ge=0)
    initial_stock: Decimal = Field(Decimal("0.000"), ge=0)
    minimum_stock: Decimal = Field(Decimal("0.000"), ge=0)
    is_delivery_available: bool = True


class ProductUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    sku: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    unit: Optional[str] = Field(None, max_length=50)
    selling_price: Optional[Decimal] = Field(None, ge=0)
    purchase_price: Optional[Decimal] = Field(None, ge=0)
    minimum_stock: Optional[Decimal] = Field(None, ge=0)
    is_active: Optional[bool] = None
    is_delivery_available: Optional[bool] = None


class ProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    name: str
    sku: Optional[str] = None
    category: str
    description: Optional[str] = None
    image_url: Optional[str] = None
    product_type: str
    unit: str
    selling_price: Decimal
    purchase_price: Decimal
    current_stock: Decimal
    minimum_stock: Decimal
    is_active: bool
    is_delivery_available: bool = True
    created_at: datetime
    updated_at: datetime


class StockAdjustmentRequest(BaseModel):
    quantity: Decimal = Field(..., description="Quantity to add, reduce, or adjust")
    notes: Optional[str] = Field(None, description="Reason for stock movement")
    reference_type: Optional[str] = Field("manual", max_length=50)
    reference_id: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def accept_actual_stock_alias(cls, data: Any) -> Any:
        if isinstance(data, dict) and data.get("quantity") is None and data.get("actual_stock") is not None:
            data["quantity"] = data["actual_stock"]
        return data


class InventoryMovementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    tenant_id: str
    product_id: str
    product_name: Optional[str] = None
    movement_type: str
    quantity: Decimal
    previous_stock: Decimal
    new_stock: Decimal
    reference_type: Optional[str] = None
    reference_id: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


class StockAlertResponse(BaseModel):
    product_id: str
    product_name: str
    current_stock: Decimal
    minimum_stock: Decimal
    unit: str
    alert_level: str  # "out_of_stock", "critical", "low"
    message: str


class RecipeItemCreate(BaseModel):
    ingredient_id: str = Field(..., description="Raw material product ID")
    quantity_required: Decimal = Field(..., gt=0)
    unit: str = Field("gram", max_length=50)


class RecipeItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    ingredient_id: str
    ingredient_name: Optional[str] = None
    quantity_required: Decimal
    unit: str


class RecipeCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: Optional[str] = None
    items: List[RecipeItemCreate] = []


class RecipeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    product_id: str
    name: str
    description: Optional[str] = None
    items: List[RecipeItemResponse] = []
    created_at: datetime


class StockDepletionPrediction(BaseModel):
    product_id: str
    product_name: str
    current_stock: Decimal
    minimum_stock: Decimal
    unit: str
    average_daily_consumption: Decimal
    estimated_days_left: Optional[float] = None
    will_deplete_in_window: bool
    recommended_reorder_quantity: Decimal
    alert_level: str  # "healthy", "warning", "critical", "depleted"
    message: str

