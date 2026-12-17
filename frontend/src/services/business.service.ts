import { apiClient } from "./api-client";
import { AuthResponse, Tenant, User } from "@/types/api";

export interface RealMember {
  id: string;
  user_id?: string;
  email: string;
  full_name: string;
  role: string;
  branch_id?: string | null;
  branch_name?: string | null;
  created_at?: string;
}

export interface StaffInvitation {
  id: string;
  tenant_id: string;
  email: string;
  full_name?: string | null;
  role: string;
  branch_id?: string | null;
  branch_name?: string | null;
  status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED" | string;
  invited_by_name?: string | null;
  expires_at: string;
  created_at: string;
  email_sent?: boolean;
  invite_url?: string | null;
}

export interface PublicInvitationInfo {
  valid: boolean;
  status: string;
  email: string;
  full_name?: string | null;
  role: string;
  tenant_id: string;
  tenant_name: string;
  tenant_logo_url?: string | null;
  branch_name?: string | null;
  invited_by_name?: string | null;
  expires_at: string;
  has_existing_account: boolean;
}

function normalizeInviteAuthResponse(resData: any): AuthResponse {
  let tenant: Tenant | null = null;
  if (Array.isArray(resData.tenants) && resData.tenants.length > 0) {
    const active = resData.tenants.find((t: any) => t.id === resData.active_tenant_id);
    tenant = active || resData.tenants[0];
  }

  const user: User = {
    id: resData.user?.id || "",
    email: resData.user?.email || "",
    full_name: resData.user?.full_name || resData.user?.name || "Karyawan",
    role: (tenant as any)?.role || resData.user?.role || "CASHIER",
    tenant_id: tenant?.id || resData.active_tenant_id || "",
    is_email_verified: Boolean(resData.user?.is_email_verified),
    email_verified_at: resData.user?.email_verified_at || null,
    is_superadmin: Boolean(resData.user?.is_superadmin),
    is_platform_owner: Boolean(resData.user?.is_platform_owner),
  };

  return {
    access_token: resData.access_token || "",
    token_type: resData.token_type || "bearer",
    user,
    tenant: tenant || {
      id: resData.active_tenant_id || "default",
      business_name: "MITRA POS",
    },
  };
}

export const businessService = {
  async listMembers(tenantId: string): Promise<RealMember[]> {
    const res = await apiClient.get<any[]>(`/tenants/${tenantId}/members`);
    const list = Array.isArray(res.data) ? res.data : [];
    return list.map((m) => ({
      id: m.id,
      user_id: m.user_id,
      email: m.user_email || m.email || "-",
      full_name: m.user_name || m.full_name || "Anggota Tim",
      role: m.role || "CASHIER",
      branch_id: m.branch_id || null,
      branch_name: m.branch_name || null,
      created_at: m.created_at,
    }));
  },

  async inviteMember(
    tenantId: string,
    data: { email: string; role: string; branch_id?: string | null; full_name?: string; password?: string }
  ): Promise<RealMember> {
    const res = await apiClient.post<any>(`/tenants/${tenantId}/members`, data);
    const m = res.data;
    return {
      id: m.id,
      user_id: m.user_id,
      email: m.user_email || m.email || data.email,
      full_name: m.user_name || m.full_name || data.full_name || "Karyawan",
      role: m.role || data.role,
      branch_id: m.branch_id || null,
      branch_name: m.branch_name || null,
      created_at: m.created_at,
    };
  },

  async updateMember(
    tenantId: string,
    memberId: string,
    payload: { role?: string; branch_id?: string | null }
  ): Promise<RealMember> {
    const res = await apiClient.patch<any>(
      `/tenants/${tenantId}/members/${memberId}`,
      payload
    );
    const m = res.data;
    return {
      id: m.id,
      user_id: m.user_id,
      email: m.user_email || m.email || "-",
      full_name: m.user_name || m.full_name || "Karyawan",
      role: m.role || payload.role || "CASHIER",
      branch_id: m.branch_id || null,
      branch_name: m.branch_name || null,
      created_at: m.created_at,
    };
  },

  async updateMemberRole(
    tenantId: string,
    memberId: string,
    role: string
  ): Promise<RealMember> {
    return this.updateMember(tenantId, memberId, { role });
  },

  async removeMember(tenantId: string, memberId: string): Promise<void> {
    await apiClient.delete(`/tenants/${tenantId}/members/${memberId}`);
  },

  async listInvitations(tenantId: string): Promise<StaffInvitation[]> {
    const res = await apiClient.get<StaffInvitation[]>(`/tenants/${tenantId}/invitations`);
    return Array.isArray(res.data) ? res.data : [];
  },

  async createInvitation(
    tenantId: string,
    payload: {
      email: string;
      full_name?: string | null;
      role: string;
      branch_id?: string | null;
    }
  ): Promise<StaffInvitation> {
    const res = await apiClient.post<StaffInvitation>(
      `/tenants/${tenantId}/invitations`,
      payload
    );
    return res.data;
  },

  async resendInvitation(
    tenantId: string,
    invitationId: string
  ): Promise<StaffInvitation> {
    const res = await apiClient.post<StaffInvitation>(
      `/tenants/${tenantId}/invitations/${invitationId}/resend`
    );
    return res.data;
  },

  async revokeInvitation(tenantId: string, invitationId: string): Promise<void> {
    await apiClient.delete(`/tenants/${tenantId}/invitations/${invitationId}`);
  },

  async getPublicInvitation(token: string): Promise<PublicInvitationInfo> {
    const res = await apiClient.get<PublicInvitationInfo>(
      `/tenants/invitations/${encodeURIComponent(token)}`
    );
    return res.data;
  },

  async acceptInvitation(
    token: string,
    payload: { full_name?: string; password: string }
  ): Promise<AuthResponse> {
    const res = await apiClient.post<any>(
      `/tenants/invitations/${encodeURIComponent(token)}/accept`,
      payload
    );
    return normalizeInviteAuthResponse(res.data);
  },
};
