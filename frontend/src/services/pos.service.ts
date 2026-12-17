import { apiClient } from "./api-client";
import {
  POSCheckoutResponse,
  POSPaymentGatewayStatus,
  POSProductItem,
  POSSnapPaymentResponse,
} from "@/types/api";

export const posService = {
  async getProducts(): Promise<POSProductItem[]> {
    const res = await apiClient.get<any[]>("/pos/products");
    return res.data.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      category: p.category || "Makanan",
      product_type: p.product_type,
      unit: p.unit || "porsi",
      price: Number(p.selling_price ?? p.price ?? 0),
      current_stock: Number(p.current_stock ?? 0),
      in_stock: p.is_available ?? p.in_stock ?? true,
      max_producible: p.max_producible ?? 50,
      image_url: p.image_url,
    }));
  },

  async checkout(data: {
    items: Array<{ product_id?: string; name?: string; quantity: number; unit_price: number; notes?: string }>;
    payment_method: string;
    cash_received?: number;
    customer_name?: string;
    customer_phone?: string;
    customer_id?: string;
    redeem_points?: number;
    voucher_code?: string;
    notes?: string;
  }): Promise<POSCheckoutResponse> {
    const res = await apiClient.post<POSCheckoutResponse>("/pos/checkout", data);
    return res.data;
  },

  async createSnapPayment(data: {
    items: Array<{ product_id?: string; name?: string; quantity: number; unit_price: number; notes?: string }>;
    payment_method?: string;
    customer_name?: string;
    customer_phone?: string;
    customer_id?: string;
    redeem_points?: number;
    voucher_code?: string;
    notes?: string;
  }): Promise<POSSnapPaymentResponse> {
    const res = await apiClient.post<POSSnapPaymentResponse>("/pos/payment/snap", data);
    return res.data;
  },

  async createCoreQrisPayment(data: {
    items: Array<{ product_id?: string; name?: string; quantity: number; unit_price: number; notes?: string }>;
    payment_method?: string;
    customer_name?: string;
    customer_phone?: string;
    customer_id?: string;
    redeem_points?: number;
    voucher_code?: string;
    notes?: string;
  }): Promise<{
    payment_id: string;
    order_id: string;
    payment_type: string;
    payment_method: string;
    status: string;
    amount: number;
    currency: string;
    qr_code_url?: string;
    qr_string?: string;
    expiry_time?: string;
  }> {
    const res = await apiClient.post("/pos/payment/core-qris", data);
    return res.data;
  },

  async checkPaymentStatus(paymentId: string): Promise<{
    payment_id: string;
    order_id: string;
    status: string;
    is_paid: boolean;
  }> {
    const res = await apiClient.get(`/pos/payment/${paymentId}/status`);
    return res.data;
  },

  async verifyPayment(data: {
    payment_id: string;
    items: Array<{ product_id?: string; name?: string; quantity: number; unit_price: number; notes?: string }>;
    payment_method?: string;
    customer_name?: string;
    customer_phone?: string;
    customer_id?: string;
    redeem_points?: number;
    voucher_code?: string;
    notes?: string;
  }): Promise<POSCheckoutResponse> {
    const res = await apiClient.post<POSCheckoutResponse>("/pos/payment/verify", data);
    return res.data;
  },

  async getPaymentGatewayStatus(): Promise<POSPaymentGatewayStatus> {
    const res = await apiClient.get<POSPaymentGatewayStatus>("/pos/payment-gateway/status");
    return res.data;
  },
};
