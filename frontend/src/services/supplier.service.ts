import { apiClient } from "./api-client";

export interface SupplierItem {
  id: string;
  tenant_id: string;
  name: string;
  contact_person?: string | null;
  phone_number?: string | null;
  address?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface PurchaseOrderLineItem {
  id: string;
  product_id: string;
  product_name?: string | null;
  quantity: number | string;
  unit_price: number | string;
  subtotal: number | string;
}

export interface PurchaseOrderRecord {
  id: string;
  tenant_id: string;
  supplier_id: string;
  supplier_name?: string | null;
  order_number: string;
  status: string;
  total_amount: number | string;
  requested_by: string;
  approved_by?: string | null;
  approved_at?: string | null;
  ordered_at?: string | null;
  received_at?: string | null;
  items: PurchaseOrderLineItem[];
  created_at: string;
}

export const supplierService = {
  async listSuppliers(): Promise<SupplierItem[]> {
    const res = await apiClient.get<SupplierItem[]>("/suppliers");
    return Array.isArray(res.data) ? res.data : [];
  },

  async createSupplier(data: {
    name: string;
    contact_person?: string;
    phone_number?: string;
    address?: string;
    notes?: string;
  }): Promise<SupplierItem> {
    const res = await apiClient.post<SupplierItem>("/suppliers", data);
    return res.data;
  },

  async listPurchaseOrders(status?: string): Promise<PurchaseOrderRecord[]> {
    const res = await apiClient.get<PurchaseOrderRecord[]>("/purchase-orders", {
      params: status ? { status } : undefined,
    });
    return Array.isArray(res.data) ? res.data : [];
  },

  async createPurchaseOrder(data: {
    supplier_id: string;
    items: Array<{ product_id: string; quantity: number; unit_price?: number }>;
    notes?: string;
  }): Promise<PurchaseOrderRecord> {
    const res = await apiClient.post<PurchaseOrderRecord>("/purchase-orders", data);
    return res.data;
  },

  async approvePurchaseOrder(poId: string): Promise<PurchaseOrderRecord> {
    const res = await apiClient.post<PurchaseOrderRecord>(`/purchase-orders/${poId}/approve`);
    return res.data;
  },

  async rejectPurchaseOrder(poId: string): Promise<PurchaseOrderRecord> {
    const res = await apiClient.post<PurchaseOrderRecord>(`/purchase-orders/${poId}/reject`);
    return res.data;
  },

  async receivePurchaseOrder(poId: string): Promise<PurchaseOrderRecord> {
    const res = await apiClient.post<PurchaseOrderRecord>(`/purchase-orders/${poId}/receive`);
    return res.data;
  },
};
