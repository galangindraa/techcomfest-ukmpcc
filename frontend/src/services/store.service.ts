import { apiClient } from "./api-client";
import { CustomerProfile, StoreVoucher } from "@/types/api";
import { useCustomerStore } from "@/stores/customer.store";

function customerAuthHeaders() {
  const token = useCustomerStore.getState().customerToken;
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

export interface StorefrontResponse {
  business: {
    id: string;
    name: string;
    address?: string;
    logo_url?: string;
    store_whatsapp?: string;
    store_accent_color?: string;
    store_text_color?: string;
    store_page_bg?: string;
    store_header_bg?: string;
    store_layout?: string;
    store_hours?: string;
    store_description?: string;
  };
  name?: string;
  business_name: string;
  logo_url?: string;
  promo_banner_url?: string | null;
  description?: string;
  address?: string;
  opening_hours?: string;
  whatsapp?: string;
  store_accent_color?: string;
  accent_color?: string;
  store_text_color?: string;
  text_color?: string;
  store_page_bg?: string;
  page_bg?: string;
  store_header_bg?: string;
  header_bg?: string;
  store_layout?: string;
  store_hours?: string;
  store_description?: string;
  payment_enabled: boolean;
  delivery_enabled?: boolean;
  delivery_origin_area?: string | null;
  client_key?: string | null;
  environment?: string;
  active_voucher_count?: number;
  has_active_vouchers?: boolean;
  selected_branch_id?: string | null;
  selected_branch_name?: string | null;
  branches?: Array<{
    id: string;
    name: string;
    code?: string | null;
    address?: string | null;
    phone_number?: string | null;
    is_main?: boolean;
  }>;
  products: any[];
}

export interface PublicStoreDirectoryItem {
  id: string;
  business_name: string;
  business_type: string;
  logo_url?: string | null;
  promo_banner_url?: string | null;
  store_accent_color?: string | null;
  store_hours?: string | null;
  store_description?: string | null;
  business_address?: string | null;
  branches_count?: number;
  online_store_enabled?: boolean;
  slug: string;
}

export interface SplitBillShareItem {
  name: string;
  quantity: number;
  subtotal: number;
}

export interface SplitBillShare {
  id: string;
  share_number: number;
  label: string;
  amount: number;
  items: SplitBillShareItem[];
  status: "PENDING" | "PAID" | "CANCELLED" | string;
  payment_method?: string | null;
  paid_by_name?: string | null;
  paid_at?: string | null;
}

export interface SplitBillRoom {
  split_code: string;
  split_mode: "EQUAL" | "BY_ITEM" | string;
  share_url: string;
  deep_link_url: string;
  order_id: string;
  order_number: string;
  order_status: string;
  payment_status: string;
  customer_name: string;
  fulfillment_method?: string;
  table_label?: string;
  branch_id?: string | null;
  branch_name?: string | null;
  business_slug: string;
  business_name: string;
  logo_url?: string | null;
  accent_color: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  paid_count: number;
  total_shares: number;
  all_paid: boolean;
  created_at?: string | null;
  items: Array<{
    id: string;
    product_name: string;
    quantity: number;
    unit: string;
    unit_price: number;
    subtotal: number;
  }>;
  shares: SplitBillShare[];
}

export const storeService = {
  async listDirectory(): Promise<PublicStoreDirectoryItem[]> {
    const res = await apiClient.get<PublicStoreDirectoryItem[]>("/store/directory/list");
    return res.data;
  },

  async getStorefront(businessSlug: string, branchId?: string | null): Promise<StorefrontResponse> {
    const res = await apiClient.get<StorefrontResponse>(`/store/${businessSlug}`, {
      params: branchId ? { branch_id: branchId } : undefined,
    });
    return res.data;
  },

  async customerRegister(
    businessSlug: string,
    data: { name: string; phone: string; password: string; email?: string }
  ): Promise<{ status: string; message: string; customer: CustomerProfile; token: string; vouchers: StoreVoucher[] }> {
    const res = await apiClient.post(`/store/${businessSlug}/customer/register`, data);
    return res.data;
  },

  async requestOtp(
    businessSlug: string,
    data: {
      name?: string;
      phone: string;
      password?: string;
      email?: string;
      google_signup_token?: string;
    }
  ): Promise<{
    status: string;
    message: string;
    phone: string;
    waha_sent: boolean;
    dev_otp_code?: string | null;
  }> {
    const res = await apiClient.post(`/store/${businessSlug}/customer/register/request-otp`, data);
    return res.data;
  },

  async verifyOtp(
    businessSlug: string,
    data: { phone: string; otp_code: string }
  ): Promise<{ status: string; message: string; customer: CustomerProfile; token: string; vouchers: StoreVoucher[] }> {
    const res = await apiClient.post(`/store/${businessSlug}/customer/register/verify-otp`, data);
    return res.data;
  },

  async customerLogin(
    businessSlug: string,
    data: { phone: string; password?: string; name?: string }
  ): Promise<{ status: string; message: string; customer: CustomerProfile; token: string; vouchers: StoreVoucher[] }> {
    const res = await apiClient.post(`/store/${businessSlug}/customer/login`, data);
    return res.data;
  },

  async globalCustomerLogin(
    data: { phone: string; password: string }
  ): Promise<{ status: string; message: string; customer: CustomerProfile; token: string; vouchers: StoreVoucher[] }> {
    const res = await apiClient.post("/store/global/customer/login", data);
    return res.data;
  },

  async globalCustomerMe(): Promise<{ status: string; customer: CustomerProfile }> {
    const res = await apiClient.get("/store/global/customer/me", {
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async initWhatsAppLogin(businessSlug?: string): Promise<{
    status: string;
    challenge_id: string;
    bot_phone: string;
    message_text: string;
    wa_url: string;
    expires_in_seconds: number;
  }> {
    const res = await apiClient.post("/store/auth/wa/init", {
      business_slug: businessSlug || undefined,
    });
    return res.data;
  },

  async checkWhatsAppLoginStatus(
    challengeId: string,
    businessSlug?: string
  ): Promise<{
    status: "PENDING" | "VERIFIED" | "EXPIRED";
    message?: string;
    customer?: CustomerProfile;
    token?: string;
    vouchers?: StoreVoucher[];
  }> {
    const res = await apiClient.get(`/store/auth/wa/status/${encodeURIComponent(challengeId)}`, {
      params: businessSlug ? { business_slug: businessSlug } : undefined,
    });
    return res.data;
  },

  async getCustomerProfile(
    businessSlug: string,
    params: { phone?: string; customer_id?: string }
  ): Promise<{ status: string; customer: CustomerProfile; vouchers: StoreVoucher[] }> {
    const res = await apiClient.get(`/store/${businessSlug}/customer/profile`, {
      params,
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async updateCustomerProfile(
    businessSlug: string,
    data: {
      name?: string;
      email?: string;
      saved_address?: string;
      saved_area_id?: string;
      saved_postal_code?: string;
      saved_latitude?: number;
      saved_longitude?: number;
      saved_delivery_note?: string;
    }
  ): Promise<{ status: string; message: string; customer: CustomerProfile }> {
    const res = await apiClient.patch(`/store/${businessSlug}/customer/profile`, data, {
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async getCustomerOrders(
    businessSlug: string,
    params: { phone?: string; customer_id?: string }
  ): Promise<{
    status: string;
    phone: string;
    active_orders: import("@/types/api").CustomerHistoryOrder[];
    past_orders: import("@/types/api").CustomerHistoryOrder[];
    total: number;
  }> {
    const res = await apiClient.get(`/store/${businessSlug}/customer/orders`, {
      params,
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async getVouchers(
    businessSlug: string,
    params?: { phone?: string; customer_id?: string }
  ): Promise<{ vouchers: StoreVoucher[] }> {
    const res = await apiClient.get<{ vouchers: StoreVoucher[] }>(
      `/store/${businessSlug}/vouchers`,
      { params, headers: customerAuthHeaders() }
    );
    return res.data;
  },

  async validateVoucher(
    businessSlug: string,
    data: { code: string; subtotal: number; customer_phone?: string }
  ): Promise<{
    valid: boolean;
    code: string;
    title: string;
    discount_amount: number;
    final_subtotal: number;
    message: string;
  }> {
    const res = await apiClient.post(`/store/${businessSlug}/vouchers/validate`, data);
    return res.data;
  },

  async createCustomerOrder(
    businessSlug: string,
    data: {
      customer_name: string;
      customer_phone?: string;
      table_number?: string;
      branch_id?: string;
      fulfillment_method?: "COUNTER_PICKUP" | "DELIVERY";
      delivery_address?: string;
      delivery_area_id?: string;
      delivery_postal_code?: string;
      delivery_latitude?: number;
      delivery_longitude?: number;
      delivery_note?: string;
      courier_company?: string;
      courier_type?: string;
      courier_service_name?: string;
      notes?: string;
      voucher_code?: string;
      items: Array<{ product_id: string; quantity: number; notes?: string }>;
    }
  ): Promise<{ id: string; order_number: string; access_token: string; total_amount: number; shipping_fee?: number; fulfillment_method?: string; status: string }> {
    const res = await apiClient.post(`/store/${businessSlug}/orders`, data);
    return res.data;
  },

  async createOrderPayment(
    orderId: string,
    data?: { access_token?: string }
  ): Promise<{ snap_token: string; redirect_url: string; client_key: string }> {
    const res = await apiClient.post(`/store/orders/${orderId}/payment`, data, {
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async getOrderStatus(orderId: string, accessToken: string) {
    const res = await apiClient.get(`/store/orders/${orderId}/status`, {
      params: { access_token: accessToken },
    });
    return res.data;
  },

  async syncOrderPayment(orderId: string, accessToken?: string) {
    const payload = accessToken ? { access_token: accessToken } : undefined;
    const res = await apiClient.post(`/store/orders/${orderId}/sync-payment`, payload, {
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async chargeCoreApiPayment(
    orderId: string,
    data: { access_token?: string; payment_method: string }
  ): Promise<{
    payment_id: string;
    order_id: string;
    payment_type: string;
    payment_method: string;
    status: string;
    amount: number;
    currency: string;
    qr_code_url?: string;
    qr_string?: string;
    va_numbers?: Array<{ bank: string; va_number: string }>;
    bill_key?: string;
    biller_code?: string;
    expiry_time?: string;
    actions?: any[];
  }> {
    const res = await apiClient.post(`/store/orders/${orderId}/charge`, data, {
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async createOrderSplitBill(
    orderId: string,
    data: {
      access_token?: string;
      mode: "EQUAL" | "BY_ITEM";
      participants?: number;
      participant_names?: string[];
      shares?: Array<{
        label: string;
        amount: number;
        items?: SplitBillShareItem[];
      }>;
    }
  ): Promise<SplitBillRoom> {
    const res = await apiClient.post<SplitBillRoom>(`/store/orders/${orderId}/split`, data, {
      headers: customerAuthHeaders(),
    });
    return res.data;
  },

  async getSplitBillRoom(splitCode: string): Promise<SplitBillRoom> {
    const res = await apiClient.get<SplitBillRoom>(
      `/store/split/${encodeURIComponent(splitCode.trim().toUpperCase())}`
    );
    return res.data;
  },

  async chargeSplitBillShare(
    splitCode: string,
    shareId: string,
    data: { payment_method: string; payer_name?: string }
  ): Promise<{
    payment_id: string;
    order_id: string;
    payment_type: string;
    payment_method: string;
    status: string;
    amount: number;
    currency: string;
    qr_code_url?: string;
    qr_string?: string;
    va_numbers?: Array<{ bank: string; va_number: string }>;
    bill_key?: string;
    biller_code?: string;
    expiry_time?: string;
    actions?: any[];
  }> {
    const res = await apiClient.post(
      `/store/split/${encodeURIComponent(splitCode.trim().toUpperCase())}/shares/${shareId}/charge`,
      data
    );
    return res.data;
  },

  async syncSplitBillSharePayment(
    splitCode: string,
    shareId: string
  ): Promise<{
    share_id: string;
    share_status: string;
    payment_status: string;
    all_paid: boolean;
    order_status: string;
    room: SplitBillRoom;
  }> {
    const res = await apiClient.post(
      `/store/split/${encodeURIComponent(splitCode.trim().toUpperCase())}/shares/${shareId}/sync-payment`
    );
    return res.data;
  },

  async listOrders(params?: { limit?: number; offset?: number; tenant_id?: string }) {
    const res = await apiClient.get("/orders", { params });
    const data = res.data;
    const items = Array.isArray(data) ? data : (data?.items || []);
    return { items, total: items.length };
  },

  async updateOrderStatus(orderId: string, status: string) {
    const res = await apiClient.patch(`/orders/${orderId}/status`, { status });
    return res.data;
  },

  async getKdsToken(
    tenantId: string,
    branchId?: string | null
  ): Promise<{ kds_token: string; expires_in?: number; branch_id?: string | null }> {
    const res = await apiClient.get<{ kds_token: string; expires_in?: number; branch_id?: string | null }>(
      `/tenants/${tenantId}/kds-token`,
      { params: branchId ? { branch_id: branchId } : undefined }
    );
    return res.data;
  },

  async getKdsOrders(
    businessSlug: string,
    kdsToken?: string,
    branchId?: string | null
  ): Promise<any[]> {
    const res = await apiClient.get<any[]>(`/store/${businessSlug}/kds/orders`, {
      params: branchId ? { branch_id: branchId } : undefined,
      headers: kdsToken ? { "X-KDS-Token": kdsToken } : undefined,
    });
    return res.data;
  },

  async updateKdsOrderStatus(
    businessSlug: string,
    orderId: string,
    status: string,
    kdsToken?: string
  ): Promise<any> {
    const res = await apiClient.patch(
      `/store/${businessSlug}/kds/orders/${orderId}/status`,
      { status },
      { headers: kdsToken ? { "X-KDS-Token": kdsToken } : undefined }
    );
    return res.data;
  },

  async getSubscriptionStatus() {
    try {
      const res = await apiClient.get("/subscriptions/status");
      return res.data;
    } catch {
      return { has_active_subscription: false, status: "INACTIVE", tier: "FREE" };
    }
  },
};
