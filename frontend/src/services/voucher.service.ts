import { apiClient } from "./api-client";

export interface RealVoucher {
  id: string;
  tenant_id: string;
  code: string;
  title: string;
  description?: string;
  discount_type: "PERCENT" | "FIXED";
  discount_value: number;
  min_order: number;
  max_discount?: number;
  usage_limit?: number;
  usage_count: number;
  is_active: boolean;
  expires_at?: string;
  created_at: string;
}

export interface CreateVoucherPayload {
  code: string;
  title: string;
  description?: string;
  discount_type: "PERCENT" | "FIXED";
  discount_value: number;
  min_order: number;
  max_discount?: number;
  usage_limit?: number;
  is_active?: boolean;
}

export interface DynamicDiscountRecommendation {
  strategy: string;
  reason: string;
  code: string;
  title: string;
  description: string;
  discount_type: "PERCENT" | "FIXED";
  discount_value: number;
  min_order: number;
  max_discount?: number;
  usage_limit?: number;
  already_exists: boolean;
}

export interface DynamicDiscountResponse {
  analyzed_transactions: number;
  average_order_value: number;
  calendar_context: string;
  recommendations: DynamicDiscountRecommendation[];
}

export const voucherService = {
  async listVouchers(): Promise<RealVoucher[]> {
    const res = await apiClient.get<RealVoucher[]>("/vouchers");
    return res.data;
  },

  async getRecommendations(): Promise<DynamicDiscountResponse> {
    const res = await apiClient.get<DynamicDiscountResponse>("/vouchers/recommendations");
    return res.data;
  },

  async createVoucher(payload: CreateVoucherPayload): Promise<RealVoucher> {
    const res = await apiClient.post<RealVoucher>("/vouchers", payload);
    return res.data;
  },

  async toggleVoucher(id: string): Promise<RealVoucher> {
    const res = await apiClient.post<RealVoucher>(`/vouchers/${id}/toggle`);
    return res.data;
  },

  async deleteVoucher(id: string): Promise<void> {
    await apiClient.delete(`/vouchers/${id}`);
  },
};
