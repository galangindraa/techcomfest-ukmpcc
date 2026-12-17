export type UserRole = "OWNER" | "ADMIN" | "CASHIER" | "STAFF" | "KITCHEN";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole | string;
  tenant_id: string;
  is_email_verified?: boolean;
  email_verified_at?: string | null;
  is_superadmin?: boolean;
  is_platform_owner?: boolean;
}

export interface Tenant {
  id: string;
  business_name: string;
  business_slug?: string;
  logo_url?: string;
  promo_banner_url?: string | null;
  currency?: string;
  role?: string;
  assigned_branch_id?: string | null;
  assigned_branch_name?: string | null;
  store_whatsapp?: string;
  store_tables?: string | null;
  store_accent_color?: string;
  store_text_color?: string;
  store_layout?: string;
  store_hours?: string;
  store_description?: string;
  store_header_bg?: string;
  store_page_bg?: string;
  store_fulfillment_method?: string;
  og_title?: string | null;
  og_description?: string | null;
  og_image_url?: string | null;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
  tenant: Tenant;
  verification_sent?: boolean;
  dev_verification_link?: string | null;
  dev_otp_code?: string | null;
}

export interface AuthActionResponse {
  status: string;
  message: string;
  email_sent: boolean;
  dev_link?: string | null;
  dev_otp_code?: string | null;
}

export interface ProductItem {
  id: string;
  tenant_id?: string;
  name: string;
  sku: string;
  category: string;
  product_type: "raw_material" | "finished_goods" | "retail" | "service" | string;
  description?: string | null;
  image_url?: string | null;
  price: number;
  cost_price: number;
  current_stock: number;
  min_stock: number;
  unit: string;
  is_active?: boolean;
  is_delivery_available?: boolean;
  has_recipe?: boolean;
}

export interface RecipeItem {
  id?: string;
  product_id?: string;
  ingredient_id: string;
  ingredient_name?: string;
  quantity_required: number;
  unit: string;
}

export interface POSProductItem {
  id: string;
  name: string;
  sku?: string | null;
  category: string;
  product_type?: string;
  unit: string;
  price: number;
  current_stock?: number;
  in_stock?: boolean;
  max_producible?: number;
  recipe_available?: boolean;
  is_delivery_available?: boolean;
  image_url?: string | null;
  description?: string | null;
}

export interface CartItem {
  id: string;
  product_id?: string;
  name: string;
  price: number;
  quantity: number;
  category?: string;
  notes?: string;
  temperature?: "Dingin" | "Panas";
  sugar?: string;
  ice?: string;
  image_url?: string | null;
}

export interface POSReceiptItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  subtotal: number;
  notes?: string | null;
}

export interface POSCheckoutResponse {
  transaction_id?: string;
  order_id?: string;
  transaction_number: string;
  transaction_date?: string;
  created_at?: string;
  total_amount: number;
  amount_paid?: number;
  cash_received?: number | null;
  change?: number | null;
  change_amount?: number | null;
  payment_method: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  points_earned?: number | null;
  customer_points?: number | null;
  cashier_name?: string;
  items: POSReceiptItem[];
  message?: string;
}

export interface POSPaymentGatewayStatus {
  is_connected: boolean;
  provider?: string;
  environment?: string;
  merchant_id?: string;
  client_key?: string;
}

export interface POSSnapPaymentResponse {
  payment_id: string;
  order_id: string;
  snap_token: string;
  client_key: string;
  environment: string;
  total_amount: number;
}

export interface AttendanceRecord {
  id: string;
  tanggal: string;
  nama: string;
  jamMasuk: string;
  jamPulang: string;
  status: "Hadir" | "Pulang";
}

export interface TableOrderMock {
  id: string;
  tableNumber: string;
  totalOrders: number;
  capacity?: number;
  status: "Kosong" | "Terisi" | "Reserved";
  items: Array<{
    name: string;
    qty: number;
    price: number;
    status: "Served" | "Pending" | "Cooking" | "Payed";
  }>;
}

export interface StoreVoucher {
  code: string;
  title: string;
  description: string;
  discount_type: "PERCENT" | "FIXED";
  discount_value: number;
  min_order: number;
  max_discount: number;
}

export interface CustomerProfile {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  membership_tier: string;
  points: number;
  total_orders?: number;
  total_spent?: number;
  joined_at?: string;
  has_password?: boolean;
  saved_address?: string;
  saved_area_id?: string;
  saved_postal_code?: string;
  saved_latitude?: number | null;
  saved_longitude?: number | null;
  saved_delivery_note?: string;
}

export interface CustomerOrderItemDetail {
  id: string;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  subtotal: number;
}

export interface CustomerHistoryOrder {
  id: string;
  order_number: string;
  created_at: string;
  status: string;
  status_label: string;
  payment_status: string;
  fulfillment_method: string;
  table_number?: string;
  notes?: string;
  total_amount: number;
  shipping_fee?: number;
  courier_company?: string | null;
  courier_service_name?: string | null;
  delivery_status?: string | null;
  delivery_address?: string | null;
  biteship_order_id?: string | null;
  biteship_waybill_id?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  tracking_url?: string | null;
  split_code?: string | null;
  split_mode?: string | null;
  items: CustomerOrderItemDetail[];
}
