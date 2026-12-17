import type { Metadata } from "next";
import { buildStoreMetadata } from "@/lib/store-seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ businessSlug: string; table: string }>;
}): Promise<Metadata> {
  const { businessSlug, table } = await params;
  return buildStoreMetadata({
    businessSlug,
    table,
  });
}

export default function StoreTableLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
