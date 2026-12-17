import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatIDR(amount: number | string | undefined | null): string {
  const num = typeof amount === "string" ? parseFloat(amount) : Number(amount ?? 0);
  if (isNaN(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function parseServerDate(dateStr: string | Date | undefined | null): Date | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) {
    return isNaN(dateStr.getTime()) ? null : dateStr;
  }
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  // Naive ISO timestamps from backend are stored in UTC (no Z or offset).
  const isNaiveIso =
    /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed);
  const normalized = isNaiveIso ? `${trimmed.replace(" ", "T")}Z` : trimmed;
  const date = new Date(normalized);
  return isNaN(date.getTime()) ? null : date;
}

export function formatDate(dateStr: string | Date | undefined | null): string {
  const date = parseServerDate(dateStr);
  if (!date) return "-";
  return (
    new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(date) + " WIB"
  );
}

export function getImageUrl(url?: string | null): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (!trimmed) return "";

  const localBackendMatch = trimmed.match(/^https?:\/\/(?:localhost|127\.0\.0\.1):8000(\/.*)$/i);
  if (localBackendMatch) {
    return localBackendMatch[1];
  }

  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configuredApiUrl) {
    const backendOrigin = configuredApiUrl.replace(/\/api\/v1\/?$/, "");
    return `${backendOrigin}${normalizedPath}`;
  }

  return normalizedPath;
}
