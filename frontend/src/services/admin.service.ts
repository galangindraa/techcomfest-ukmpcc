import { apiClient } from "./api-client";

export interface AdminOverview {
  kpis: {
    total_tenants: number;
    active_tenants: number;
    suspended_tenants: number;
    paid_tenants: number;
    free_tenants: number;
    total_users: number;
    active_users: number;
    verified_users: number;
    total_orders: number;
    total_gmv: number;
    subscription_revenue: number;
    connected_midtrans: number;
    connected_whatsapp: number;
    connected_biteship: number;
  };
  system_health: {
    app_env: string;
    database: boolean;
    redis: boolean;
    gemini_configured: boolean;
    midtrans_platform_configured: boolean;
    midtrans_platform_env: string;
    smtp_configured: boolean;
    fivemanage_configured: boolean;
    google_oauth_configured: boolean;
  };
}

export interface AdminTenantItem {
  id: string;
  business_name: string;
  business_type: string;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  subscription_plan: string;
  has_active_subscription: boolean;
  subscription_expires_at: string | null;
  is_active: boolean;
  members_count: number;
  branches_count: number;
  products_count: number;
  orders_count: number;
  midtrans_connected: boolean;
  whatsapp_connected: boolean;
  biteship_enabled: boolean;
  created_at: string | null;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  phone_number?: string | null;
  is_active: boolean;
  is_email_verified: boolean;
  is_platform_owner: boolean;
  is_superadmin: boolean;
  token_version: number;
  tenants_count: number;
  tenant_names: string[];
  created_at: string | null;
}

export interface AdminPaymentItem {
  id: string;
  order_id: string;
  tenant_id: string;
  business_name: string;
  reference: string;
  amount: number;
  status: string;
  payment_method: string;
  environment: string;
  created_at: string | null;
}

export interface AdminAiLogItem {
  id: string;
  tenant_id: string;
  business_name: string;
  agent_name: string;
  intent: string;
  input_summary: string;
  execution_status: string;
  created_at: string | null;
}

export interface PlanFeatureDefinition {
  key: string;
  label: string;
  description: string;
}

export interface AdminPlanItem {
  id: string;
  name: string;
  description: string;
  prices: { "1": number; "12": number; [k: string]: number };
  max_branches: number | null;
  entitlements: Record<string, boolean>;
  features: string[];
}

export const adminService = {
  async getOverview(): Promise<AdminOverview> {
    const res = await apiClient.get<AdminOverview>("/admin/overview");
    return res.data;
  },

  async listTenants(params?: { search?: string; status_filter?: string }): Promise<AdminTenantItem[]> {
    const res = await apiClient.get<{ items: AdminTenantItem[] }>("/admin/tenants", { params });
    return res.data?.items || [];
  },

  async updateTenant(
    tenantId: string,
    payload: {
      is_active?: boolean;
      subscription_plan?: string;
      extend_days?: number;
      clear_subscription?: boolean;
    }
  ) {
    const res = await apiClient.patch(`/admin/tenants/${tenantId}`, payload);
    return res.data;
  },

  async deleteTenant(tenantId: string): Promise<void> {
    await apiClient.delete(`/admin/tenants/${tenantId}`);
  },

  async listUsers(search?: string): Promise<AdminUserItem[]> {
    const res = await apiClient.get<{ items: AdminUserItem[] }>("/admin/users", {
      params: search ? { search } : undefined,
    });
    return res.data?.items || [];
  },

  async updateUser(
    userId: string,
    payload: {
      is_active?: boolean;
      is_email_verified?: boolean;
      is_superadmin?: boolean;
      force_logout?: boolean;
      new_password?: string;
    }
  ) {
    const res = await apiClient.patch(`/admin/users/${userId}`, payload);
    return res.data;
  },

  async createPlatformAdmin(payload: {
    name: string;
    email: string;
    password?: string;
    phone_number?: string;
  }) {
    const res = await apiClient.post("/admin/admins", payload);
    return res.data;
  },

  async listPayments(limit = 100): Promise<AdminPaymentItem[]> {
    const res = await apiClient.get<{ items: AdminPaymentItem[] }>("/admin/payments", {
      params: { limit },
    });
    return res.data?.items || [];
  },

  async listAiLogs(limit = 50): Promise<AdminAiLogItem[]> {
    const res = await apiClient.get<{ items: AdminAiLogItem[] }>("/admin/ai-logs", {
      params: { limit },
    });
    return res.data?.items || [];
  },

  async getPlans(): Promise<{
    currency: string;
    feature_definitions: PlanFeatureDefinition[];
    plans: AdminPlanItem[];
  }> {
    const res = await apiClient.get<{
      currency: string;
      feature_definitions: PlanFeatureDefinition[];
      plans: AdminPlanItem[];
    }>("/admin/plans");
    return res.data;
  },

  async updatePlan(
    planId: string,
    payload: {
      name?: string;
      description?: string;
      monthly_price?: number;
      yearly_price?: number;
      max_branches?: number | null;
      unlimited_branches?: boolean;
      entitlements?: Record<string, boolean>;
      features?: string[];
    }
  ) {
    const res = await apiClient.put(`/admin/plans/${planId}`, payload);
    return res.data;
  },
};
