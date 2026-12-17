"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PublicStoreDirectoryItem, storeService } from "@/services/store.service";
import { useCustomerStore } from "@/stores/customer.store";
import { getImageUrl } from "@/lib/utils";
import { StoreWhatsAppLogin } from "@/components/store-wa-login";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  ArrowRight,
  Clock,
  Coffee,
  LogOut,
  RefreshCw,
  Search,
  Star,
  Store,
  UserCircle2,
  Users,
  X,
} from "lucide-react";

const TYPE_LABELS: Record<string, string> = {
  coffee_shop: "Kedai Kopi",
  cafe: "Kafe & Bistro",
  restaurant: "Restoran",
  bakery: "Bakery & Pastry",
  retail: "Toko Ritel",
  retail_or_fnb: "Kuliner & Kopi",
};

type StoreFilter = "all" | "coffee" | "favorites";

const FAVORITES_KEY = "mitra_web_favorite_store_slugs";
const LAST_OPENED_KEY = "mitra_web_last_opened_store_slug";

export default function StoreDirectoryPage() {
  const router = useRouter();
  const { customer, customerToken, hydrateCustomer, setCustomer, logoutCustomer } =
    useCustomerStore();

  const [stores, setStores] = useState<PublicStoreDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<StoreFilter>("all");
  const [favoriteSlugs, setFavoriteSlugs] = useState<string[]>([]);
  const [lastOpenedSlug, setLastOpenedSlug] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [joinSplitOpen, setJoinSplitOpen] = useState(false);
  const [joinSplitCode, setJoinSplitCode] = useState("");
  const [joiningSplit, setJoiningSplit] = useState(false);

  const loadStores = async () => {
    try {
      setLoading(true);
      setError(false);
      const data = await storeService.listDirectory();
      setStores(Array.isArray(data) ? data : []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    hydrateCustomer();
    try {
      const savedFavs = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
      if (Array.isArray(savedFavs)) setFavoriteSlugs(savedFavs);
      const savedLast = localStorage.getItem(LAST_OPENED_KEY);
      if (savedLast) setLastOpenedSlug(savedLast);
    } catch {
      // ignore storage errors
    }
    void loadStores();
  }, [hydrateCustomer]);

  useEffect(() => {
    if (!customerToken) return;
    storeService
      .globalCustomerMe()
      .then((res) => {
        if (res?.customer) {
          setCustomer(res.customer);
        }
      })
      .catch((err) => {
        if (err?.response?.status === 401) {
          logoutCustomer();
        }
      });
  }, [customerToken, setCustomer, logoutCustomer]);

  const toggleFavorite = (slug: string) => {
    setFavoriteSlugs((prev) => {
      const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const markOpened = (slug: string) => {
    setLastOpenedSlug(slug);
    try {
      localStorage.setItem(LAST_OPENED_KEY, slug);
    } catch {
      // ignore
    }
  };

  const handleJoinSplit = async () => {
    const raw = joinSplitCode.trim();
    if (!raw) return;
    const match = raw.match(/\/split\/([A-Za-z0-9-]+)/i);
    const code = (match ? match[1] : raw).trim().toUpperCase();
    setJoiningSplit(true);
    try {
      const room = await storeService.getSplitBillRoom(code);
      setJoinSplitOpen(false);
      setJoinSplitCode("");
      router.push(`/store/${room.business_slug}/split/${room.split_code}`);
    } catch {
      toast.error("Kode Split Bill tidak ditemukan. Periksa kembali kodenya.");
    } finally {
      setJoiningSplit(false);
    }
  };

  const lastOpenedStore = useMemo(() => {
    if (!lastOpenedSlug) return null;
    return stores.find((s) => s.slug === lastOpenedSlug) || null;
  }, [stores, lastOpenedSlug]);

  const filteredStores = useMemo(() => {
    const active = stores.filter((s) => s.online_store_enabled !== false);
    const byFilter = active.filter((s) => {
      if (selectedFilter === "coffee") {
        const type = (s.business_type || "").toLowerCase();
        const name = (s.business_name || "").toLowerCase();
        return type === "coffee_shop" || type === "cafe" || name.includes("kopi") || name.includes("coffee");
      }
      if (selectedFilter === "favorites") {
        return favoriteSlugs.includes(s.slug);
      }
      return true;
    });

    const q = query.trim().toLowerCase();
    const matched = !q
      ? byFilter
      : byFilter.filter((s) =>
          `${s.business_name} ${s.slug} ${s.business_type || ""} ${s.business_address || ""} ${s.store_description || ""}`
            .toLowerCase()
            .includes(q)
        );

    return [...matched].sort((a, b) => {
      const aFav = favoriteSlugs.includes(a.slug);
      const bFav = favoriteSlugs.includes(b.slug);
      if (aFav !== bFav) return aFav ? -1 : 1;
      return a.business_name.localeCompare(b.business_name, "id");
    });
  }, [stores, selectedFilter, favoriteSlugs, query]);

  return (
    <div className="min-h-screen bg-[#E5E5EA] text-slate-900">
      <div className="mx-auto max-w-[430px] min-h-screen bg-[#F2F2F7] shadow-sm flex flex-col">
        {/* iOS Large Navigation Header */}
        <header className="sticky top-0 z-30 bg-[#F2F2F7]/92 backdrop-blur-md border-b border-black/[0.06] px-4 pt-3 pb-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[22px] font-bold tracking-tight text-slate-900 leading-tight">
              Pilih Kedai Kopi
            </h1>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setJoinSplitOpen(true)}
                aria-label="Gabung Split Bill"
                title="Gabung Split Bill"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-800 border border-black/[0.06] hover:bg-slate-50 active:scale-95 transition-transform"
              >
                <Users className="h-4 w-4 text-[#dc2626]" />
              </button>
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                aria-label="Akun Member Global"
                title={customer ? customer.name : "Masuk Akun Member"}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white border border-black/[0.06] hover:bg-slate-50 active:scale-95 transition-transform"
              >
                <UserCircle2
                  className={`h-5 w-5 ${customer ? "text-[#dc2626]" : "text-slate-700"}`}
                />
              </button>
            </div>
          </div>

          {/* iOS Search Field */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              placeholder="Cari nama kedai kopi..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 w-full rounded-[11px] bg-[#E5E5EA]/85 pl-9 pr-8 text-[13px] text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-300 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 pt-3 pb-10 space-y-5">
          {/* iOS Hero Photo Card */}
          {!query && (
            <div className="relative h-[156px] w-full overflow-hidden rounded-2xl bg-slate-900 shadow-2xs">
              <img
                src="/images/landing/cafe-counter.jpg"
                alt="Mitra Coffee & Dining"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/78 via-black/25 to-black/5" />
              <div className="absolute inset-x-0 bottom-0 p-3.5 flex items-end justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-[11px] font-semibold text-white/85">
                    Mitra Coffee &amp; Dining
                  </p>
                  <p className="text-[17px] font-bold text-white leading-tight">
                    Pesan kopi tanpa antre
                  </p>
                  <p className="text-[11px] text-white/85 leading-snug line-clamp-2">
                    Ambil sendiri (Takeaway), pesan antar ke lokasi, atau patungan Split Bill
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setJoinSplitOpen(true)}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-slate-900 shadow-xs active:scale-95 transition-transform"
                >
                  <Users className="h-3.5 w-3.5 text-[#dc2626]" />
                  <span>Split Bill</span>
                </button>
              </div>
            </div>
          )}

          {/* Last Opened Store Section (iOS InsetGrouped) */}
          {lastOpenedStore && !query && (
            <section className="space-y-1.5">
              <h2 className="px-2 text-[11px] font-semibold uppercase text-slate-500">
                Terakhir Dibuka
              </h2>
              <Link
                href={`/store/${lastOpenedStore.slug}`}
                onClick={() => markOpened(lastOpenedStore.slug)}
                className="flex items-center gap-3 rounded-2xl bg-white px-3.5 py-3 border border-black/[0.05] active:bg-slate-50 transition-colors"
              >
                <StoreLogoSquare store={lastOpenedStore} size={46} />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-slate-900 truncate">
                    {lastOpenedStore.business_name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    Lanjutkan pesan di /store/{lastOpenedStore.slug}
                  </p>
                </div>
                <span
                  style={{ color: lastOpenedStore.store_accent_color || "#dc2626" }}
                  className="shrink-0"
                >
                  <ArrowRight className="h-5 w-5" />
                </span>
              </Link>
            </section>
          )}

          {/* Filter Capsule Pills */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
            {(
              [
                { id: "all", label: "Semua" },
                { id: "coffee", label: "Kedai Kopi" },
                { id: "favorites", label: "Favorit" },
              ] as const
            ).map((f) => {
              const active = selectedFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFilter(f.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "bg-slate-900 text-white"
                      : "bg-[#E5E5EA]/85 text-slate-800 hover:bg-[#D1D1D6]/80"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* InsetGrouped Store List */}
          <section className="space-y-1.5">
            <h2 className="px-2 text-[11px] font-semibold uppercase text-slate-500">
              Daftar Kedai Kopi &amp; Toko ({filteredStores.length})
            </h2>

            {loading ? (
              <div className="rounded-2xl bg-white border border-black/[0.05] divide-y divide-slate-100 overflow-hidden">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="p-3.5 flex items-center gap-3">
                    <Skeleton className="h-[54px] w-[54px] rounded-xl shrink-0" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="rounded-2xl bg-white border border-black/[0.05] p-6 text-center space-y-3">
                <Store className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-xs font-semibold text-slate-800">
                  Daftar kedai belum dapat dimuat saat ini.
                </p>
                <button
                  type="button"
                  onClick={loadStores}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Muat Ulang</span>
                </button>
              </div>
            ) : filteredStores.length === 0 ? (
              <div className="rounded-2xl bg-white border border-black/[0.05] p-8 text-center space-y-1.5">
                <Coffee className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">
                  Belum ada kedai kopi yang cocok
                </p>
                <p className="text-xs text-slate-500">
                  Coba ubah filter atau kata kunci pencarian kamu.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-black/[0.05] divide-y divide-slate-100 overflow-hidden">
                {filteredStores.map((store) => {
                  const accent = store.store_accent_color || "#dc2626";
                  const typeLabel =
                    TYPE_LABELS[(store.business_type || "").toLowerCase()] || "Kuliner & Kopi";
                  const isFav = favoriteSlugs.includes(store.slug);

                  return (
                    <div
                      key={store.id}
                      className="flex items-center gap-3 px-3.5 py-3 hover:bg-slate-50/70 transition-colors"
                    >
                      <Link
                        href={`/store/${store.slug}`}
                        onClick={() => markOpened(store.slug)}
                        className="flex items-center gap-3 min-w-0 flex-1"
                      >
                        <StoreLogoSquare store={store} size={54} />

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-[15px] font-semibold text-slate-900 truncate">
                              {store.business_name}
                            </h3>
                            <span
                              style={{
                                backgroundColor: `${accent}18`,
                                color: accent,
                              }}
                              className="rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                            >
                              {typeLabel}
                            </span>
                          </div>

                          {store.store_description && (
                            <p className="text-xs text-slate-500 line-clamp-1">
                              {store.store_description}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            {store.store_hours ? (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3 shrink-0" />
                                <span>{store.store_hours}</span>
                              </span>
                            ) : (
                              <span>/store/{store.slug}</span>
                            )}
                            {(store.branches_count ?? 1) > 1 && (
                              <span
                                style={{ color: accent }}
                                className="font-semibold tabular-nums"
                              >
                                · {store.branches_count} Cabang
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>

                      <button
                        type="button"
                        onClick={() => toggleFavorite(store.slug)}
                        aria-label={isFav ? "Hapus dari favorit" : "Tambah ke favorit"}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            isFav ? "fill-amber-400 text-amber-400" : "text-slate-400"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Global Account Dialog */}
      <Dialog open={loginModalOpen} onOpenChange={setLoginModalOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {customer ? "Akun Member Global" : "Satu Akun untuk Semua Kedai"}
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              {customer
                ? "Akun WhatsApp kamu aktif di semua kedai MITRA. Poin dan voucher tetap terpisah per toko."
                : "Masuk sekali via WhatsApp tanpa password, otomatis aktif di semua kedai MITRA."}
            </DialogDescription>
          </DialogHeader>

          {customer ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-[#F2F2F7] p-3.5 space-y-1">
                <p className="text-sm font-semibold text-slate-900">{customer.name}</p>
                <p className="text-xs font-mono tabular-nums text-slate-600">{customer.phone}</p>
                {customer.email && (
                  <p className="text-xs text-slate-500">{customer.email}</p>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  logoutCustomer();
                  setLoginModalOpen(false);
                  toast.success("Kamu sudah keluar dari akun member.");
                }}
                className="w-full h-10 rounded-xl text-xs font-semibold text-red-600 border-red-200 hover:bg-red-50"
              >
                <LogOut className="mr-1.5 h-3.5 w-3.5" />
                Keluar Akun Member
              </Button>
            </div>
          ) : (
            <StoreWhatsAppLogin
              businessSlug={stores[0]?.slug || "kopi-kina"}
              onSuccess={({ customer: cust }) => {
                setCustomer(cust);
                setLoginModalOpen(false);
                toast.success(`Halo ${cust.name}, akun member kamu sudah aktif.`);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Join Split Bill Dialog */}
      <Dialog open={joinSplitOpen} onOpenChange={setJoinSplitOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Gabung Ruang Split Bill</DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Masukkan kode ruang patungan dari teman (Web atau iPhone), misalnya KOPI-7F3A9.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              type="text"
              placeholder="Contoh: KOPI-7F3A9"
              value={joinSplitCode}
              onChange={(e) => setJoinSplitCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleJoinSplit();
                }
              }}
              className="h-10 w-full rounded-xl border border-slate-200 bg-[#F2F2F7] px-3.5 font-mono text-sm font-semibold uppercase text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 focus:outline-none"
            />
            <Button
              type="button"
              disabled={!joinSplitCode.trim() || joiningSplit}
              onClick={() => void handleJoinSplit()}
              className="w-full h-10 rounded-xl bg-[#dc2626] hover:bg-red-700 text-xs font-semibold text-white"
            >
              {joiningSplit ? "Mencari Ruang..." : "Buka Ruang Split Bill"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StoreLogoSquare({ store, size }: { store: PublicStoreDirectoryItem; size: number }) {
  const accent = store.store_accent_color || "#dc2626";
  if (store.logo_url) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-xl overflow-hidden border border-black/[0.08] bg-white shrink-0"
      >
        <img
          src={getImageUrl(store.logo_url)}
          alt={store.business_name}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div
      style={{ width: size, height: size, backgroundColor: accent }}
      className="flex shrink-0 items-center justify-center rounded-xl text-base font-bold text-white"
    >
      {(store.business_name || "M").charAt(0).toUpperCase()}
    </div>
  );
}
