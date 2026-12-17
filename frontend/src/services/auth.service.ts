import { apiClient } from "./api-client";
import { AuthActionResponse, AuthResponse, User, Tenant } from "@/types/api";

export interface GoogleAuthUrlResult {
  configured: boolean;
  auth_url: string | null;
  redirect_uri: string;
  message?: string | null;
}

function normalizeTokenAuthResponse(
  resData: any,
  fallbackEmail = "",
  fallbackName = "Pengguna",
  fallbackBusinessName = "MITRA Resto"
): AuthResponse {
  let tenant: Tenant | null = null;
  if (resData.tenant) {
    tenant = resData.tenant;
  } else if (Array.isArray(resData.tenants) && resData.tenants.length > 0) {
    const active = resData.tenants.find((t: any) => t.id === resData.active_tenant_id);
    tenant = active || resData.tenants[0];
  }

  const user: User = {
    id: resData.user?.id || "",
    email: resData.user?.email || fallbackEmail,
    full_name: resData.user?.full_name || resData.user?.name || fallbackName,
    role: resData.user?.role || (tenant as any)?.role || "OWNER",
    tenant_id: tenant?.id || resData.active_tenant_id || "",
    is_email_verified: Boolean(resData.user?.is_email_verified),
    email_verified_at: resData.user?.email_verified_at || null,
    is_superadmin: Boolean(resData.user?.is_superadmin),
    is_platform_owner: Boolean(resData.user?.is_platform_owner),
  };

  if (typeof window !== "undefined") {
    localStorage.removeItem("mitra_token");
  }

  return {
    access_token: resData.access_token || "",
    token_type: resData.token_type || "bearer",
    user,
    tenant: tenant || {
      id: resData.active_tenant_id || "default",
      business_name: fallbackBusinessName,
    },
    verification_sent: Boolean(resData.verification_sent),
    dev_verification_link: resData.dev_verification_link || null,
    dev_otp_code: resData.dev_otp_code || null,
  };
}

export const authService = {
  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await apiClient.post<any>("/auth/login", { email, password });
    return normalizeTokenAuthResponse(res.data, email);
  },

  async register(data: {
    email: string;
    password: string;
    full_name: string;
    business_name: string;
  }): Promise<AuthResponse> {
    const res = await apiClient.post<any>("/auth/register", data);
    return normalizeTokenAuthResponse(
      res.data,
      data.email,
      data.full_name,
      data.business_name || "MITRA Resto"
    );
  },

  async getGoogleAuthUrl(params?: {
    mode?: "login" | "register";
    business_name?: string;
    auth_scope?: "owner" | "store_customer";
    business_slug?: string;
  }): Promise<GoogleAuthUrlResult> {
    const res = await apiClient.get<GoogleAuthUrlResult>("/auth/google/url", {
      params: {
        mode: params?.mode || "login",
        auth_scope: params?.auth_scope || "owner",
        ...(params?.business_name?.trim()
          ? { business_name: params.business_name.trim() }
          : {}),
        ...(params?.business_slug?.trim()
          ? { business_slug: params.business_slug.trim() }
          : {}),
      },
    });
    return res.data;
  },

  async googleCallback(code: string, state?: string): Promise<any> {
    const res = await apiClient.post<any>("/auth/google/callback", {
      code,
      state: state || null,
    });
    if (res.data?.auth_scope === "store_customer") {
      return res.data;
    }
    return {
      auth_scope: "owner",
      ...normalizeTokenAuthResponse(res.data),
    };
  },

  async resendVerification(email: string): Promise<AuthActionResponse> {
    const res = await apiClient.post<AuthActionResponse>("/auth/resend-verification", { email });
    return res.data;
  },

  async verifyEmail(payload: {
    token?: string;
    email?: string;
    otp_code?: string;
  }): Promise<AuthActionResponse> {
    const res = await apiClient.post<AuthActionResponse>("/auth/verify-email", payload);
    return res.data;
  },

  async forgotPassword(email: string): Promise<AuthActionResponse> {
    const res = await apiClient.post<AuthActionResponse>("/auth/forgot-password", { email });
    return res.data;
  },

  async resetPassword(payload: {
    token?: string;
    email?: string;
    otp_code?: string;
    new_password: string;
  }): Promise<AuthActionResponse> {
    const res = await apiClient.post<AuthActionResponse>("/auth/reset-password", payload);
    return res.data;
  },

  async getMe(
    preferredTenantId?: string
  ): Promise<User & { phone_number?: string | null; active_tenant?: Tenant | null }> {
    const res = await apiClient.get<any>("/auth/me");
    const data = res.data;
    const rawUser = data.user || data;
    const tenants: Tenant[] = Array.isArray(data.tenants) ? data.tenants : [];
    const primaryTenant =
      (preferredTenantId ? tenants.find((t) => t.id === preferredTenantId) : null) ||
      tenants[0] ||
      null;
    return {
      id: rawUser.id || "",
      email: rawUser.email || "",
      full_name: rawUser.full_name || rawUser.name || "Pengguna",
      role: primaryTenant?.role || rawUser.role || "OWNER",
      tenant_id: primaryTenant?.id || rawUser.tenant_id || "",
      is_email_verified: Boolean(rawUser.is_email_verified),
      email_verified_at: rawUser.email_verified_at || null,
      is_superadmin: Boolean(rawUser.is_superadmin),
      is_platform_owner: Boolean(rawUser.is_platform_owner),
      phone_number: rawUser.phone_number || null,
      active_tenant: primaryTenant,
    };
  },

  async updateProfile(payload: { phone_number?: string; name?: string }) {
    const res = await apiClient.patch<any>("/auth/me", payload);
    return res.data;
  },

  logout() {
    if (typeof window !== "undefined") {
      apiClient.post("/auth/logout").catch(() => null);
      localStorage.removeItem("mitra_token");
      localStorage.removeItem("mitra_user");
      localStorage.removeItem("mitra_tenant");
    }
  },
};
