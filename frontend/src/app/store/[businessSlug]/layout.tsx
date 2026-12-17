import type { Metadata } from "next";
import {
  buildStoreJsonLd,
  buildStoreMetadata,
  fetchStoreSeoData,
  getRequestOrigin,
} from "@/lib/store-seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}): Promise<Metadata> {
  const { businessSlug } = await params;
  return buildStoreMetadata({ businessSlug });
}

export default async function StoreSlugLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;
  const [store, origin] = await Promise.all([
    fetchStoreSeoData(businessSlug),
    getRequestOrigin(),
  ]);

  const jsonLd = store ? buildStoreJsonLd(store, businessSlug, origin) : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
      )}
      {children}
    </>
  );
}
