import { apiClient } from "./api-client";

export interface AIChatResponse {
  response: string;
  intent: string;
  agent: string;
  conversation_id?: string | null;
  requires_approval?: boolean;
  approval_type?: string | null;
  approval_reference_id?: string | null;
  data?: any;
}

export interface ReceiptOcrItem {
  name: string;
  quantity?: number;
  unit?: string;
  unit_price?: number;
  subtotal?: number;
  total_price?: number;
}

export interface ReceiptVerificationMatch {
  source: string;
  number: string;
  transaction_type: string;
  total_amount: number;
  description?: string;
  created_at?: string | null;
}

export interface ReceiptVerificationResult {
  is_recorded: boolean;
  summary: string;
  matches: ReceiptVerificationMatch[];
}

export interface ReceiptFraudWarning {
  rule_code: string;
  severity: string;
  title: string;
  description: string;
  estimated_loss: number;
}

export interface ReceiptOcrResponse {
  receipt_id: string;
  store_name?: string | null;
  transaction_date?: string | null;
  total_amount: number;
  items: ReceiptOcrItem[];
  confidence_score?: number;
  verification?: ReceiptVerificationResult;
  fraud_warnings?: ReceiptFraudWarning[];
  reply_message?: string;
}

export interface SavedChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  created_at?: string | null;
}

export interface AIChatHistoryResponse {
  conversation_id: string | null;
  branch_id?: string | null;
  messages: SavedChatMessage[];
}

function buildBranchHeaders(branchId?: string | null): Record<string, string> | undefined {
  const cleaned = branchId?.trim();
  if (!cleaned) return undefined;
  return { "X-Branch-ID": cleaned };
}

export const aiService = {
  async getHistory(branchId?: string | null): Promise<AIChatHistoryResponse> {
    const res = await apiClient.get<AIChatHistoryResponse>("/ai/history", {
      headers: buildBranchHeaders(branchId),
    });
    return res.data;
  },

  async resetHistory(branchId?: string | null): Promise<{ status: string; archived_count: number }> {
    const res = await apiClient.post(
      "/ai/history/reset",
      null,
      {
        headers: buildBranchHeaders(branchId),
      }
    );
    return res.data;
  },

  async chat(
    message: string,
    conversationId?: string | null,
    branchId?: string | null
  ): Promise<AIChatResponse> {
    const res = await apiClient.post<AIChatResponse>(
      "/ai/chat",
      {
        message,
        conversation_id: conversationId || undefined,
      },
      {
        timeout: 45000,
        headers: buildBranchHeaders(branchId),
      }
    );
    return res.data;
  },

  async uploadReceipt(file: File, branchId?: string | null): Promise<ReceiptOcrResponse> {
    const formData = new FormData();
    formData.append("file", file);
    const branchHeaders = buildBranchHeaders(branchId);
    const res = await apiClient.post<ReceiptOcrResponse>("/ai/chat/image", formData, {
      timeout: 45000,
      headers: {
        "Content-Type": undefined,
        ...(branchHeaders || {}),
      },
    });
    return res.data;
  },

  async confirmReceipt(
    receiptId: string,
    branchId?: string | null
  ): Promise<{
    status?: string;
    receipt_id?: string;
    transaction_id?: string;
    transaction_number?: string;
    total_amount?: number;
    message?: string;
  }> {
    const res = await apiClient.post(
      `/ai/chat/image/${encodeURIComponent(receiptId)}/confirm`,
      null,
      {
        headers: buildBranchHeaders(branchId),
      }
    );
    return res.data;
  },
};
