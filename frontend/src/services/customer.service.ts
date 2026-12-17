import { apiClient } from "./api-client";

export interface RealCustomer {
  id: string;
  tenant_id: string;
  name: string;
  phone_number: string;
  email?: string;
  membership_tier: string;
  points: number;
  total_orders: number;
  total_spent: number;
  is_active: boolean;
  created_at: string;
}

export interface PublicStore {
  id: string;
  business_name: string;
  business_type: string;
  logo_url?: string;
  slug: string;
}

export const customerService = {
  async listCustomers(search?: string): Promise<RealCustomer[]> {
    const res = await apiClient.get<RealCustomer[]>("/customers", {
      params: search ? { search } : undefined,
    });
    return res.data;
  },

  async getCustomer(id: string): Promise<RealCustomer> {
    const res = await apiClient.get<RealCustomer>(`/customers/${id}`);
    return res.data;
  },

  async createCustomer(data: {
    name: string;
    phone_number: string;
    email?: string;
  }): Promise<RealCustomer> {
    const res = await apiClient.post<RealCustomer>("/customers", data);
    return res.data;
  },

  async listPublicStores(): Promise<PublicStore[]> {
    const res = await apiClient.get<PublicStore[]>("/store/directory/list");
    return res.data;
  },
};
