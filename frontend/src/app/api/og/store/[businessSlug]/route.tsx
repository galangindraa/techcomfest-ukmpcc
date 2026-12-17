import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import {
  deriveOgThemeFromAccent,
  fetchStoreSeoData,
  getBackendBaseUrl,
  slugToDisplayName,
} from "@/lib/store-seo";

export const runtime = "nodejs";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

const SUPPORTED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
]);

function resolveServerFetchUrl(rawUrl: string | null | undefined, requestOrigin: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  if (normalized.startsWith("/storage/")) {
    return `${getBackendBaseUrl()}${normalized}`;
  }
  return `${requestOrigin.replace(/\/+$/, "")}${normalized}`;
}

async function fetchImageAsDataUri(url: string | null): Promise<string | null> {
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "image/png,image/jpeg,image/gif,*/*;q=0.5" },
    });
    if (!res.ok) return null;
    const rawMime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!SUPPORTED_IMAGE_MIMES.has(rawMime)) {
      return null;
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 2.5 * 1024 * 1024) {
      return null;
    }
    const mime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const b64 = Buffer.from(buf).toString("base64");
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function clampText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ businessSlug: string }> }
) {
  const { businessSlug } = await context.params;
  const branchId = request.nextUrl.searchParams.get("branch")?.trim() || null;
  const tableParam = request.nextUrl.searchParams.get("table")?.trim() || null;
  const previewAccent = request.nextUrl.searchParams.get("accent")?.trim() || null;
  const modeParam = request.nextUrl.searchParams.get("mode")?.trim() || null;
  const requestOrigin = request.nextUrl.origin;

  const store = await fetchStoreSeoData(businessSlug, branchId);
  const storeName = store?.business_name?.trim() || slugToDisplayName(businessSlug) || "Toko Online";

  // 1. If owner uploaded a custom OG cover image (1200x630), render it full-bleed as PNG
  if (store?.og_image_url && modeParam !== "auto") {
    const customOgUri = await fetchImageAsDataUri(
      resolveServerFetchUrl(store.og_image_url, requestOrigin)
    );
    if (customOgUri) {
      return new ImageResponse(
        (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              backgroundColor: "#0f172a",
            }}
          >
            <img
              src={customOgUri}
              alt={store.og_title || storeName}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />
          </div>
        ),
        {
          width: OG_WIDTH,
          height: OG_HEIGHT,
          headers: {
            "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
          },
        }
      );
    }
  }

  // 2. Auto-generated branded OG card strictly matched to the store's chosen accent color
  const theme = deriveOgThemeFromAccent(previewAccent || store?.accent_color);
  const branches = Array.isArray(store?.branches) ? store.branches : [];
  const selectedBranch =
    branchId && branches.length > 0
      ? branches.find((b) => b.id === branchId) || null
      : null;

  const displayAddress = clampText(
    selectedBranch?.address ||
      (store?.address && store.address !== "Indonesia" ? store.address : "") ||
      "Pesan menu online langsung dari HP Anda",
    72
  );
  const displayDesc = clampText(
    (store?.og_description || "").trim() ||
      store?.description ||
      `Lihat menu lengkap ${storeName}, pesan langsung tanpa antre, dan bayar praktis lewat QRIS.`,
    115
  );
  const openingHours = store?.opening_hours || "Buka Setiap Hari";

  const products = Array.isArray(store?.products) ? store.products : [];
  const logoDataUri = await fetchImageAsDataUri(
    resolveServerFetchUrl(store?.logo_url, requestOrigin)
  );
  const initialChar = (storeName.charAt(0) || "M").toUpperCase();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "row",
          backgroundColor: theme.bgDark,
          backgroundImage: `linear-gradient(135deg, ${theme.bgMid} 0%, ${theme.bgDark} 68%)`,
          color: "#ffffff",
          fontFamily: "sans-serif",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Top solid accent bar in the exact chosen theme color */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 12,
            backgroundColor: theme.accent,
            display: "flex",
          }}
        />

        {/* Left column: Badge + Store Name + Description + Address */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "58px 40px 50px 60px",
            width: "62%",
            height: "100%",
          }}
        >
          {/* Badge + Opening Hours */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  backgroundColor: theme.accent,
                  color: "#ffffff",
                  fontSize: 17,
                  fontWeight: 800,
                  padding: "7px 16px",
                  borderRadius: 999,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                {tableParam
                  ? `MEJA ${tableParam.toUpperCase()}`
                  : selectedBranch
                  ? clampText(selectedBranch.name, 26)
                  : store?.delivery_enabled
                  ? "PESAN ONLINE & DELIVERY"
                  : "TOKO ONLINE RESMI"}
              </span>
            </div>
            <span
              style={{
                fontSize: 19,
                color: "rgba(255,255,255,0.82)",
                fontWeight: 600,
              }}
            >
              {openingHours}
            </span>
          </div>

          {/* Main Store Name & Description */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div
              style={{
                fontSize: storeName.length > 20 ? 54 : 68,
                fontWeight: 900,
                lineHeight: 1.06,
                letterSpacing: "-0.02em",
                color: "#ffffff",
                display: "flex",
              }}
            >
              {clampText(storeName, 40)}
            </div>
            <div
              style={{
                fontSize: 23,
                lineHeight: 1.42,
                color: "rgba(255,255,255,0.86)",
                fontWeight: 500,
                display: "flex",
              }}
            >
              {displayDesc}
            </div>
          </div>

          {/* Footer info pills tinted with theme color */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 12,
              borderTop: `1px solid ${theme.borderTint}`,
              paddingTop: 22,
            }}
          >
            <div
              style={{
                fontSize: 19,
                color: "rgba(255,255,255,0.95)",
                fontWeight: 600,
                display: "flex",
              }}
            >
              {displayAddress}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span
                style={{
                  backgroundColor: theme.chipBg,
                  border: `1px solid ${theme.borderTint}`,
                  color: "#ffffff",
                  fontSize: 16,
                  fontWeight: 700,
                  padding: "7px 14px",
                  borderRadius: 10,
                }}
              >
                {products.length > 0 ? `${products.length} Menu Tersedia` : "Lihat Menu Lengkap"}
              </span>
              {branches.length > 1 && (
                <span
                  style={{
                    backgroundColor: theme.chipBg,
                    border: `1px solid ${theme.borderTint}`,
                    color: "#ffffff",
                    fontSize: 16,
                    fontWeight: 700,
                    padding: "7px 14px",
                    borderRadius: 10,
                  }}
                >
                  {`${branches.length} Cabang Aktif`}
                </span>
              )}
              <span
                style={{
                  backgroundColor: theme.accent,
                  color: "#ffffff",
                  fontSize: 16,
                  fontWeight: 800,
                  padding: "7px 14px",
                  borderRadius: 10,
                }}
              >
                Bayar QRIS
              </span>
            </div>
          </div>
        </div>

        {/* Right column: Prominent Store Logo Showcase */}
        <div
          style={{
            width: "38%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "56px 56px 56px 12px",
          }}
        >
          {logoDataUri ? (
            <div
              style={{
                width: 340,
                height: 340,
                borderRadius: 36,
                overflow: "hidden",
                border: `5px solid ${theme.accent}`,
                backgroundColor: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <img
                src={logoDataUri}
                alt={storeName}
                width={340}
                height={340}
                style={{
                  width: 340,
                  height: 340,
                  objectFit: "cover",
                }}
              />
            </div>
          ) : (
            <div
              style={{
                width: 320,
                height: 320,
                borderRadius: 36,
                backgroundColor: theme.accent,
                border: "5px solid rgba(255,255,255,0.22)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 150,
                fontWeight: 900,
              }}
            >
              {initialChar}
            </div>
          )}
        </div>
      </div>
    ),
    {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}
