import axios from "axios";
import {
  extractFriendlyError,
  isTechnicalErrorMessage,
} from "@/lib/error-utils";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" ? "/api/v1" : "http://localhost:8000/api/v1");

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    let activeTenantId: string | null = null;
    const tenantRaw = localStorage.getItem("mitra_tenant");
    if (tenantRaw && tenantRaw !== "undefined" && tenantRaw !== "null") {
      try {
        const tenant = JSON.parse(tenantRaw);
        if (tenant?.id) {
          activeTenantId = tenant.id;
          if (!config.headers["X-Tenant-ID"]) {
            config.headers["X-Tenant-ID"] = tenant.id;
          }
        }
      } catch {}
    }

    const branchRaw = localStorage.getItem("mitra_active_branch");
    if (branchRaw && branchRaw !== "undefined" && branchRaw !== "null") {
      try {
        const branch = JSON.parse(branchRaw);
        if (
          branch?.id &&
          (!branch.tenant_id || !activeTenantId || branch.tenant_id === activeTenantId) &&
          !config.headers["X-Branch-ID"]
        ) {
          config.headers["X-Branch-ID"] = branch.id;
        }
      } catch {}
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error && typeof error === "object") {
      const friendly = extractFriendlyError(error);

      if (typeof error.message === "string" && isTechnicalErrorMessage(error.message)) {
        error.message = friendly;
      }

      const data = error.response?.data;
      if (data && typeof data === "object" && !Array.isArray(data)) {
        if (
          Array.isArray(data.detail) ||
          (typeof data.detail === "string" && isTechnicalErrorMessage(data.detail))
        ) {
          data.detail = friendly;
        }
        if (
          typeof data.message === "string" &&
          isTechnicalErrorMessage(data.message)
        ) {
          data.message = friendly;
        }
        if (
          data.error &&
          typeof data.error === "object" &&
          typeof data.error.message === "string" &&
          isTechnicalErrorMessage(data.error.message)
        ) {
          data.error.message = friendly;
        }
      }
    }
    return Promise.reject(error);
  }
);
