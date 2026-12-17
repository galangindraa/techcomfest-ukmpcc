"use client";

import { useState, useEffect, useMemo, use, useCallback, useRef } from "react";
import { storeService } from "@/services/store.service";
import { playKitchenChime, unlockAudioContext } from "@/lib/kitchen-audio";
import { parseServerDate } from "@/lib/utils";
import { toast } from "sonner";
import {
  Bell,
  BellOff,
  Clock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Utensils,
  CheckCircle2,
  Flame,
  Volume2,
  Tv,
} from "lucide-react";

interface KdsItem {
  product_id?: string;
  product_name: string;
  category?: string;
  quantity: number | string;
  unit: string;
  unit_price: number | string;
  subtotal: number | string;
}

interface KdsOrder {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone?: string;
  fulfillment_method?: string;
  notes?: string;
  status: "CONFIRMED" | "PREPARING" | "READY" | "COMPLETED" | "CANCELLED" | string;
  payment_status: string;
  total_amount: number | string;
  created_at: string;
  items: KdsItem[];
}

export default function KitchenDisplayPage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const resolvedParams = use(params);
  const businessSlug = resolvedParams.businessSlug;

  const [orders, setOrders] = useState<KdsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<"ALL" | "CONFIRMED" | "PREPARING" | "READY">("ALL");

  // Audio state
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [currentTime, setCurrentTime] = useState("");
  const [isSyncOnline, setIsSyncOnline] = useState(true);
  const [kdsError, setKdsError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Keep track of seen order IDs to detect new orders and ring the chime
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const initialFetchDoneRef = useRef<boolean>(false);

  // Live Digital Clock (always WIB)
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZone: "Asia/Jakarta",
        }) + " WIB"
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullScreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Fetch KDS Orders
  const getKdsToken = () => {
    if (typeof window === "undefined") return undefined;
    return new URLSearchParams(window.location.search).get("kds_token") || undefined;
  };

  const getKdsBranchId = () => {
    if (typeof window === "undefined") return undefined;
    return new URLSearchParams(window.location.search).get("branch") || undefined;
  };

  const loadKdsOrders = useCallback(
    async (isBackground = false) => {
      if (!isBackground) setLoading(true);
      try {
        const data = await storeService.getKdsOrders(
          businessSlug,
          getKdsToken(),
          getKdsBranchId()
        );
        const orderList: KdsOrder[] = Array.isArray(data) ? data : [];

        // Check if there are newly arrived orders
        if (initialFetchDoneRef.current) {
          const hasNewOrder = orderList.some(
            (o) => !knownOrderIdsRef.current.has(o.id) && o.status !== "COMPLETED"
          );
          if (hasNewOrder && soundEnabled) {
            playKitchenChime();
            toast.info("Ada pesanan baru masuk");
          }
        }

        // Update known IDs
        orderList.forEach((o) => knownOrderIdsRef.current.add(o.id));
        initialFetchDoneRef.current = true;

        // Filter out completed orders older than 5 mins
        const activeOrders = orderList.filter((o) => o.status !== "COMPLETED");
        setOrders(activeOrders);
        setKdsError(null);
        setIsSyncOnline(true);
      } catch (err: any) {
        const statusCode = err?.response?.status;
        if (statusCode === 401 || statusCode === 403) {
          setKdsError("Link Layar Dapur sudah habis masa berlakunya. Buka lagi lewat tombol 'Layar Dapur' di Kasir ya.");
        } else if (statusCode === 404) {
          setKdsError("Toko nggak ketemu. Cek lagi alamat Layar Dapur-nya ya.");
        } else {
          setKdsError("Belum bisa ambil pesanan dapur. Cek koneksi internet ya.");
        }
        setIsSyncOnline(false);
      } finally {
        if (!isBackground) setLoading(false);
      }
    },
    [businessSlug, soundEnabled]
  );

  // Initial Load & Auto-Polling Sync
  useEffect(() => {
    loadKdsOrders();

    const onOnline = () => {
      setIsSyncOnline(true);
      loadKdsOrders(true);
    };
    const onOffline = () => setIsSyncOnline(false);

    setIsSyncOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const interval = setInterval(() => {
      loadKdsOrders(true);
    }, 4000);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearInterval(interval);
    };
  }, [businessSlug, loadKdsOrders]);

  // Audio Unlock Handler
  const handleEnableAudio = () => {
    const success = unlockAudioContext();
    if (success) {
      setAudioUnlocked(true);
      playKitchenChime();
      toast.success("Suara lonceng dapur aktif");
    }
  };

  const handleTestChime = () => {
    unlockAudioContext();
    setAudioUnlocked(true);
    playKitchenChime();
    toast.info("Tes bunyi lonceng pesanan...");
  };

  // Fullscreen Toggle for Smart TV
  const handleToggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullScreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullScreen(false);
    }
  };

  // Status Change Handler
  const handleUpdateStatus = async (orderId: string, newStatus: string) => {
    setUpdatingId(orderId);
    try {
      await storeService.updateKdsOrderStatus(businessSlug, orderId, newStatus, getKdsToken());
      const statusText =
        newStatus === "PREPARING"
          ? "Mulai disiapkan"
          : newStatus === "READY"
          ? "Pesanan siap"
          : newStatus === "COMPLETED"
          ? "Pesanan selesai"
          : newStatus;
      toast.success(`Status diubah: ${statusText}`);
      await loadKdsOrders(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Belum bisa ubah status pesanan.");
    } finally {
      setUpdatingId(null);
    }
  };

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    if (filterStatus === "ALL") return orders;
    return orders.filter((o) => o.status === filterStatus);
  }, [orders, filterStatus]);

  // Time elapsed calculator (in minutes, properly handling naive UTC server timestamps)
  const getElapsedMinutes = (dateStr: string) => {
    const parsed = parseServerDate(dateStr);
    if (!parsed) return 0;
    const diffMins = Math.floor((Date.now() - parsed.getTime()) / 60000);
    return Math.max(0, diffMins);
  };

  // Helper to extract Table, Delivery, or Takeaway label
  const parseTableInfo = (order: KdsOrder) => {
    if ((order.fulfillment_method || "").toUpperCase() === "DELIVERY") {
      return "Pesan Antar";
    }
    const notesLower = (order.notes || "").toLowerCase();
    const match = notesLower.match(/meja[:\s]*(\d+|[a-z0-9_-]+)/i);
    if (match) return `Meja ${match[1].toUpperCase()}`;
    if (notesLower.includes("takeaway") || order.fulfillment_method === "TAKEAWAY") {
      return "Bawa Pulang";
    }
    return "Ambil di Kasir";
  };

  return (
    <div
      onClick={() => {
        if (!audioUnlocked) handleEnableAudio();
      }}
      className="flex min-h-screen flex-col bg-slate-950 text-white font-sans selection:bg-red-600 selection:text-white"
    >
      {/* 1. TOP KDS BAR FOR SMART TV */}
      <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900/90 px-6 backdrop-blur-md">
        {/* Left: Brand & TV Badge */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600">
            <Utensils className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold text-white">
                Layar Pesanan Dapur
              </h1>
              <span className="flex items-center gap-1 rounded-md bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                <Tv className="h-3 w-3 text-red-400" />
                TV / Tablet
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono">
              Toko: <span className="font-semibold text-slate-200 capitalize">{businessSlug.replace(/-/g, " ")}</span>
            </p>
          </div>
        </div>

        {/* Center: Filter Tabs */}
        <div className="hidden md:flex items-center gap-2 rounded-xl bg-slate-950 p-1 border border-slate-800">
          <button
            onClick={() => setFilterStatus("ALL")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
              filterStatus === "ALL"
                ? "bg-red-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Semua ({orders.length})
          </button>
          <button
            onClick={() => setFilterStatus("CONFIRMED")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
              filterStatus === "CONFIRMED"
                ? "bg-amber-500 text-slate-950"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Menunggu ({orders.filter((o) => o.status === "CONFIRMED").length})
          </button>
          <button
            onClick={() => setFilterStatus("PREPARING")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
              filterStatus === "PREPARING"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Disiapkan ({orders.filter((o) => o.status === "PREPARING").length})
          </button>
          <button
            onClick={() => setFilterStatus("READY")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
              filterStatus === "READY"
                ? "bg-emerald-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Siap ({orders.filter((o) => o.status === "READY").length})
          </button>
        </div>

        {/* Right: Sound Controls, Fullscreen, & Live Clock */}
        <div className="flex items-center gap-3">
          {/* Live Sync Indicator */}
          <div className="hidden sm:flex items-center gap-1.5 rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-[11px] font-semibold">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isSyncOnline ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="text-slate-300">
              {isSyncOnline ? "Tersambung" : "Terputus"}
            </span>
          </div>

          {/* Sound Test Button */}
          <button
            onClick={handleTestChime}
            title="Uji coba nada lonceng pesanan"
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors"
          >
            <Volume2 className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden lg:inline">Tes Suara</span>
          </button>

          {/* Sound Toggle */}
          <button
            onClick={() => {
              setSoundEnabled(!soundEnabled);
              if (!soundEnabled) unlockAudioContext();
            }}
            title={soundEnabled ? "Nonaktifkan suara" : "Aktifkan suara"}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
              soundEnabled
                ? "border-emerald-600/50 bg-emerald-950/60 text-emerald-400 hover:bg-emerald-900/60"
                : "border-slate-700 bg-slate-800 text-slate-400 hover:bg-slate-700"
            }`}
          >
            {soundEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          {/* Refresh Button */}
          <button
            onClick={() => loadKdsOrders()}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
            title="Segarkan daftar tiket"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-500" : ""}`} />
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={handleToggleFullScreen}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
            title="Layar Penuh TV"
          >
            {isFullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          {/* Live Clock Display */}
          <div className="hidden xl:flex items-center gap-2 rounded-lg bg-slate-950 border border-slate-800 px-3.5 py-1 text-xs font-mono font-bold tabular-nums text-amber-400">
            <Clock className="h-3.5 w-3.5" />
            <span>{currentTime}</span>
          </div>
        </div>
      </header>

      {/* 2B. CONNECTION / AUTH ERROR BANNER */}
      {kdsError && (
        <div className="bg-red-950/90 border-b border-red-800 px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-100">
          <span className="font-semibold">{kdsError}</span>
          <button
            type="button"
            onClick={() => loadKdsOrders()}
            className="rounded-lg bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* 2. AUDIO PERMISSION UNLOCK BANNER (FOR SMART TV BROWSERS) */}
      {!audioUnlocked && (
        <div
          onClick={handleEnableAudio}
          className="cursor-pointer bg-amber-600 hover:bg-amber-700 px-4 py-2.5 text-center text-xs font-semibold text-white transition-colors flex items-center justify-center gap-2"
        >
          <Bell className="h-4 w-4" />
          <span>Tap di sini atau tekan remot TV sekali biar suara lonceng pesanan aktif</span>
          <span className="rounded-md bg-white/20 px-2 py-0.5 text-[11px] font-medium">Aktifkan Suara</span>
        </div>
      )}

      {/* 3. MAIN KDS TICKET GRID */}
      <main className="flex-1 p-6 overflow-y-auto">
        {loading && orders.length === 0 ? (
          <div className="flex h-96 flex-col items-center justify-center gap-3 text-slate-400">
            <RefreshCw className="h-8 w-8 animate-spin text-red-500" />
            <p className="text-sm font-semibold">Lagi nyambung ke dapur...</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="flex h-96 flex-col items-center justify-center gap-4 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-600">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-200">
                Antrean dapur lagi kosong
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Pesanan baru dari kasir atau QR meja bakal langsung muncul di sini.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
            {filteredOrders.map((order) => {
              const elapsedMins = getElapsedMinutes(order.created_at);
              const isUrgent = elapsedMins >= 15;
              const isWarning = elapsedMins >= 8 && elapsedMins < 15;
              const tableLabel = parseTableInfo(order);

              return (
                <div
                  key={order.id}
                  className={`flex flex-col rounded-2xl border bg-slate-900 overflow-hidden transition-colors ${
                    order.status === "CONFIRMED"
                      ? "border-amber-500/70"
                      : order.status === "PREPARING"
                      ? "border-blue-500/70"
                      : "border-emerald-500/70"
                  }`}
                >
                  {/* Ticket Header: Table number & Timer */}
                  <div
                    className={`flex items-center justify-between px-4 py-3 border-b ${
                      order.status === "CONFIRMED"
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                        : order.status === "PREPARING"
                        ? "bg-blue-500/10 border-blue-500/30 text-blue-300"
                        : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
                        {tableLabel}
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-slate-300">
                        #{order.order_number.slice(-6)}
                      </span>
                    </div>

                    {/* Timer Badge */}
                    <div
                      className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-mono font-bold tabular-nums ${
                        isUrgent
                          ? "bg-red-600 text-white"
                          : isWarning
                          ? "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      <span>{elapsedMins} mnt</span>
                    </div>
                  </div>

                  {/* Customer info & Notes */}
                  <div className="px-4 py-2 bg-slate-950/40 border-b border-slate-800 text-xs flex items-center justify-between text-slate-400 font-medium">
                    <span className="font-semibold text-slate-200 truncate">{order.customer_name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        order.status === "CONFIRMED"
                          ? "bg-amber-500/20 text-amber-300"
                          : order.status === "PREPARING"
                          ? "bg-blue-500/20 text-blue-300"
                          : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {order.status === "CONFIRMED"
                        ? "Menunggu"
                        : order.status === "PREPARING"
                        ? "Disiapkan"
                        : "Siap"}
                    </span>
                  </div>

                  {/* Order Items List */}
                  <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-80 divide-y divide-slate-800/80">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="pt-2.5 first:pt-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-slate-800 font-mono font-bold tabular-nums text-amber-400 text-xs px-1.5 shrink-0">
                              {Number(item.quantity)}x
                            </span>
                            <span className="text-sm font-semibold text-slate-100 leading-tight">
                              {item.product_name}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Order Notes / Special Customizations */}
                    {order.notes && (
                      <div className="pt-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 p-2 rounded-lg font-medium">
                        <span className="font-semibold text-amber-200">Catatan:</span> {order.notes}
                      </div>
                    )}
                  </div>

                  {/* Ticket Action Footer */}
                  <div className="p-3 border-t border-slate-800 bg-slate-950/80 flex items-center gap-2">
                    {order.status === "CONFIRMED" && (
                      <button
                        onClick={() => handleUpdateStatus(order.id, "PREPARING")}
                        disabled={updatingId === order.id}
                        className="flex-1 rounded-xl bg-blue-600 hover:bg-blue-700 py-2.5 text-xs font-semibold text-white transition-[background-color,transform] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-1.5"
                      >
                        <Flame className="h-3.5 w-3.5" />
                        <span>Mulai Siapkan</span>
                      </button>
                    )}

                    {order.status === "PREPARING" && (
                      <button
                        onClick={() => handleUpdateStatus(order.id, "READY")}
                        disabled={updatingId === order.id}
                        className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 py-2.5 text-xs font-semibold text-white transition-[background-color,transform] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Tandai Siap</span>
                      </button>
                    )}

                    {order.status === "READY" && (
                      <button
                        onClick={() => handleUpdateStatus(order.id, "COMPLETED")}
                        disabled={updatingId === order.id}
                        className="flex-1 rounded-xl bg-slate-700 hover:bg-slate-600 py-2.5 text-xs font-semibold text-white transition-[background-color,transform] active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Selesai Diambil</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
