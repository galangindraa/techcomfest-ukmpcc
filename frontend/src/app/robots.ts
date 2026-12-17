import type { MetadataRoute } from "next";
import { getDefaultSiteOrigin } from "@/lib/store-seo";

export default function robots(): MetadataRoute.Robots {
  const origin = getDefaultSiteOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/fitur", "/harga", "/store/"],
        disallow: ["/pos/", "/admin/", "/kds/", "/api/v1/", "/login", "/register"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
