import { apiClient } from "./api-client";

export interface RealBranch {
  id: string;
  tenant_id: string;
  name: string;
  code?: string | null;
  address?: string | null;
  postal_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone_number?: string | null;
  is_main?: boolean;
  is_active: boolean;
  transactions_count?: number;
  total_revenue?: number;
  created_at?: string;
}

export const branchService = {
  async listBranches(): Promise<RealBranch[]> {
    const res = await apiClient.get<RealBranch[]>("/branches");
    return Array.isArray(res.data) ? res.data : [];
  },

  async createBranch(payload: {
    name: string;
    code?: string;
    address?: string;
    postal_code?: string;
    latitude?: number | null;
    longitude?: number | null;
    phone_number?: string;
  }): Promise<RealBranch> {
    const res = await apiClient.post<RealBranch>("/branches", payload);
    return res.data;
  },

  async updateBranch(
    branchId: string,
    payload: {
      name?: string;
      code?: string;
      address?: string;
      postal_code?: string;
      latitude?: number | null;
      longitude?: number | null;
      phone_number?: string;
      is_active?: boolean;
    }
  ): Promise<RealBranch> {
    const res = await apiClient.patch<RealBranch>(`/branches/${branchId}`, payload);
    return res.data;
  },

  async deleteBranch(branchId: string): Promise<void> {
    await apiClient.delete(`/branches/${branchId}`);
  },
};
