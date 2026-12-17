/**
 * Central error sanitizer so raw HTTP codes (404, 500, 502, ...),
 * Axios/fetch technical strings, HTML error pages, or English framework
 * defaults ("Not Found", "Internal Server Error", "A server error has occurred")
 * are never displayed directly to end users.
 */

const TECHNICAL_ERROR_MARKERS: readonly string[] = [
  "not found",
  "internal server error",
  "a server error has occurred",
  "method not allowed",
  "bad gateway",
  "service unavailable",
  "gateway timeout",
  "function_invocation_failed",
  "unauthorized",
  "forbidden",
  "bad request",
  "unprocessable entity",
  "too many requests",
  "request failed",
  "status code",
  "network error",
  "failed to fetch",
  "load failed",
  "econnaborted",
  "err_network",
  "err_bad_request",
  "err_bad_response",
  "timeout of ",
  "unexpected token",
  "unexpected end of json",
  "syntaxerror",
  "typeerror",
  "referenceerror",
  "traceback",
  "sqlalchemy",
  "pymysql",
  "asyncmy",
  "http 4",
  "http 5",
  "(http ",
  "field required",
  "input should be",
  "value is not a valid",
  "string should have",
];

const HTTP_STATUS_CODE_REGEX =
  /\b(400|401|403|404|405|408|422|429|500|502|503|504)\b/;

export function isTechnicalErrorMessage(raw: unknown): boolean {
  if (typeof raw !== "string") return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("<!doctype") ||
    lower.startsWith("<html") ||
    lower.includes("</html>") ||
    lower.includes("<body")
  ) {
    return true;
  }

  if (HTTP_STATUS_CODE_REGEX.test(lower)) {
    return true;
  }

  return TECHNICAL_ERROR_MARKERS.some((marker) => lower.includes(marker));
}

export function getFriendlyHttpMessage(
  status?: number,
  fallback?: string
): string {
  if (fallback && !isTechnicalErrorMessage(fallback)) {
    // Only prefer custom fallback for 404 or unknown status;
    // keep clear messages for auth/rate-limit/server/network issues.
    if (status === 404) return fallback;
  }

  if (status == null) {
    return "Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.";
  }

  switch (status) {
    case 400:
    case 422:
      return "Data yang dimasukkan belum sesuai. Mohon periksa kembali.";
    case 401:
      return "Sesi Anda telah berakhir. Silakan masuk kembali.";
    case 403:
      return "Maaf, Anda tidak memiliki akses untuk melakukan aksi ini.";
    case 404:
      return "Data atau layanan tidak ditemukan saat ini.";
    case 408:
    case 504:
      return "Koneksi membutuhkan waktu terlalu lama. Silakan coba beberapa saat lagi.";
    case 429:
      return "Terlalu banyak percobaan. Mohon tunggu sebentar lalu coba lagi.";
    default:
      if (status >= 500) {
        return "Layanan sedang mengalami kendala sementara. Mohon coba beberapa saat lagi.";
      }
      return (
        fallback || "Terjadi kendala sementara. Silakan coba beberapa saat lagi."
      );
  }
}

function extractCandidateString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === "string" && item.trim()) {
        return item.trim();
      }
      if (item && typeof item === "object" && typeof (item as any).msg === "string") {
        const msg = (item as any).msg.trim();
        if (msg) return msg;
      }
    }
  }
  return null;
}

export function sanitizeUserErrorMessage(
  raw: unknown,
  status?: number,
  fallback?: string
): string {
  const candidate = extractCandidateString(raw);
  if (candidate && !isTechnicalErrorMessage(candidate)) {
    return candidate;
  }
  return getFriendlyHttpMessage(status, fallback);
}

export function extractFriendlyError(
  err: any,
  fallback = "Terjadi kendala sementara. Silakan coba lagi."
): string {
  const status: number | undefined =
    typeof err?.response?.status === "number" ? err.response.status : undefined;

  const data = err?.response?.data;
  const candidates = [
    data?.error?.message,
    data?.detail,
    data?.message,
    typeof data === "string" ? data : null,
    err?.message,
  ];

  for (const raw of candidates) {
    const str = extractCandidateString(raw);
    if (str && !isTechnicalErrorMessage(str)) {
      return str;
    }
  }

  if (status != null) {
    return getFriendlyHttpMessage(status, fallback);
  }

  if (
    err?.code === "ECONNABORTED" ||
    String(err?.message || "").toLowerCase().includes("timeout")
  ) {
    return "Koneksi membutuhkan waktu terlalu lama. Silakan coba beberapa saat lagi.";
  }

  if (
    err?.code === "ERR_NETWORK" ||
    String(err?.message || "").toLowerCase().includes("network error") ||
    String(err?.message || "").toLowerCase().includes("failed to fetch")
  ) {
    return "Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.";
  }

  return fallback;
}
