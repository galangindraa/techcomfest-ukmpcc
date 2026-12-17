import type { Metadata } from "next";
import { buildStoreMetadata } from "@/lib/store-seo";
import StoreTableOrderingPage from "./[table]/page";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ businessSlug: string }>;
  searchParams: Promise<{ branch?: string | string[] }>;
}): Promise<Metadata> {
  const [{ businessSlug }, sp] = await Promise.all([params, searchParams]);
  const rawBranch = Array.isArray(sp?.branch) ? sp.branch[0] : sp?.branch;
  return buildStoreMetadata({
    businessSlug,
    branchId: rawBranch || null,
  });
}

export default async function StoreSlugPage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;

  return (
    <StoreTableOrderingPage
      params={{
        businessSlug,
      }}
    />
  );
}
