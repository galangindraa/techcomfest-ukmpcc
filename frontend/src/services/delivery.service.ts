import { apiClient } from "./api-client";

export interface BiteshipStatus {
  is_connected: boolean;
  is_enabled: boolean;
  provider?: string;
  environment?: "SANDBOX" | "PRODUCTION" | string;
  api_key_masked?: string | null;
  origin_contact_name?: string | null;
  origin_contact_phone?: string | null;
  origin_address?: string | null;
  origin_area_id?: string | null;
  origin_area_name?: string | null;
  origin_postal_code?: string | null;
  origin_latitude?: number | null;
  origin_longitude?: number | null;
  enabled_couriers?: string;
}

export interface DeliveryAreaOption {
  id: string;
  name: string;
  postal_code?: string;
}

export interface DeliveryRateOption {
  courier_code: string;
  courier_name: string;
  courier_service_code: string;
  courier_service_name: string;
  description?: string;
  duration?: string;
  price: number;
  service_type?: string;
}

export const deliveryService = {
  async getBiteshipStatus(): Promise<BiteshipStatus> {
    const res = await apiClient.get<BiteshipStatus>("/delivery/biteship/status");
    return res.data;
  },

  async connectBiteship(payload: {
    api_key?: string;
    origin_contact_name?: string;
    origin_contact_phone?: string;
    origin_address?: string;
    origin_area_id?: string;
    origin_area_name?: string;
    origin_postal_code?: string;
    origin_latitude?: number;
    origin_longitude?: number;
    enabled_couriers?: string;
    is_enabled?: boolean;
  }): Promise<BiteshipStatus> {
    const res = await apiClient.post<BiteshipStatus>("/delivery/biteship/connect", payload);
    return res.data;
  },

  async disconnectBiteship(): Promise<void> {
    await apiClient.delete("/delivery/biteship");
  },

  async searchAdminAreas(query: string, apiKey?: string): Promise<DeliveryAreaOption[]> {
    const res = await apiClient.get<{ areas: DeliveryAreaOption[] }>("/delivery/areas", {
      params: { q: query, ...(apiKey ? { api_key: apiKey } : {}) },
    });
    return res.data?.areas || [];
  },

  async searchPublicAreas(businessSlug: string, query: string): Promise<DeliveryAreaOption[]> {
    const res = await apiClient.get<{ areas: DeliveryAreaOption[] }>(
      `/store/${encodeURIComponent(businessSlug)}/delivery/areas`,
      { params: { q: query } }
    );
    return res.data?.areas || [];
  },

  async getPublicRates(
    businessSlug: string,
    payload: {
      branch_id?: string;
      destination_area_id?: string;
      destination_postal_code?: string;
      destination_latitude?: number;
      destination_longitude?: number;
      items: Array<{ name: string; value: number; quantity: number; weight?: number }>;
    }
  ): Promise<DeliveryRateOption[]> {
    const res = await apiClient.post<{ rates: DeliveryRateOption[] }>(
      `/store/${encodeURIComponent(businessSlug)}/delivery/rates`,
      payload
    );
    return res.data?.rates || [];
  },

  async dispatchOrder(orderId: string): Promise<any> {
    const res = await apiClient.post(`/delivery/orders/${orderId}/dispatch`);
    return res.data;
  },

  async syncOrderTracking(orderId: string): Promise<any> {
    const res = await apiClient.post(`/delivery/orders/${orderId}/sync-tracking`);
    return res.data;
  },
};
