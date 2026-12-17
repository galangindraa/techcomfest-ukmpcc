from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel, Field


class POSItemRequest(BaseModel):
    product_id: Optional[str] = None
    name: Optional[str] = Field(None, max_length=255, description="Nama item manual jika tanpa product_id")
    quantity: Decimal = Field(..., gt=0, description="Quantity sold")
    unit_price: Decimal = Field(..., ge=0, description="Price per unit")
    notes: Optional[str] = None


class POSCheckoutRequest(BaseModel):
    items: List[POSItemRequest] = Field(..., min_length=1)
    payment_method: str = Field("cash", description="cash, qris, debit, credit, transfer")
    cash_received: Optional[Decimal] = Field(None, ge=0, description="Amount received for cash payments")
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_id: Optional[str] = None
    redeem_points: int = Field(default=0, ge=0, le=1000000)
    voucher_code: Optional[str] = Field(default=None, max_length=50)
    notes: Optional[str] = None


class POSReceiptItem(BaseModel):
    product_id: Optional[str] = None
    product_name: str
    quantity: Decimal
    unit: str
    unit_price: Decimal
    subtotal: Decimal
    notes: Optional[str] = None


class POSCheckoutResponse(BaseModel):
    transaction_id: str
    transaction_number: str
    transaction_date: str
    total_amount: Decimal
    cash_received: Optional[Decimal] = None
    change_amount: Optional[Decimal] = None
    payment_method: str
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    points_earned: Optional[int] = None
    points_redeemed: int = 0
    points_discount: Decimal = Decimal("0.00")
    voucher_code: Optional[str] = None
    voucher_discount: Decimal = Decimal("0.00")
    customer_points: Optional[int] = None
    cashier_name: str
    items: List[POSReceiptItem]
    message: str = "Transaksi kasir berhasil dicatat dan stok telah disesuaikan."


class POSProductItem(BaseModel):
    id: str
    name: str
    sku: Optional[str] = None
    category: str
    product_type: str
    unit: str
    selling_price: Decimal
    current_stock: Decimal
    has_recipe: bool
    is_available: bool
    max_producible: int = 0
    image_url: Optional[str] = None


class POSPaymentGatewayStatus(BaseModel):
    is_connected: bool
    provider: str = "midtrans"
    environment: Optional[str] = None
    merchant_id: Optional[str] = None
    client_key: Optional[str] = None


class POSSnapPaymentRequest(BaseModel):
    items: List[POSItemRequest] = Field(..., min_length=1)
    payment_method: str = Field("qris", description="qris or ewallet")
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_id: Optional[str] = None
    redeem_points: int = Field(default=0, ge=0, le=1000000)
    voucher_code: Optional[str] = Field(default=None, max_length=50)
    notes: Optional[str] = None


class POSSnapPaymentResponse(BaseModel):
    payment_id: str
    order_id: str
    snap_token: str
    client_key: str
    environment: str
    total_amount: Decimal


class POSCoreApiChargeResponse(BaseModel):
    payment_id: str
    order_id: str
    payment_type: str = "qris"
    payment_method: str = "qris"
    status: str
    amount: Decimal
    currency: str = "IDR"
    qr_code_url: Optional[str] = None
    qr_string: Optional[str] = None
    expiry_time: Optional[str] = None


class POSVerifyPaymentRequest(BaseModel):
    payment_id: str
    items: List[POSItemRequest] = Field(..., min_length=1)
    payment_method: str = Field("qris", description="qris, ewallet, etc.")
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_id: Optional[str] = None
    redeem_points: int = Field(default=0, ge=0, le=1000000)
    voucher_code: Optional[str] = Field(default=None, max_length=50)
    notes: Optional[str] = None

