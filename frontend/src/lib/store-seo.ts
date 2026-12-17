import type { Metadata } from "next";
import { headers } from "next/headers";

export interface StoreSeoBranch {
  id: string;
  name: string;
  code?: string | null;
  address?: string | null;
  phone_number?: string | null;
  is_main?: boolean;
}

export interface StoreSeoProduct {
  id: string;
  name: string;
  category?: string;
  price: number;
  image_url?: string | null;
  available?: boolean;
  is_available?: boolean;
}

export interface StoreSeoData {
  business_name: string;
  logo_url?: string | null;
  promo_banner_url?: string | null;
  og_title?: string | null;
  og_description?: string | null;
  og_image_url?: string | null;
  description?: string | null;
  address?: string | null;
  opening_hours?: string | null;
  accent_color?: string | null;
  header_bg?: string | null;
  whatsapp?: string | null;
  delivery_enabled?: boolean;
  selected_branch_id?: string | null;
  selected_branch_name?: string | null;
  branches?: StoreSeoBranch[];
  products?: StoreSeoProduct[];
}

export function getBackendBaseUrl(): string {
  return (process.env.BACKEND_URL || "http://localhost:8000").replace(/\/+$/, "");
}

export function getDefaultSiteOrigin(): string {
  const explicit = (process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const vercelProd = (process.env.VERCEL_PROJECT_PRODUCTION_URL || "").trim().replace(/\/+$/, "");
  if (vercelProd) return vercelProd.startsWith("http") ? vercelProd : `https://${vercelProd}`;
  const vercelUrl = (process.env.VERCEL_URL || "").trim().replace(/\/+$/, "");
  if (vercelUrl) return vercelUrl.startsWith("http") ? vercelUrl : `https://${vercelUrl}`;
  return "https://frontend-zeta-one-lkftmiwcdb.vercel.app";
}

export async function getRequestOrigin(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
      return `${proto}://${host}`.replace(/\/+$/, "");
    }
  } catch {
    // Fallback outside request context (e.g. static generation)
  }
  return getDefaultSiteOrigin();
}

export function slugToDisplayName(slug: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(slug);
    } catch {
      return slug;
    }
  })();
  return decoded
    .replace(/[-_]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function resolveAbsoluteAssetUrl(
  rawUrl: string | null | undefined,
  siteOrigin: string
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${siteOrigin.replace(/\/+$/, "")}${normalized}`;
}

export async function fetchStoreSeoData(
  businessSlug: string,
  branchId?: string | null
): Promise<StoreSeoData | null> {
  if (!businessSlug) return null;
  const backendUrl = getBackendBaseUrl();
  const qs = branchId && branchId.trim() ? `?branch_id=${encodeURIComponent(branchId.trim())}` : "";
  const url = `${backendUrl}/api/v1/store/${encodeURIComponent(businessSlug)}${qs}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      next: { revalidate: 30 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as StoreSeoData;
    if (!data || !data.business_name) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function sanitizeHexColor(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const cleaned = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned;
  return fallback;
}

/**
 * Derives a cohesive high-contrast dark background palette directly from the
 * store's chosen accent color so the OG card visibly mirrors the user's theme.
 */
export function deriveOgThemeFromAccent(rawAccent: string | null | undefined): {
  accent: string;
  bgDark: string;
  bgMid: string;
  chipBg: string;
  borderTint: string;
} {
  const accent = sanitizeHexColor(rawAccent, "#dc2626");
  const r = parseInt(accent.slice(1, 3), 16);
  const g = parseInt(accent.slice(3, 5), 16);
  const b = parseInt(accent.slice(5, 7), 16);

  const mixDark = (ratio: number, floor: number) => {
    const nr = Math.min(255, Math.max(floor, Math.round(r * ratio)));
    const ng = Math.min(255, Math.max(floor, Math.round(g * ratio)));
    const nb = Math.min(255, Math.max(floor, Math.round(b * ratio)));
    return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
  };

  return {
    accent,
    bgDark: mixDark(0.24, 14),
    bgMid: mixDark(0.42, 22),
    chipBg: `rgba(${r}, ${g}, ${b}, 0.24)`,
    borderTint: `rgba(${r}, ${g}, ${b}, 0.45)`,
  };
}

function shortCacheHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 7);
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export async function buildStoreMetadata(opts: {
  businessSlug: string;
  branchId?: string | null;
  table?: string | null;
}): Promise<Metadata> {
  const origin = await getRequestOrigin();
  const store = await fetchStoreSeoData(opts.businessSlug, opts.branchId);
  const fallbackName = slugToDisplayName(opts.businessSlug) || "Toko Online";
  const storeName = store?.business_name?.trim() || fallbackName;

  const branches = Array.isArray(store?.branches) ? store.branches : [];
  const requestedBranch =
    opts.branchId && branches.length > 0
      ? branches.find((b) => b.id === opts.branchId) || null
      : null;
  const activeBranch =
    requestedBranch ||
    (branches.length > 1
      ? branches.find((b) => b.id === store?.selected_branch_id) || null
      : branches[0] || null);

  const showBranchInTitle = Boolean(requestedBranch && branches.length > 1);
  const tableLabel = opts.table ? decodeURIComponent(opts.table).replace(/[-_]+/g, " ").trim() : "";

  const customOgTitle = (store?.og_title || "").trim();
  let title = customOgTitle || `${storeName} | Menu & Pesan Online`;
  if (tableLabel) {
    title = showBranchInTitle
      ? `${storeName} (${requestedBranch!.name}) · Meja ${tableLabel}`
      : `${storeName} · Meja ${tableLabel} | Pesan Dine-In`;
  } else if (showBranchInTitle) {
    title = `${storeName} (${requestedBranch!.name}) | Menu & Pesan Online`;
  }

  const displayAddress =
    requestedBranch?.address ||
    activeBranch?.address ||
    (store?.address && store.address !== "Indonesia" ? store.address : "");
  const hours = store?.opening_hours || "";
  const productCount = Array.isArray(store?.products) ? store.products.length : 0;

  const customOgDesc = (store?.og_description || "").trim();
  let description: string;
  if (customOgDesc) {
    description = truncateText(customOgDesc, 160);
  } else {
    const descParts: string[] = [];
    if (store?.description && store.description.trim()) {
      descParts.push(store.description.trim());
    } else {
      descParts.push(`Pesan menu favorit dari ${storeName} secara online tanpa antre.`);
    }
    if (displayAddress) {
      descParts.push(`Lokasi: ${displayAddress}.`);
    }
    if (hours) {
      descParts.push(`Buka ${hours}.`);
    }
    if (productCount > 0) {
      descParts.push(`${productCount} pilihan menu tersedia, bayar praktis QRIS.`);
    }
    description = truncateText(descParts.join(" "), 160);
  }

  const ogParams = new URLSearchParams();
  if (opts.branchId && opts.branchId.trim()) {
    ogParams.set("branch", opts.branchId.trim());
  }
  if (tableLabel) {
    ogParams.set("table", tableLabel);
  }
  const sig = shortCacheHash(
    [
      store?.business_name || "",
      store?.accent_color || "",
      store?.logo_url || "",
      store?.promo_banner_url || "",
      store?.og_image_url || "",
      store?.og_title || "",
      store?.og_description || "",
    ].join("|")
  );
  ogParams.set("v", sig);
  const ogImageUrl = `${origin}/api/og/store/${encodeURIComponent(opts.businessSlug)}?${ogParams.toString()}`;

  const canonicalPath = tableLabel
    ? `/store/${encodeURIComponent(opts.businessSlug)}/${encodeURIComponent(opts.table || "")}`
    : `/store/${encodeURIComponent(opts.businessSlug)}`;
  const shareUrl = `${origin}${canonicalPath}${
    opts.branchId && opts.branchId.trim() ? `?branch=${encodeURIComponent(opts.branchId.trim())}` : ""
  }`;

  const keywords = [
    storeName,
    `menu ${storeName}`,
    `pesan online ${storeName}`,
    `delivery ${storeName}`,
    displayAddress || "kuliner Indonesia",
    "pesan makanan online",
    "QRIS",
  ].filter(Boolean);

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical: `${origin}${canonicalPath}`,
    },
    robots: store
      ? {
          index: !tableLabel,
          follow: true,
          googleBot: {
            index: !tableLabel,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        }
      : { index: false, follow: false },
    openGraph: {
      type: "website",
      locale: "id_ID",
      url: shareUrl,
      siteName: storeName,
      title,
      description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export function buildStoreJsonLd(
  store: StoreSeoData,
  businessSlug: string,
  origin: string
): Record<string, unknown> {
  const storeUrl = `${origin}/store/${encodeURIComponent(businessSlug)}`;
  const ogImage = `${origin}/api/og/store/${encodeURIComponent(businessSlug)}`;
  const customOgAbs = resolveAbsoluteAssetUrl(store.og_image_url, origin);
  const logoAbs = resolveAbsoluteAssetUrl(store.logo_url, origin);
  const bannerAbs = resolveAbsoluteAssetUrl(store.promo_banner_url, origin);
  const images = [customOgAbs, bannerAbs, logoAbs, ogImage].filter((x): x is string => Boolean(x));

  const products = (store.products || []).slice(0, 15);
  const menuItems = products.map((p) => ({
    "@type": "MenuItem",
    name: p.name,
    image: resolveAbsoluteAssetUrl(p.image_url, origin) || undefined,
    offers: {
      "@type": "Offer",
      price: Number(p.price || 0),
      priceCurrency: "IDR",
      availability:
        p.available === false || p.is_available === false
          ? "https://schema.org/OutOfStock"
          : "https://schema.org/InStock",
    },
  }));

  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: store.business_name,
    description:
      store.og_description ||
      store.description ||
      `Pesan menu favorit dari ${store.business_name} secara online.`,
    url: storeUrl,
    image: images,
    logo: logoAbs || undefined,
    telephone: store.whatsapp || undefined,
    address: store.address
      ? {
          "@type": "PostalAddress",
          streetAddress: store.address,
          addressCountry: "ID",
        }
      : undefined,
    openingHours: store.opening_hours || undefined,
    acceptsReservations: false,
    hasMenu:
      menuItems.length > 0
        ? {
            "@type": "Menu",
            name: `Menu ${store.business_name}`,
            hasMenuSection: [
              {
                "@type": "MenuSection",
                name: "Menu Unggulan",
                hasMenuItem: menuItems,
              },
            ],
          }
        : undefined,
  };
}
