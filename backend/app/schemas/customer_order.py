import re
from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class StoreOrderItemIn(BaseModel):
    product_id: str
    quantity: Decimal = Field(gt=0, le=1000)
    notes: Optional[str] = Field(default=None, max_length=255)

    @field_validator("quantity")
    @classmethod
    def integer_idr_quantity(cls, value: Decimal) -> Decimal:
        if value != value.to_integral_value():
            raise ValueError("Jumlah pesanan harus berupa bilangan bulat.")
        return value


class StoreOrderCreate(BaseModel):
    customer_name: str = Field(min_length=1, max_length=255)
    customer_phone: Optional[str] = Field(default="-", max_length=50)
    table_number: Optional[str] = Field(default=None, max_length=100)
    branch_id: Optional[str] = Field(default=None, max_length=60)
    fulfillment_method: str = Field(default="COUNTER_PICKUP", max_length=30)
    delivery_address: Optional[str] = Field(default=None, max_length=1000)
    delivery_area_id: Optional[str] = Field(default=None, max_length=120)
    delivery_postal_code: Optional[str] = Field(default=None, max_length=20)
    delivery_latitude: Optional[float] = None
    delivery_longitude: Optional[float] = None
    delivery_note: Optional[str] = Field(default=None, max_length=500)
    courier_company: Optional[str] = Field(default=None, max_length=60)
    courier_type: Optional[str] = Field(default=None, max_length=60)
    courier_service_name: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=1000)
    voucher_code: Optional[str] = Field(default=None, max_length=50)
    discount_amount: Optional[Decimal] = Field(default=Decimal("0.00"), ge=0)
    redeem_points: int = Field(default=0, ge=0, le=1000000)
    items: List[StoreOrderItemIn] = Field(min_length=1, max_length=50)


class StoreOrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    product_id: Optional[str]
    product_name: str
    category: Optional[str] = None
    quantity: Decimal
    unit: str
    unit_price: Decimal
    subtotal: Decimal


class StoreOrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    order_number: str
    customer_name: str
    customer_phone: str
    branch_id: Optional[str] = None
    branch_name: Optional[str] = None
    fulfillment_method: str = "COUNTER_PICKUP"
    delivery_address: Optional[str] = None
    delivery_area_id: Optional[str] = None
    delivery_postal_code: Optional[str] = None
    delivery_latitude: Optional[float] = None
    delivery_longitude: Optional[float] = None
    delivery_note: Optional[str] = None
    courier_company: Optional[str] = None
    courier_type: Optional[str] = None
    courier_service_name: Optional[str] = None
    shipping_fee: Decimal = Decimal("0.00")
    biteship_order_id: Optional[str] = None
    biteship_tracking_id: Optional[str] = None
    biteship_waybill_id: Optional[str] = None
    delivery_status: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None
    tracking_url: Optional[str] = None
    notes: Optional[str] = None
    status: str
    payment_status: str
    total_amount: Decimal
    points_redeemed: int = 0
    points_discount: Decimal = Decimal("0.00")
    created_at: datetime
    items: List[StoreOrderItemResponse] = []


class StorePaymentRequest(BaseModel):
    access_token: Optional[str] = Field(default=None, max_length=128)


class CustomerOrderStatusUpdate(BaseModel):
    status: str


class CustomerRegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    phone: str = Field(min_length=5, max_length=50)
    password: str = Field(min_length=4, max_length=128)
    email: Optional[str] = Field(default=None, max_length=255)


class CustomerRegisterOtpRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=255)
    phone: str = Field(min_length=8, max_length=50)
    password: Optional[str] = Field(default=None, max_length=128)
    email: Optional[str] = Field(default=None, max_length=255)
    google_signup_token: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("password")
    @classmethod
    def validate_strong_password_if_provided(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        if len(v) < 8:
            raise ValueError("Kata sandi minimal 8 karakter.")
        if not re.search(r"[A-Z]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu huruf kapital (A-Z).")
        if not re.search(r"[a-z]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu huruf kecil (a-z).")
        if not re.search(r"[0-9]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu angka (0-9).")
        if not re.search(r"[^A-Za-z0-9]", v):
            raise ValueError("Kata sandi harus mengandung minimal satu simbol khusus.")
        return v


class CustomerVerifyOtpRequest(BaseModel):
    phone: str = Field(min_length=8, max_length=50)
    otp_code: str = Field(min_length=6, max_length=6)


class CustomerLoginRequest(BaseModel):
    phone: str = Field(min_length=5, max_length=50)
    password: Optional[str] = Field(default=None, max_length=128)
    name: Optional[str] = Field(default=None, max_length=255)


class CustomerProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=255)
    email: Optional[str] = Field(default=None, max_length=255)
    current_password: Optional[str] = Field(default=None, max_length=128)
    new_password: Optional[str] = Field(default=None, max_length=128)
    saved_address: Optional[str] = Field(default=None, max_length=1000)
    saved_area_id: Optional[str] = Field(default=None, max_length=120)
    saved_postal_code: Optional[str] = Field(default=None, max_length=20)
    saved_latitude: Optional[float] = None
    saved_longitude: Optional[float] = None
    saved_delivery_note: Optional[str] = Field(default=None, max_length=500)


class CustomerVoucherValidateRequest(BaseModel):
    code: str
    subtotal: Decimal = Field(ge=0)
    customer_phone: Optional[str] = None


class SubscriptionCheckoutRequest(BaseModel):
    plan_id: str = Field(min_length=1, max_length=50)
    duration_months: int = Field(default=1, ge=1, le=60)
    billing_cycle: Optional[str] = None
    payment_method: str = Field(
        default="qris",
        max_length=30,
        description="Core API payment method: qris, bca_va, bni_va, bri_va, mandiri_bill, gopay",
    )

    @model_validator(mode="before")
    @classmethod
    def handle_cycle(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if not data.get("duration_months"):
                cycle = str(data.get("billing_cycle", "")).strip().upper()
                if cycle in ("YEARLY", "ANNUAL", "12"):
                    data["duration_months"] = 12
                else:
                    data["duration_months"] = 1
        return data


class CoreApiChargeRequest(BaseModel):
    access_token: Optional[str] = None
    payment_method: str = Field(default="qris", description="qris, bca_va, bni_va, bri_va, mandiri, gopay")


