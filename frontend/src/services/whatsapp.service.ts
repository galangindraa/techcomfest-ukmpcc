import { apiClient } from "./api-client";

export interface WAConfig {
  id?: string;
  session_name: string;
  waha_base_url: string;
  phone_number?: string | null;
  status: string;
  auto_reply: boolean;
  is_enabled: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface WAQRCodeResponse {
  status: string;
  qr?: string | null;
  qr_code?: string | null;
  message?: string;
}

export interface WAStatusResponse {
  session_name?: string | null;
  status: string;
  is_connected?: boolean;
  phone_number?: string | null;
  is_enabled?: boolean;
  auto_reply?: boolean;
  connected_at?: string | null;
  last_message_at?: string | null;
  message?: string;
}

export const whatsappService = {
  async setup(data: {
    waha_base_url?: string;
    waha_api_key?: string;
    auto_reply?: boolean;
  }): Promise<WAConfig> {
    const res = await apiClient.post<WAConfig>("/integrations/whatsapp/setup", data);
    return res.data;
  },

  async getConfig(): Promise<WAConfig> {
    const res = await apiClient.get<WAConfig>("/integrations/whatsapp/config");
    return res.data;
  },

  async updateConfig(data: {
    waha_base_url?: string;
    waha_api_key?: string;
    auto_reply?: boolean;
    is_enabled?: boolean;
  }): Promise<WAConfig> {
    const res = await apiClient.put<WAConfig>("/integrations/whatsapp/config", data);
    return res.data;
  },

  async getQRCode(): Promise<WAQRCodeResponse> {
    const res = await apiClient.get<WAQRCodeResponse>("/integrations/whatsapp/qr");
    return res.data;
  },

  async checkStatus(): Promise<WAStatusResponse> {
    const res = await apiClient.get<WAStatusResponse>("/integrations/whatsapp/status");
    return res.data;
  },

  async disconnect(): Promise<{ message: string; session_name: string }> {
    const res = await apiClient.post("/integrations/whatsapp/disconnect");
    return res.data;
  },

  async reconnect(): Promise<WAStatusResponse> {
    const res = await apiClient.post<WAStatusResponse>("/integrations/whatsapp/reconnect");
    return res.data;
  },

  async sendMessage(data: {
    phone: string;
    message: string;
  }): Promise<{ status: string; message: string }> {
    const res = await apiClient.post("/integrations/whatsapp/send", data);
    return res.data;
  },
};
