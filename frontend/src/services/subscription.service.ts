import { apiClient } from "./api-client";

export interface SubscriptionFeatureDefinition {
  key: string;
  label: string;
  description: string;
}

export interface SubscriptionPlanItem {
  id: string;
  name: string;
  description: string;
  prices: Record<string, number>;
  max_branches?: number | null;
  entitlements?: Record<string, boolean>;
  features: string[];
}

export interface SubscriptionStatusResponse {
  plan_id: string;
  tier: string;
  plan_name: string;
  status: "ACTIVE" | "INACTIVE";
  has_active_subscription: boolean;
  max_branches?: number | null;
  entitlements?: Record<string, boolean>;
  feature_definitions?: SubscriptionFeatureDefinition[];
  started_at?: string | null;
  expires_at?: string | null;
  end_date?: string | null;
  days_remaining: number;
  payment_ready: boolean;
}

export interface SubscriptionCatalogResponse {
  currency: string;
  plans: SubscriptionPlanItem[];
  feature_definitions?: SubscriptionFeatureDefinition[];
  payment_ready: boolean;
  client_key?: string;
  environment?: string;
}

export interface SubscriptionCheckoutResponse {
  payment_id: string;
  reference_id: string;
  order_id?: string | null;
  snap_token?: string | null;
  client_key?: string;
  environment?: string;
  payment_status: string;
  payment_type?: string | null;
  payment_method?: string | null;
  redirect_url?: string | null;
  amount: number;
  currency?: string;
  qr_code_url?: string | null;
  qr_string?: string | null;
  va_numbers?: Array<{ bank: string; va_number: string }>;
  bill_key?: string | null;
  biller_code?: string | null;
  expiry_time?: string | null;
  created_at?: string;
}

export const subscriptionService = {
  async getStatus(): Promise<SubscriptionStatusResponse> {
    const res = await apiClient.get<SubscriptionStatusResponse>("/subscriptions/status");
    return res.data;
  },

  async getPlans(): Promise<SubscriptionCatalogResponse> {
    const res = await apiClient.get<SubscriptionCatalogResponse>("/subscriptions/plans");
    return res.data;
  },

  async createCheckout(data: {
    plan_id: string;
    duration_months: number;
    payment_method?: string;
  }): Promise<SubscriptionCheckoutResponse> {
    const res = await apiClient.post<SubscriptionCheckoutResponse>("/subscriptions/checkout", data);
    return res.data;
  },

  async refreshPayment(paymentId: string): Promise<SubscriptionCheckoutResponse> {
    const res = await apiClient.post<SubscriptionCheckoutResponse>(
      `/subscriptions/payments/${paymentId}/refresh`
    );
    return res.data;
  },

  async getPayments(): Promise<SubscriptionCheckoutResponse[]> {
    const res = await apiClient.get<SubscriptionCheckoutResponse[]>("/subscriptions/payments");
    return res.data;
  },
};
