import { create } from "zustand";
import { CustomerProfile, StoreVoucher } from "@/types/api";

const GLOBAL_CUSTOMER_KEY = "mitra_global_customer_user";
const GLOBAL_TOKEN_KEY = "mitra_global_customer_token";

function safeGetItem<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw === "undefined" || raw === "null") {
      localStorage.removeItem(key);
      return null;
    }
    return JSON.parse(raw) as T;
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

/** Legacy per-store keys (used only for one-time migration into global SSO). */
function legacyCustomerKey(scope: string) {
  return `mitra_customer_user__${scope}`;
}
function legacyTokenKey(scope: string) {
  return `mitra_customer_token__${scope}`;
}

interface CustomerStoreState {
  customer: CustomerProfile | null;
  customerToken: string | null;
  vouchers: StoreVoucher[];
  /**
   * Hydrate global customer SSO session from localStorage.
   * Optional `scope` migrates any existing per-store session seamlessly.
   */
  hydrateCustomer: (scope?: string) => void;
  /**
   * Persist global customer + token so 1 login works across every MITRA store,
   * while store-specific points/vouchers are fetched per store.
   */
  setCustomer: (
    customer: CustomerProfile | null,
    token?: string | null,
    scope?: string
  ) => void;
  setVouchers: (vouchers: StoreVoucher[]) => void;
  /** Clear global customer session across all stores. */
  logoutCustomer: (scope?: string) => void;
}

export const useCustomerStore = create<CustomerStoreState>((set) => ({
  customer: null,
  customerToken: null,
  vouchers: [],

  hydrateCustomer: (scope) => {
    if (typeof window === "undefined") return;

    let saved = safeGetItem<CustomerProfile>(GLOBAL_CUSTOMER_KEY);
    let token = localStorage.getItem(GLOBAL_TOKEN_KEY);

    // One-time migration from legacy per-store key if global key isn't set yet
    if ((!saved || !token) && scope) {
      const legacySaved = safeGetItem<CustomerProfile>(legacyCustomerKey(scope));
      const legacyTok = localStorage.getItem(legacyTokenKey(scope));
      if (legacySaved && legacyTok) {
        saved = legacySaved;
        token = legacyTok;
        localStorage.setItem(GLOBAL_CUSTOMER_KEY, JSON.stringify(legacySaved));
        localStorage.setItem(GLOBAL_TOKEN_KEY, legacyTok);
      }
    }

    if (saved && token) {
      set({ customer: saved, customerToken: token });
    } else if (token) {
      set({ customer: saved, customerToken: token });
    } else {
      set({ customer: null, customerToken: null });
    }
  },

  setCustomer: (customer, token) => {
    if (typeof window !== "undefined") {
      if (customer) {
        localStorage.setItem(GLOBAL_CUSTOMER_KEY, JSON.stringify(customer));
      } else {
        localStorage.removeItem(GLOBAL_CUSTOMER_KEY);
      }
      if (token) {
        localStorage.setItem(GLOBAL_TOKEN_KEY, token);
      } else if (token === null) {
        localStorage.removeItem(GLOBAL_TOKEN_KEY);
      }
    }
    set((state) => ({
      customer,
      customerToken: token !== undefined ? token : state.customerToken,
    }));
  },

  setVouchers: (vouchers) => set({ vouchers }),

  logoutCustomer: (scope) => {
    if (typeof window !== "undefined") {
      localStorage.removeItem(GLOBAL_CUSTOMER_KEY);
      localStorage.removeItem(GLOBAL_TOKEN_KEY);
      if (scope) {
        localStorage.removeItem(legacyCustomerKey(scope));
        localStorage.removeItem(legacyTokenKey(scope));
      }
      // Also sweep any leftover legacy per-store customer tokens
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && (k.startsWith("mitra_customer_user__") || k.startsWith("mitra_customer_token__"))) {
            localStorage.removeItem(k);
          }
        }
      } catch {}
    }
    set({ customer: null, customerToken: null, vouchers: [] });
  },
}));
