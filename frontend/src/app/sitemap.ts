import type { MetadataRoute } from "next";
import { getBackendBaseUrl, getDefaultSiteOrigin } from "@/lib/store-seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getDefaultSiteOrigin();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: origin,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${origin}/fitur`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${origin}/harga`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${getBackendBaseUrl()}/api/v1/store/directory/list`, {
      signal: controller.signal,
      next: { revalidate: 3600 },
    });
    clearTimeout(timer);
    if (!res.ok) return staticEntries;

    const stores = (await res.json()) as Array<{ slug?: string }>;
    const storeEntries: MetadataRoute.Sitemap = (Array.isArray(stores) ? stores : [])
      .filter((s) => Boolean(s?.slug))
      .map((s) => ({
        url: `${origin}/store/${encodeURIComponent(s.slug!)}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.9,
      }));

    return [...staticEntries, ...storeEntries];
  } catch {
    return staticEntries;
  }
}
