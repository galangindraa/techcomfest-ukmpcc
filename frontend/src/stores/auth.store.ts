import { create } from "zustand";
import { User, Tenant } from "@/types/api";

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

export interface ActiveBranch {
  id: string;
  tenant_id?: string;
  name: string;
  code?: string | null;
  address?: string | null;
  phone_number?: string | null;
}

const initialUser = safeGetItem<User>("mitra_user");
const initialTenant = safeGetItem<Tenant>("mitra_tenant");
const rawInitialBranch = safeGetItem<ActiveBranch>("mitra_active_branch");
const initialBranch =
  rawInitialBranch && (!rawInitialBranch.tenant_id || rawInitialBranch.tenant_id === initialTenant?.id)
    ? rawInitialBranch
    : null;
if (typeof window !== "undefined") {
  // Purge any legacy JS-accessible JWT from localStorage; auth uses HttpOnly mitra_token cookies.
  localStorage.removeItem("mitra_token");
}

interface AuthState {
  user: User | null;
  activeTenant: Tenant | null;
  activeBranch: ActiveBranch | null;
  token: string | null;
  setAuth: (user: User, tenant: Tenant, token?: string | null) => void;
  setActiveBranch: (branch: ActiveBranch | null) => void;
  clearLocalAuth: () => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialUser,
  activeTenant: initialTenant,
  activeBranch: initialBranch,
  token: initialUser ? "cookie-session" : null,

  setAuth: (user, tenant, token) => {
    const hasSession = Boolean(user || (token && token !== "undefined" && token !== "null"));
    const prevTenantId = get().activeTenant?.id;
    const tenantChanged = Boolean(prevTenantId && tenant?.id && prevTenantId !== tenant.id);
    if (typeof window !== "undefined") {
      localStorage.removeItem("mitra_token");
      if (user) {
        localStorage.setItem("mitra_user", JSON.stringify(user));
      } else {
        localStorage.removeItem("mitra_user");
      }

      if (tenant) {
        localStorage.setItem("mitra_tenant", JSON.stringify(tenant));
      } else {
        localStorage.removeItem("mitra_tenant");
      }

      if (tenantChanged || !tenant) {
        localStorage.removeItem("mitra_active_branch");
      }
    }
    set({
      user,
      activeTenant: tenant,
      activeBranch: tenantChanged || !tenant ? null : get().activeBranch,
      token: hasSession ? "cookie-session" : null,
    });
  },

  setActiveBranch: (branch) => {
    if (typeof window !== "undefined") {
      if (branch) {
        localStorage.setItem("mitra_active_branch", JSON.stringify(branch));
      } else {
        localStorage.removeItem("mitra_active_branch");
      }
    }
    set({ activeBranch: branch });
  },

  clearLocalAuth: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("mitra_user");
      localStorage.removeItem("mitra_tenant");
      localStorage.removeItem("mitra_active_branch");
      localStorage.removeItem("mitra_token");
    }
    set({ user: null, activeTenant: null, activeBranch: null, token: null });
  },

  logout: async () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("mitra_user");
      localStorage.removeItem("mitra_tenant");
      localStorage.removeItem("mitra_active_branch");
      localStorage.removeItem("mitra_token");
      set({ user: null, activeTenant: null, activeBranch: null, token: null });
      try {
        await fetch("/api/v1/auth/logout", {
          method: "POST",
          credentials: "include",
        });
      } catch {
        // ignore network errors on logout
      }
      return;
    }
    set({ user: null, activeTenant: null, activeBranch: null, token: null });
  },
}));
