"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { storeService, SplitBillRoom, SplitBillShare } from "@/services/store.service";
import { useCustomerStore } from "@/stores/customer.store";
import { formatIDR, getImageUrl } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  QrCode,
  Receipt,
  RefreshCw,
  Share2,
  Users,
  X,
} from "lucide-react";

const PAYMENT_OPTIONS = [
  { id: "qris", name: "QRIS Instan", desc: "GoPay, OVO, DANA, ShopeePay, m-Banking", logo: "/images/payments/qris.jpg" },
  { id: "bca_va", name: "BCA Virtual Account", desc: "m-BCA, myBCA, ATM BCA", logo: "/images/payments/bca.png" },
  { id: "bni_va", name: "BNI Virtual Account", desc: "wondr / BNI Mobile, ATM BNI", logo: "/images/payments/bni.jpg" },
  { id: "bri_va", name: "BRI Virtual Account", desc: "BRImo, ATM BRI", logo: "/images/payments/bri.png" },
  { id: "mandiri", name: "Mandiri Bill Payment", desc: "Livin' by Mandiri, ATM Mandiri", logo: "/images/payments/mandiri.png" },
];

export default function SplitBillRoomPage({
  params,
}: {
  params: Promise<{ businessSlug: string; code: string }>;
}) {
  const { businessSlug, code } = use(params);
  const { customer } = useCustomerStore();

  const [room, setRoom] = useState<SplitBillRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [showQrBox, setShowQrBox] = useState(true);

  // Payment flow for a single share
  const [selectedShare, setSelectedShare] = useState<SplitBillShare | null>(null);
  const [payerName, setPayerName] = useState("");
  const [selectedMethod, setSelectedMethod] = useState("qris");
  const [charging, setCharging] = useState(false);

  const [activeCharge, setActiveCharge] = useState<{
    share: SplitBillShare;
    method: string;
    chargeData: any;
  } | null>(null);
  const [countdown, setCountdown] = useState(1800);
  const [checkingShare, setCheckingShare] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (customer?.name && !payerName) {
      setPayerName(customer.name);
    }
  }, [customer?.name]);

  const fetchRoom = async (silent = false) => {
    try {
      if (!silent) setRefreshing(true);
      const data = await storeService.getSplitBillRoom(code);
      setRoom(data);
      setNotFoundError(null);
    } catch (err: any) {
      if (!silent) {
        setNotFoundError(
          err?.response?.data?.detail || "Ruang Split Bill tidak ditemukan atau sudah berakhir."
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchRoom(false);
  }, [code]);

  // Live polling every 3s so payments from iOS or Web appear immediately
  useEffect(() => {
    if (!room || room.all_paid || room.order_status === "CANCELLED") return;
    const interval = setInterval(() => {
      fetchRoom(true);
    }, 3000);
    return () => clearInterval(interval);
  }, [room?.split_code, room?.all_paid, room?.order_status]);

  // Generate QR code for sharing this Split Bill room
  useEffect(() => {
    if (!room) return;
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/store/${room.business_slug || businessSlug}/split/${room.split_code}`
        : room.share_url;
    QRCode.toDataURL(url, { width: 240, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [room?.split_code, room?.business_slug, businessSlug]);

  // Auto-polling active share payment
  useEffect(() => {
    if (!activeCharge || !room) return;

    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    const poller = setInterval(async () => {
      try {
        const res = await storeService.syncSplitBillSharePayment(
          room.split_code,
          activeCharge.share.id
        );
        if (res.room) setRoom(res.room);
        if (res.share_status === "PAID") {
          clearInterval(poller);
          clearInterval(timer);
          setActiveCharge(null);
          toast.success(
            res.all_paid
              ? "Semua bagian lunas. Pesanan langsung masuk ke dapur."
              : `${activeCharge.share.label} sudah lunas.`
          );
        }
      } catch {
        // silent poll retry
      }
    }, 2500);

    return () => {
      clearInterval(timer);
      clearInterval(poller);
    };
  }, [activeCharge?.share.id, room?.split_code]);

  const handleCopy = (val: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val);
    }
    setCopiedField(label);
    toast.success(`${label} disalin.`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const getShareUrl = () => {
    if (!room) return "";
    if (typeof window !== "undefined") {
      return `${window.location.origin}/store/${room.business_slug || businessSlug}/split/${room.split_code}`;
    }
    return room.share_url;
  };

  const handleShareWhatsApp = () => {
    if (!room) return;
    const url = getShareUrl();
    const text = `Yuk patungan Split Bill ${room.business_name} (${room.order_number})\nTotal: ${formatIDR(room.total_amount)}\nKode: ${room.split_code}\n\nBuka link ini buat bayar bagian kamu:\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const handleStartSharePayment = async () => {
    if (!room || !selectedShare) return;
    setCharging(true);
    try {
      const chargeData = await storeService.chargeSplitBillShare(
        room.split_code,
        selectedShare.id,
        {
          payment_method: selectedMethod,
          payer_name: payerName.trim() || undefined,
        }
      );
      setActiveCharge({
        share: selectedShare,
        method: selectedMethod,
        chargeData,
      });
      setCountdown(1800);
      setSelectedShare(null);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal menyiapkan pembayaran bagian ini.");
      fetchRoom(true);
    } finally {
      setCharging(false);
    }
  };

  const handleManualSyncShare = async () => {
    if (!room || !activeCharge) return;
    setCheckingShare(true);
    try {
      const res = await storeService.syncSplitBillSharePayment(
        room.split_code,
        activeCharge.share.id
      );
      if (res.room) setRoom(res.room);
      if (res.share_status === "PAID") {
        setActiveCharge(null);
        toast.success(
          res.all_paid
            ? "Semua bagian lunas. Pesanan langsung masuk ke dapur."
            : `${activeCharge.share.label} sudah lunas.`
        );
      } else {
        toast.info("Pembayaran belum masuk. Selesaikan di m-banking atau e-wallet dulu ya.");
      }
    } catch {
      toast.error("Gagal cek status pembayaran.");
    } finally {
      setCheckingShare(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const accentColor = room?.accent_color || "#dc2626";
  const progressPct =
    room && room.total_amount > 0
      ? Math.min(100, Math.round((room.paid_amount / room.total_amount) * 100))
      : 0;

  return (
    <div className="min-h-screen bg-[#E5E5EA] font-sans text-slate-900 flex justify-center">
      <div className="w-full max-w-[430px] min-h-screen bg-[#F2F2F7] shadow-sm flex flex-col relative pb-12">
        {/* iOS TOP BAR */}
        <header className="sticky top-0 z-40 h-12 bg-[#F2F2F7]/92 backdrop-blur-md border-b border-black/[0.06] px-4 flex items-center justify-between">
          <Link
            href={`/store/${room?.business_slug || businessSlug}`}
            style={{ color: accentColor }}
            className="flex items-center gap-1 text-[13px] font-semibold hover:opacity-80 transition-opacity"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Menu</span>
          </Link>
          <div className="text-center min-w-0 px-2">
            <h1 className="text-[14px] font-semibold text-slate-900 truncate">
              Ruang Split Bill
            </h1>
            <span className="text-[10px] text-slate-500 font-medium block leading-none">
              {room?.business_name || "Patungan Bayar"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => fetchRoom(false)}
            disabled={refreshing}
            className="p-1.5 rounded-full hover:bg-black/[0.05] text-slate-700"
            aria-label="Segarkan status split bill"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </header>

        {loading ? (
          <div className="p-4 space-y-3">
            <Skeleton className="h-36 w-full rounded-2xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : notFoundError || !room ? (
          <div className="p-6 text-center space-y-3 my-10">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-500">
              <Users className="h-6 w-6" />
            </div>
            <h2 className="text-sm font-semibold text-slate-900">Split Bill nggak ketemu</h2>
            <p className="text-xs text-slate-600">
              {notFoundError || "Cek lagi kode patungannya atau buka dari halaman toko."}
            </p>
            <Link
              href={`/store/${businessSlug}`}
              style={{ backgroundColor: accentColor }}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            >
              <span>Kembali ke Menu</span>
            </Link>
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {/* 1. PROGRESS SUMMARY CARD */}
            <div className="rounded-2xl bg-slate-900 p-4 text-white space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {room.logo_url ? (
                    <img
                      src={getImageUrl(room.logo_url)}
                      alt={room.business_name}
                      className="h-9 w-9 rounded-xl object-cover border border-white/15 bg-white shrink-0"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: accentColor }}
                      className="h-9 w-9 rounded-xl flex items-center justify-center font-semibold text-sm text-white shrink-0"
                    >
                      {room.business_name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">
                      {room.order_number}
                      {room.table_label ? ` · ${room.table_label}` : ""}
                    </p>
                    <p className="text-[11px] text-slate-300 truncate">
                      {room.branch_name ? `${room.branch_name} · ` : ""}
                      Dibuat oleh {room.customer_name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(room.split_code, "Kode Split Bill")}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 text-[11px] font-mono font-semibold text-white border border-white/15"
                >
                  <span>{room.split_code}</span>
                  {copiedField === "Kode Split Bill" ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-300" />
                  )}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-slate-300">
                    Terkumpul{" "}
                    <strong className="text-white font-mono tabular-nums">
                      {formatIDR(room.paid_amount)}
                    </strong>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-200">
                    Total {formatIDR(room.total_amount)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    style={{
                      width: `${progressPct}%`,
                      backgroundColor: room.all_paid ? "#10b981" : accentColor,
                    }}
                    className="h-full rounded-full transition-[width] duration-300"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span className="tabular-nums">
                    {room.paid_count} dari {room.total_shares} bagian lunas
                  </span>
                  <span className="tabular-nums">
                    {room.all_paid
                      ? "100% Lunas"
                      : `Sisa ${formatIDR(room.remaining_amount)}`}
                  </span>
                </div>
              </div>

              {room.all_paid && (
                <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-3 py-2 flex items-center gap-2 text-xs text-emerald-100">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Semua bagian sudah lunas. Pesanan otomatis masuk ke dapur.</span>
                </div>
              )}
            </div>

            {/* 2. SHARE WITH FRIENDS (QR + WA + LINK) */}
            {!room.all_paid && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-slate-700" />
                    <div>
                      <h2 className="text-xs font-semibold text-slate-900">
                        Ajak Teman Bayar Bareng
                      </h2>
                      <p className="text-[11px] text-slate-600">
                        Bisa scan atau buka link dari iPhone maupun Web
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowQrBox((v) => !v)}
                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {showQrBox ? "Sembunyikan QR" : "Tampilkan QR"}
                  </button>
                </div>

                {showQrBox && qrDataUrl && (
                  <div className="flex flex-col items-center bg-white rounded-xl border border-slate-200 p-3">
                    <img
                      src={qrDataUrl}
                      alt={`QR Split Bill ${room.split_code}`}
                      className="h-40 w-40 object-contain"
                    />
                    <span className="mt-1.5 font-mono text-xs font-semibold text-slate-900">
                      Kode: {room.split_code}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Kirim ke WA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(getShareUrl(), "Link Split Bill")}
                    className="py-2 px-3 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {copiedField === "Link Split Bill" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedField === "Link Split Bill" ? "Tersalin" : "Salin Link"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* 3. SHARE LIST */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-slate-600" />
                  <span>
                    Daftar Bagian ({room.split_mode === "BY_ITEM" ? "Per Item" : "Bagi Rata"})
                  </span>
                </h2>
                {!room.all_paid && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Update otomatis
                  </span>
                )}
              </div>

              {room.shares.map((share) => {
                const isPaid = share.status === "PAID";
                return (
                  <div
                    key={share.id}
                    className={`rounded-2xl border p-3.5 space-y-2.5 ${
                      isPaid
                        ? "border-emerald-200 bg-emerald-50/40"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {share.label}
                        </p>
                        {isPaid && share.paid_by_name && (
                          <p className="text-[11px] text-emerald-700">
                            Dibayar oleh {share.paid_by_name}
                            {share.payment_method ? ` · ${share.payment_method.toUpperCase()}` : ""}
                          </p>
                        )}
                      </div>
                      <Badge
                        variant={isPaid ? "success" : "warning"}
                        className="rounded-full text-[10px] shrink-0"
                      >
                        {isPaid ? "Lunas" : "Belum Bayar"}
                      </Badge>
                    </div>

                    {share.items && share.items.length > 0 && (
                      <div className="rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2 space-y-1 text-[11px] text-slate-700">
                        {share.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between gap-2">
                            <span className="truncate">
                              {it.quantity}x {it.name}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                              {formatIDR(it.subtotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <span
                        style={!isPaid ? { color: accentColor } : undefined}
                        className={`font-mono tabular-nums text-sm font-bold ${
                          isPaid ? "text-emerald-700" : ""
                        }`}
                      >
                        {formatIDR(share.amount)}
                      </span>

                      {!isPaid && !room.all_paid && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedShare(share);
                            setSelectedMethod("qris");
                          }}
                          style={{ backgroundColor: accentColor }}
                          className="rounded-xl px-3.5 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          <span>Bayar Bagian Ini</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 4. ORDER ITEMS SUMMARY */}
            <details className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs group">
              <summary className="cursor-pointer list-none flex items-center justify-between font-semibold text-slate-900">
                <span className="inline-flex items-center gap-1.5">
                  <Receipt className="h-3.5 w-3.5 text-slate-600" />
                  <span>Rincian Pesanan ({room.items.length} menu)</span>
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-90" />
              </summary>
              <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
                {room.items.map((it) => (
                  <div key={it.id} className="flex justify-between gap-2 text-slate-700">
                    <span>
                      {Number(it.quantity)}x {it.product_name}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatIDR(it.subtotal)}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}

        {/* MODAL: PICK PAYMENT METHOD FOR SHARE */}
        {selectedShare && room && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs">
            <div className="w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl bg-white p-5 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Bayar {selectedShare.label}
                  </h3>
                  <p className="text-xs font-mono tabular-nums font-bold" style={{ color: accentColor }}>
                    {formatIDR(selectedShare.amount)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedShare(null)}
                  className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Nama kamu (opsional)
                </label>
                <input
                  type="text"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Biar teman tahu bagian ini sudah kamu bayar"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-700 block">
                  Pilih Cara Bayar
                </span>
                {PAYMENT_OPTIONS.map((opt) => {
                  const active = selectedMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedMethod(opt.id)}
                      style={
                        active
                          ? { borderColor: accentColor, backgroundColor: `${accentColor}08` }
                          : undefined
                      }
                      className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-colors ${
                        active ? "shadow-2xs" : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-white border border-slate-200 p-1 flex items-center justify-center overflow-hidden shrink-0">
                          <img src={opt.logo} alt={opt.name} className="h-full w-full object-contain" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-900">{opt.name}</p>
                          <p className="text-[10px] text-slate-600">{opt.desc}</p>
                        </div>
                      </div>
                      <div
                        style={
                          active
                            ? { borderColor: accentColor, backgroundColor: accentColor }
                            : undefined
                        }
                        className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                          active ? "text-white" : "border-slate-300"
                        }`}
                      >
                        {active && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={charging}
                onClick={handleStartSharePayment}
                style={{ backgroundColor: accentColor }}
                className="w-full py-3 rounded-xl text-xs font-semibold text-white hover:opacity-95 transition-opacity disabled:opacity-50"
              >
                {charging
                  ? "Menyiapkan tagihan..."
                  : `Lanjut Bayar · ${formatIDR(selectedShare.amount)}`}
              </button>
            </div>
          </div>
        )}

        {/* MODAL: LIVE CORE API QRIS / VA PAYMENT FOR THIS SHARE */}
        {activeCharge && room && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    {activeCharge.share.label}
                  </h3>
                  <span className="font-mono text-[10px] text-slate-500">
                    Split {room.split_code} · {room.order_number}
                  </span>
                </div>
                <div className="flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                  <Clock className="h-3 w-3 text-amber-600" />
                  <span className="font-mono tabular-nums">{formatTimer(countdown)}</span>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200 text-center space-y-0.5">
                <span className="text-[11px] text-slate-600 block">Nominal Bagian Ini</span>
                <span
                  style={{ color: accentColor }}
                  className="font-mono tabular-nums text-2xl font-bold block"
                >
                  {formatIDR(activeCharge.share.amount)}
                </span>
              </div>

              {activeCharge.method === "qris" ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-3 text-center space-y-2">
                  {activeCharge.chargeData?.qr_code_url ? (
                    <img
                      src={activeCharge.chargeData.qr_code_url}
                      alt="Kode QRIS"
                      className="h-52 w-52 mx-auto object-contain rounded-lg"
                    />
                  ) : (
                    <div className="h-52 w-52 mx-auto flex items-center justify-center bg-slate-50 rounded-xl text-xs text-slate-500">
                      Memuat QRIS...
                    </div>
                  )}
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Scan QR di atas pakai GoPay, OVO, DANA, ShopeePay, atau m-Banking kamu.
                  </p>
                </div>
              ) : activeCharge.method === "mandiri" ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs">
                  <div>
                    <span className="text-[11px] text-slate-600 block mb-1">Kode Perusahaan</span>
                    <div className="flex items-center justify-between bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {activeCharge.chargeData?.biller_code || "70012"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(activeCharge.chargeData?.biller_code || "70012", "Kode Perusahaan")
                        }
                        className="text-slate-700 font-semibold inline-flex items-center gap-1"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin</span>
                      </button>
                    </div>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-600 block mb-1">Kode Pembayaran</span>
                    <div className="flex items-center justify-between bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {activeCharge.chargeData?.bill_key || "-"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(activeCharge.chargeData?.bill_key || "", "Kode Pembayaran")
                        }
                        className="text-slate-700 font-semibold inline-flex items-center gap-1"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                  <span className="text-[11px] text-slate-600 block">Nomor Virtual Account</span>
                  <div className="flex items-center justify-between bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                    <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 select-all">
                      {activeCharge.chargeData?.va_numbers?.[0]?.va_number || "-"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          activeCharge.chargeData?.va_numbers?.[0]?.va_number || "",
                          "Nomor VA"
                        )
                      }
                      className="text-slate-700 font-semibold inline-flex items-center gap-1"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 space-y-2">
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  <span>Cek status otomatis tiap 2,5 detik</span>
                </div>
                <button
                  type="button"
                  disabled={checkingShare}
                  onClick={handleManualSyncShare}
                  style={{ color: accentColor, borderColor: `${accentColor}40` }}
                  className="w-full py-2 px-3 rounded-xl bg-white border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingShare ? "animate-spin" : ""}`} />
                  <span>{checkingShare ? "Lagi cek..." : "Sudah Bayar? Cek Status"}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveCharge(null);
                  fetchRoom(true);
                }}
                className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
