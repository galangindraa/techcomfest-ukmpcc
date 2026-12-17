"use client";

import { Suspense, useState, useEffect, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { storeService, StorefrontResponse } from "@/services/store.service";
import { useCustomerStore } from "@/stores/customer.store";
import { StoreVoucher, CustomerProfile } from "@/types/api";
import { formatIDR, getImageUrl } from "@/lib/utils";
import { StoreNotFound } from "@/components/store-not-found";
import { StoreWhatsAppLogin } from "@/components/store-wa-login";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Coins,
  Tag,
  CheckCircle2,
  ArrowRight,
  Store,
  ShoppingBag,
  History,
  Loader2,
} from "lucide-react";

function resolveSafeStoreRedirect(
  redirectParam: string | null,
  businessSlug: string
): string | null {
  if (!redirectParam) return null;
  const trimmed = redirectParam.trim();
  const allowedPrefix = `/store/${businessSlug}`;
  if (
    trimmed.startsWith(allowedPrefix) &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("://")
  ) {
    return trimmed;
  }
  return null;
}

function StoreCustomerLoginContent({
  businessSlug,
}: {
  businessSlug: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeRedirect = resolveSafeStoreRedirect(
    searchParams.get("redirect"),
    businessSlug
  );

  const { hydrateCustomer } = useCustomerStore();

  const [storeInfo, setStoreInfo] = useState<StorefrontResponse | null>(null);
  const [loadingStore, setLoadingStore] = useState(true);
  const [storeNotFound, setStoreNotFound] = useState(false);

  const [successData, setSuccessData] = useState<{
    customer: CustomerProfile;
    vouchers: StoreVoucher[];
  } | null>(null);

  useEffect(() => {
    hydrateCustomer(businessSlug);
  }, [hydrateCustomer, businessSlug]);

  useEffect(() => {
    const fetchStore = async () => {
      try {
        setLoadingStore(true);
        setStoreNotFound(false);
        const data = await storeService.getStorefront(businessSlug);
        setStoreInfo(data);
      } catch {
        setStoreInfo(null);
        setStoreNotFound(true);
      } finally {
        setLoadingStore(false);
      }
    };
    fetchStore();
  }, [businessSlug]);

  if (loadingStore) {
    return (
      <div className="flex h-[100dvh] overflow-hidden items-center justify-center bg-slate-100 p-4">
        <Card className="w-full max-w-md border-slate-200 bg-white shadow-sm rounded-2xl">
          <CardContent className="p-6 sm:p-8 space-y-5">
            <div className="flex flex-col items-center gap-3">
              <Skeleton className="h-14 w-14 rounded-2xl" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-3 w-52" />
            </div>
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (storeNotFound || !storeInfo) {
    return <StoreNotFound slug={businessSlug} />;
  }

  const storeDisplayName =
    storeInfo.business_name || storeInfo.business?.name || "Toko MITRA";

  const accentColor =
    storeInfo.business?.store_accent_color ||
    storeInfo.store_accent_color ||
    storeInfo.accent_color ||
    "#dc2626";

  const logoSrc = storeInfo.logo_url || storeInfo.business?.logo_url;

  return (
    <div className="flex h-[100dvh] overflow-hidden items-center justify-center bg-slate-100 p-3 sm:p-4 font-sans text-slate-800">
      <Card className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto scrollbar-none rounded-2xl border-slate-200 bg-white shadow-sm">
        <CardContent className="p-5 sm:p-7">
          {successData ? (
            <div className="space-y-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>

              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  Berhasil masuk
                </h1>
                <p className="mt-1 text-xs text-slate-600 font-medium">
                  Akun member kamu di <strong>{storeDisplayName}</strong> sudah siap dipakai
                </p>
              </div>

              <div className="rounded-2xl bg-slate-900 p-5 text-left text-white border border-white/10">
                <div className="border-b border-white/10 pb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Kartu Member
                  </span>
                  <Badge variant="secondary" className="text-[10px] font-mono tabular-nums">
                    {successData.customer.points} Poin
                  </Badge>
                </div>

                <div className="mt-4 space-y-0.5">
                  <p className="text-base font-semibold text-white">
                    {successData.customer.name}
                  </p>
                  <p className="font-mono tabular-nums text-xs text-slate-300">
                    {successData.customer.phone}
                  </p>
                </div>

                <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-between">
                  <div className="rounded-xl bg-white/10 px-3 py-2 border border-white/10">
                    <span className="text-[11px] font-medium text-slate-300 block">
                      Poin di toko ini
                    </span>
                    <span className="text-sm font-semibold flex items-center gap-1 font-mono tabular-nums text-amber-300 mt-0.5">
                      <Coins className="h-4 w-4 text-amber-400" />
                      {successData.customer.points} Poin
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-medium text-slate-300 block">
                      Toko
                    </span>
                    <span className="text-xs font-semibold text-white truncate max-w-[140px] block mt-0.5">
                      {storeDisplayName}
                    </span>
                  </div>
                </div>
              </div>

              {successData.vouchers.length > 0 && (
                <div className="space-y-2 text-left">
                  <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Tag style={{ color: accentColor }} className="h-3.5 w-3.5" />
                    <span>Voucher yang bisa dipakai</span>
                  </span>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {successData.vouchers.map((v) => (
                      <div
                        key={v.code}
                        style={{
                          borderColor: `${accentColor}25`,
                          backgroundColor: `${accentColor}06`,
                        }}
                        className="rounded-xl border p-3 flex items-center justify-between"
                      >
                        <div>
                          <span
                            style={{ color: accentColor }}
                            className="font-mono text-xs font-semibold"
                          >
                            {v.code}
                          </span>
                          <p className="text-[11px] font-medium text-slate-700">
                            {v.title}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                          {v.discount_type === "PERCENT"
                            ? `${v.discount_value}%`
                            : formatIDR(v.discount_value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 space-y-2">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => router.push(`/store/${businessSlug}`)}
                  style={{ backgroundColor: accentColor }}
                  className="w-full rounded-xl text-sm font-semibold text-white"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>Pesan Sekarang</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button asChild variant="outline" size="lg" className="w-full rounded-xl">
                  <Link href={`/store/${businessSlug}/profile`}>
                    <History style={{ color: accentColor }} className="h-4 w-4" />
                    <span>Profil &amp; Riwayat Pesanan</span>
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="text-center">
                <div
                  style={{
                    backgroundColor: `${accentColor}15`,
                    color: accentColor,
                  }}
                  className="inline-flex h-14 w-14 items-center justify-center rounded-2xl mb-3 border border-slate-200/50 shadow-2xs overflow-hidden"
                >
                  {logoSrc ? (
                    <img
                      src={getImageUrl(logoSrc)}
                      alt={storeDisplayName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Store className="h-7 w-7" />
                  )}
                </div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                  Masuk ke {storeDisplayName}
                </h1>
                <p className="mt-1 text-xs text-slate-600 font-medium">
                  Kirim 1 pesan WhatsApp untuk masuk atau daftar otomatis
                </p>
              </div>

              <StoreWhatsAppLogin
                businessSlug={businessSlug}
                accentColor={accentColor}
                onSuccess={(res) => {
                  if (safeRedirect) {
                    router.replace(safeRedirect);
                    return;
                  }
                  setSuccessData(res);
                }}
              />

              <div className="pt-3 border-t border-slate-100 text-center text-xs">
                <Link
                  href={safeRedirect || `/store/${businessSlug}`}
                  className="font-bold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 transition-colors"
                >
                  <span>Kembali ke Menu</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function StoreCustomerLoginPage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const resolvedParams = use(params);
  return (
    <Suspense
      fallback={
        <div className="flex h-[100dvh] overflow-hidden items-center justify-center bg-slate-100 p-4">
          <Loader2 className="h-7 w-7 animate-spin text-red-600" />
        </div>
      }
    >
      <StoreCustomerLoginContent businessSlug={resolvedParams.businessSlug} />
    </Suspense>
  );
}
