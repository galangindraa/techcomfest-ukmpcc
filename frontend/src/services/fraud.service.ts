import { apiClient } from "./api-client";

export type FraudSeverity = "HIGH" | "MEDIUM" | "LOW";
export type FraudStatus = "OPEN" | "INVESTIGATING" | "RESOLVED" | "FALSE_POSITIVE";
export type FraudCategory =
  | "INVENTORY_SHRINKAGE"
  | "CASHIER_ANOMALY"
  | "RECEIPT_FRAUD"
  | "CASH_LEAKAGE";

export interface FraudAlertItem {
  id: string;
  branch_id?: string | null;
  category: FraudCategory | string;
  rule_code: string;
  severity: FraudSeverity;
  risk_score: number;
  title: string;
  description: string;
  ai_explanation?: string | null;
  estimated_loss: number;
  evidence: Record<string, any>;
  status: FraudStatus;
  detected_at?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_notes?: string | null;
}

export interface FraudOverviewResponse {
  branch_id?: string | null;
  branch_name?: string | null;
  risk_score: number;
  risk_level: "AMAN" | "WASPADA" | "KRITIS";
  open_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  resolved_count: number;
  estimated_total_loss: number;
  category_counts: Record<string, number>;
  ai_summary: string;
  last_scanned_at: string;
  alerts: FraudAlertItem[];
}

export const fraudService = {
  async getOverview(): Promise<FraudOverviewResponse> {
    const res = await apiClient.get<FraudOverviewResponse>("/fraud/overview");
    return res.data;
  },

  async runScan(lookbackDays = 30): Promise<FraudOverviewResponse> {
    const res = await apiClient.post<FraudOverviewResponse>("/fraud/scan", null, {
      params: { lookback_days: lookbackDays },
    });
    return res.data;
  },

  async updateAlertStatus(
    alertId: string,
    status: FraudStatus,
    reviewNotes?: string
  ): Promise<{ id: string; status: FraudStatus; reviewed_at?: string | null; review_notes?: string | null }> {
    const res = await apiClient.patch(`/fraud/alerts/${alertId}`, {
      status,
      review_notes: reviewNotes,
    });
    return res.data;
  },
};
