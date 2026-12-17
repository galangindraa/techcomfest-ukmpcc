import { apiClient } from "./api-client";

export interface RealTransactionItem {
  id?: string;
  product_id?: string | null;
  item_name: string;
  quantity: number;
  unit?: string;
  unit_price: number;
  subtotal: number;
}

export interface RealTransaction {
  id: string;
  transaction_number: string;
  transaction_type: "income" | "expense";
  category: string;
  total_amount: number;
  payment_method: string;
  description?: string;
  source?: string;
  branch_id?: string | null;
  branch_name?: string | null;
  transaction_date: string;
  created_at: string;
  items?: RealTransactionItem[];
}

export interface FinanceSummary {
  total_income: number;
  total_expense: number;
  net_difference: number;
  income_count: number;
  expense_count: number;
}

export interface CreateFinanceTransactionPayload {
  total_amount: number;
  category: string;
  payment_method: string;
  description?: string;
  transaction_date?: string;
}

function normalizeTransaction(t: any): RealTransaction {
  return {
    id: t.id,
    transaction_number: t.transaction_number || t.id,
    transaction_type: (t.transaction_type || "income").toLowerCase() === "expense" ? "expense" : "income",
    category: t.category || "general",
    total_amount: parseFloat(t.total_amount ?? 0),
    payment_method: (t.payment_method || "CASH").toUpperCase(),
    description: t.description,
    source: t.source,
    transaction_date: t.transaction_date || t.created_at,
    created_at: t.created_at,
    items: Array.isArray(t.items)
      ? t.items.map((it: any) => ({
          id: it.id,
          product_id: it.product_id,
          item_name: it.item_name || it.product_name || "Item",
          quantity: parseFloat(it.quantity ?? 1),
          unit: it.unit || "pcs",
          unit_price: parseFloat(it.unit_price ?? 0),
          subtotal: parseFloat(it.subtotal ?? 0),
        }))
      : [],
  };
}

export const financeService = {
  async getTransactions(params?: {
    transaction_type?: "income" | "expense";
    category?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ items: RealTransaction[]; total: number }> {
    const res = await apiClient.get<any>("/finance/transactions", { params });
    const rawList: any[] = Array.isArray(res.data)
      ? res.data
      : (res.data?.items ?? []);

    const items = rawList.map(normalizeTransaction);
    return {
      items,
      total: items.length,
    };
  },

  async getSummary(params?: {
    start_date?: string;
    end_date?: string;
  }): Promise<FinanceSummary> {
    const now = new Date();
    const defaultStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const defaultEnd = now.toISOString();
    const res = await apiClient.get<any>("/finance/summary", {
      params: {
        start_date: params?.start_date || defaultStart,
        end_date: params?.end_date || defaultEnd,
      },
    });
    return {
      total_income: parseFloat(res.data?.total_income ?? 0),
      total_expense: parseFloat(res.data?.total_expense ?? 0),
      net_difference: parseFloat(res.data?.net_difference ?? 0),
      income_count: Number(res.data?.income_count ?? 0),
      expense_count: Number(res.data?.expense_count ?? 0),
    };
  },

  async recordIncome(payload: CreateFinanceTransactionPayload): Promise<RealTransaction> {
    const res = await apiClient.post("/finance/income", {
      transaction_type: "income",
      category: payload.category,
      total_amount: payload.total_amount,
      payment_method: payload.payment_method,
      description: payload.description,
      source: "manual",
      transaction_date: payload.transaction_date,
    });
    return normalizeTransaction(res.data);
  },

  async recordExpense(payload: CreateFinanceTransactionPayload): Promise<RealTransaction> {
    const res = await apiClient.post("/finance/expense", {
      transaction_type: "expense",
      category: payload.category,
      total_amount: payload.total_amount,
      payment_method: payload.payment_method,
      description: payload.description,
      source: "manual",
      transaction_date: payload.transaction_date,
    });
    return normalizeTransaction(res.data);
  },
};
