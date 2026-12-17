import { apiClient } from "./api-client";

export interface MidtransStatus {
  is_connected: boolean;
  provider?: string;
  merchant_id?: string;
  client_key_masked?: string;
  environment?: "SANDBOX" | "PRODUCTION";
  connection_status?: "CONNECTED" | "DISCONNECTED" | "VERIFIED" | "ERROR";
  is_active?: boolean;
}

export const midtransService = {
  async getStatus(): Promise<MidtransStatus> {
    const res = await apiClient.get<MidtransStatus>("/payment-gateways/midtrans/status");
    return res.data;
  },

  async connect(data: {
    server_key: string;
    client_key: string;
    merchant_id: string;
    environment?: "SANDBOX" | "PRODUCTION";
  }): Promise<MidtransStatus> {
    const res = await apiClient.post<MidtransStatus>("/payment-gateways/midtrans/connect", data);
    return res.data;
  },

  async verify(): Promise<MidtransStatus> {
    const res = await apiClient.post<MidtransStatus>("/payment-gateways/midtrans/verify");
    return res.data;
  },

  async disconnect(): Promise<void> {
    await apiClient.delete("/payment-gateways/midtrans/disconnect");
  },
};
