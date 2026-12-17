import { apiClient } from "./api-client";
import { ProductItem, RecipeItem } from "@/types/api";

export const inventoryService = {
  async listInventory(params?: {
    page?: number;
    limit?: number;
    category?: string;
    product_type?: string;
    search?: string;
  }): Promise<{ items: ProductItem[]; total: number; page: number; limit: number }> {
    const res = await apiClient.get<any>("/inventory", { params });
    const rawList: any[] = Array.isArray(res.data) ? res.data : (res.data?.items ?? []);

    const items: ProductItem[] = rawList.map((p) => ({
      id: p.id,
      tenant_id: p.tenant_id,
      name: p.name,
      sku: p.sku || `SKU-${p.id.slice(0, 6)}`,
      category: (p.category || "general").toUpperCase(),
      product_type: p.product_type || (p.selling_price > 0 ? "finished_goods" : "raw_material"),
      description: p.description,
      image_url: p.image_url,
      price: parseFloat(p.selling_price ?? p.price ?? 0),
      cost_price: parseFloat(p.purchase_price ?? p.cost_price ?? 0),
      current_stock: parseFloat(p.current_stock ?? 0),
      min_stock: parseFloat(p.minimum_stock ?? p.min_stock ?? 0),
      unit: p.unit || "pcs",
      is_active: p.is_active !== undefined ? p.is_active : true,
      is_delivery_available:
        p.is_delivery_available !== undefined ? Boolean(p.is_delivery_available) : true,
      has_recipe:
        p.product_type === "finished_good" ||
        p.product_type === "finished_goods" ||
        Boolean(p.has_recipe),
    }));

    return {
      items,
      total: items.length,
      page: params?.page || 1,
      limit: params?.limit || 100,
    };
  },

  async createProduct(data: {
    name: string;
    sku?: string;
    category: string;
    cost_price?: number;
    price: number;
    current_stock?: number;
    unit?: string;
    min_stock?: number;
    product_type?: "raw_material" | "finished_goods" | "retail" | "service" | string;
    description?: string;
    image_url?: string | null;
    is_delivery_available?: boolean;
  }): Promise<ProductItem> {
    const payload = {
      name: data.name,
      sku: data.sku || `SKU-${Date.now().toString().slice(-6)}`,
      category: data.category.toLowerCase(),
      selling_price: data.price,
      purchase_price: data.cost_price || Math.round(data.price * 0.5),
      initial_stock: data.current_stock || 0,
      minimum_stock: data.min_stock || 5,
      unit: data.unit || "pcs",
      description: data.description || "",
      image_url: data.image_url || null,
      is_delivery_available:
        data.is_delivery_available !== undefined ? data.is_delivery_available : true,
      product_type:
        data.product_type || (data.price > 0 ? "finished_goods" : "raw_material"),
    };
    const res = await apiClient.post<any>("/inventory", payload);
    const p = res.data;
    return {
      id: p.id,
      tenant_id: p.tenant_id,
      name: p.name,
      sku: p.sku,
      category: (p.category || "general").toUpperCase(),
      product_type: p.product_type,
      description: p.description,
      image_url: p.image_url,
      price: parseFloat(p.selling_price || 0),
      cost_price: parseFloat(p.purchase_price || 0),
      current_stock: parseFloat(p.current_stock || 0),
      min_stock: parseFloat(p.minimum_stock || 0),
      unit: p.unit || "pcs",
      is_active: p.is_active,
      has_recipe:
        p.product_type === "finished_good" || p.product_type === "finished_goods",
    };
  },

  async updateProduct(productId: string, data: Partial<ProductItem>): Promise<ProductItem> {
    const payload: any = {};
    if (data.name !== undefined) payload.name = data.name;
    if (data.price !== undefined) payload.selling_price = data.price;
    if (data.cost_price !== undefined) payload.purchase_price = data.cost_price;
    if (data.category !== undefined) payload.category = data.category.toLowerCase();
    if (data.unit !== undefined) payload.unit = data.unit;
    if (data.min_stock !== undefined) payload.minimum_stock = data.min_stock;
    if (data.description !== undefined) payload.description = data.description;
    if (data.image_url !== undefined) payload.image_url = data.image_url;
    if (data.is_delivery_available !== undefined) {
      payload.is_delivery_available = data.is_delivery_available;
    }

    const res = await apiClient.put<any>(`/inventory/${productId}`, payload);
    const p = res.data;
    return {
      id: p.id,
      tenant_id: p.tenant_id,
      name: p.name,
      sku: p.sku,
      category: (p.category || "general").toUpperCase(),
      product_type: p.product_type,
      description: p.description,
      image_url: p.image_url,
      price: parseFloat(p.selling_price || 0),
      cost_price: parseFloat(p.purchase_price || 0),
      current_stock: parseFloat(p.current_stock || 0),
      min_stock: parseFloat(p.minimum_stock || 0),
      unit: p.unit || "pcs",
      is_active: p.is_active,
    };
  },

  async deleteProduct(productId: string): Promise<void> {
    await apiClient.delete(`/inventory/${productId}`);
  },

  async getRecipe(productId: string): Promise<any> {
    try {
      const res = await apiClient.get(`/inventory/${productId}/recipe`);
      return res.data;
    } catch {
      return null;
    }
  },

  async configureRecipe(
    productId: string,
    name: string,
    items: Array<{ ingredient_id: string; quantity_required: number; unit: string }>
  ): Promise<{ message: string }> {
    const res = await apiClient.post(`/inventory/${productId}/recipe`, {
      name: name || "Resep Menu",
      items,
    });
    return res.data;
  },

  async createRecipe(
    productId: string,
    data: { name?: string; items: Array<{ ingredient_id: string; quantity_required: number; unit: string }> }
  ): Promise<{ message: string }> {
    return this.configureRecipe(productId, data.name || "Resep Menu", data.items);
  },

  async stockIn(productId: string, quantity: number, notes?: string): Promise<{ message: string }> {
    const res = await apiClient.post(`/inventory/${productId}/add`, { quantity, notes });
    return res.data;
  },

  async stockOut(productId: string, quantity: number, notes?: string): Promise<{ message: string }> {
    const res = await apiClient.post(`/inventory/${productId}/reduce`, { quantity, notes });
    return res.data;
  },

  async stockAdjust(productId: string, actual_stock: number, notes?: string): Promise<{ message: string }> {
    const res = await apiClient.post(`/inventory/${productId}/adjust`, {
      quantity: actual_stock,
      notes,
    });
    return res.data;
  },

  async getAlerts(): Promise<ProductItem[]> {
    try {
      const res = await apiClient.get<any[]>("/inventory/alerts");
      const rawList = Array.isArray(res.data) ? res.data : [];
      return rawList.map((p) => ({
        id: p.product_id || p.id,
        tenant_id: p.tenant_id,
        name: p.product_name || p.name,
        sku: p.sku || "",
        category: (p.category || "general").toUpperCase(),
        product_type: p.product_type || "raw_material",
        price: parseFloat(p.selling_price ?? 0),
        cost_price: parseFloat(p.purchase_price ?? 0),
        current_stock: parseFloat(p.current_stock ?? 0),
        min_stock: parseFloat(p.minimum_stock ?? 0),
        unit: p.unit || "pcs",
        is_active: true,
      }));
    } catch {
      return [];
    }
  },

  async getPredictions(): Promise<Array<{ product_id: string; product_name: string; days_left: number | null; alert_level: string }>> {
    try {
      const res = await apiClient.get<any[]>("/inventory/predictions");
      const list = Array.isArray(res.data) ? res.data : [];
      return list.map((p) => ({
        product_id: p.product_id,
        product_name: p.product_name,
        days_left: p.estimated_days_left ?? p.days_left ?? null,
        alert_level: p.alert_level || "healthy",
      }));
    } catch {
      return [];
    }
  },
};
