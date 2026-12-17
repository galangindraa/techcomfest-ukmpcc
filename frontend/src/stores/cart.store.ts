import { create } from "zustand";
import { CartItem } from "@/types/api";

interface CartState {
  businessSlug: string | null;
  items: CartItem[];
  customerName: string;
  customerPhone: string;
  tableNumber: string;
  orderType: "DINE_IN" | "TAKEAWAY";
  voucherCode: string | null;
  discountAmount: number;

  syncStoreScope: (slug: string) => void;
  addItem: (item: Omit<CartItem, "quantity"> & { quantity?: number }) => void;
  updateQuantity: (id: string, delta: number) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
  setTableNumber: (table: string) => void;
  setCustomerInfo: (name: string, phone: string) => void;
  setOrderType: (type: "DINE_IN" | "TAKEAWAY") => void;
  applyVoucher: (code: string, discount: number) => void;
  removeVoucher: () => void;

  subtotal: () => number;
  tax: () => number;
  grandTotal: () => number;
  totalItems: () => number;
}

export const useCartStore = create<CartState>((set, get) => ({
  businessSlug: null,
  items: [],
  customerName: "",
  customerPhone: "",
  tableNumber: "",
  orderType: "DINE_IN",
  voucherCode: null,
  discountAmount: 0,

  syncStoreScope: (slug) => {
    const normalized = (slug || "").trim().toLowerCase();
    const prev = get().businessSlug;
    if (prev && prev !== normalized) {
      set({
        businessSlug: normalized,
        items: [],
        voucherCode: null,
        discountAmount: 0,
      });
    } else if (!prev) {
      set({ businessSlug: normalized });
    }
  },

  addItem: (product) => {
    const current = get().items;
    const existingIndex = current.findIndex(
      (item) =>
        item.id === product.id &&
        item.temperature === product.temperature &&
        item.sugar === product.sugar &&
        item.ice === product.ice &&
        (item.notes || "") === (product.notes || "")
    );

    if (existingIndex >= 0) {
      const updated = [...current];
      updated[existingIndex] = {
        ...updated[existingIndex],
        quantity: updated[existingIndex].quantity + (product.quantity || 1),
      };
      set({ items: updated });
    } else {
      const newItem: CartItem = {
        ...product,
        quantity: product.quantity || 1,
      };
      set({ items: [...current, newItem] });
    }
  },

  updateQuantity: (id, delta) => {
    const current = get().items;
    const updated = current
      .map((item) => {
        if (item.id === id) {
          const newQty = item.quantity + delta;
          return newQty > 0 ? { ...item, quantity: newQty } : null;
        }
        return item;
      })
      .filter((item): item is CartItem => item !== null);

    set({ items: updated, voucherCode: null, discountAmount: 0 });
  },

  removeItem: (id) => {
    set({
      items: get().items.filter((item) => item.id !== id),
      voucherCode: null,
      discountAmount: 0,
    });
  },

  clearCart: () => {
    set({
      items: [],
      customerName: "",
      customerPhone: "",
      voucherCode: null,
      discountAmount: 0,
    });
  },

  setTableNumber: (tableNumber) => set({ tableNumber }),

  setCustomerInfo: (customerName, customerPhone) =>
    set({ customerName, customerPhone }),

  setOrderType: (orderType) => set({ orderType }),

  applyVoucher: (voucherCode, discountAmount) =>
    set({ voucherCode, discountAmount }),

  removeVoucher: () => set({ voucherCode: null, discountAmount: 0 }),

  subtotal: () => {
    return get().items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  },

  tax: () => {
    return 0;
  },

  grandTotal: () => {
    const sub = get().subtotal();
    if (sub <= 0) return 0;
    const disc = Math.min(sub, get().discountAmount);
    return Math.max(1000, sub - disc);
  },

  totalItems: () => {
    return get().items.reduce((sum, item) => sum + item.quantity, 0);
  },
}));
