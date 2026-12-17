"use client";

import { useState, useEffect, useCallback } from "react";
import {
  subscriptionService,
  SubscriptionPlanItem,
  SubscriptionCatalogResponse,
  SubscriptionCheckoutResponse,
} from "@/services/subscription.service";
import { formatIDR } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Check,
  Copy,
  CreditCard,
  QrCode,
  RefreshCw,
} from "lucide-react";

interface PosPaywallProps {
  currentTier?: string;
  onSubscriptionActivated: () => void;
}

const POS_MODULES = [
  {
    code: "01",
    title: "Kasir Cepat & Struk WA",
    description:
      "Transaksi walk-in, diskon voucher, hitung kembalian, dan kirim struk ke WhatsApp.",
  },
  {
    code: "02",
    title: "QRIS & Virtual Account",
    description:
      "Kode QRIS dan Virtual Account langsung tampil di layar dengan cek bayar otomatis.",
  },
  {
    code: "03",
    title: "Layar Dapur (KDS)",
    description:
      "Pesanan yang sudah dibayar otomatis muncul di antrean layar dapur.",
  },
  {
    code: "04",
    title: "Stok & Takaran Resep",
    description:
      "Stok bahan baku langsung terpotong otomatis tiap menu terjual.",
  },
];

const PAYMENT_METHODS = [
  {
    id: "qris",
    label: "QRIS",
    fullLabel: "QRIS",
    hint: "Semua e-wallet & m-banking",
    image: "/images/payments/qris.jpg",
  },
  {
    id: "bca_va",
    label: "BCA VA",
    fullLabel: "BCA Virtual Account",
    hint: "BCA Mobile & ATM BCA",
    image: "/images/payments/bca.png",
  },
  {
    id: "bni_va",
    label: "BNI VA",
    fullLabel: "BNI Virtual Account",
    hint: "BNI Mobile & ATM BNI",
    image: "/images/payments/bni.jpg",
  },
  {
    id: "bri_va",
    label: "BRI VA",
    fullLabel: "BRI Virtual Account",
    hint: "BRImo & ATM BRI",
    image: "/images/payments/bri.png",
  },
  {
    id: "mandiri_bill",
    label: "Mandiri",
    fullLabel: "Mandiri Bill Payment",
    hint: "Livin' by Mandiri",
    image: "/images/payments/mandiri.png",
  },
] as const;

type CorePaymentMethod = (typeof PAYMENT_METHODS)[number]["id"];

export function PosPaywall({
  currentTier = "FREE",
  onSubscriptionActivated,
}: PosPaywallProps) {
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [durationMonths, setDurationMonths] = useState<1 | 12>(1);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("pro");
  const [paymentMethod, setPaymentMethod] = useState<CorePaymentMethod>("qris");
  const [submitting, setSubmitting] = useState(false);
  const [verifyingStatus, setVerifyingStatus] = useState(false);

  const [activeCharge, setActiveCharge] =
    useState<SubscriptionCheckoutResponse | null>(null);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [qrImgLoaded, setQrImgLoaded] = useState(false);

  const loadPlans = useCallback(async () => {
    try {
      setLoadingPlans(true);
      setPlansError(null);
      const res: SubscriptionCatalogResponse = await subscriptionService.getPlans();
      const fetched = res.plans || [];
      setPlans(fetched);
      if (fetched.length > 0) {
        setSelectedPlanId((prev) =>
          fetched.some((p) => p.id === prev) ? prev : fetched[0].id
        );
      }
    } catch {
      setPlansError("Gagal memuat daftar paket");
    } finally {
      setLoadingPlans(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const handleManualCheck = async () => {
    try {
      setVerifyingStatus(true);
      const status = await subscriptionService.getStatus();
      if (status.has_active_subscription) {
        toast.success(`Paket ${status.plan_name} sudah aktif, membuka kasir...`);
        onSubscriptionActivated();
      } else {
        toast.info(
          "Paket masih Free. Selesaikan pembayaran dulu untuk aktifkan kasir"
        );
      }
    } catch {
      toast.error("Gagal cek status paket");
    } finally {
      setVerifyingStatus(false);
    }
  };

  const checkChargeStatus = useCallback(
    async (paymentId: string, silent = false) => {
      try {
        if (!silent) setCheckingPayment(true);
        const updated = await subscriptionService.refreshPayment(paymentId);
        setActiveCharge((prev) =>
          prev ? { ...prev, payment_status: updated.payment_status } : prev
        );
        if (updated.payment_status === "SUCCESS") {
          toast.success("Pembayaran masuk, mengaktifkan kasir...");
          setPaymentDialogOpen(false);
          setActiveCharge(null);
          onSubscriptionActivated();
          return;
        }
        if (["EXPIRED", "FAILED", "CANCELED"].includes(updated.payment_status)) {
          if (!silent) {
            toast.error(
              "Tagihan habis waktu atau gagal. Buat tagihan baru ya"
            );
          }
          return;
        }
        if (!silent) {
          toast.info("Pembayaran belum masuk, cek lagi sebentar ya");
        }
      } catch {
        if (!silent) {
          toast.error("Gagal cek status pembayaran");
        }
      } finally {
        if (!silent) setCheckingPayment(false);
      }
    },
    [onSubscriptionActivated]
  );

  useEffect(() => {
    if (
      !paymentDialogOpen ||
      !activeCharge?.payment_id ||
      activeCharge.payment_status !== "PENDING"
    ) {
      return;
    }
    const timer = setInterval(() => {
      checkChargeStatus(activeCharge.payment_id, true);
    }, 4000);
    return () => clearInterval(timer);
  }, [
    paymentDialogOpen,
    activeCharge?.payment_id,
    activeCharge?.payment_status,
    checkChargeStatus,
  ]);

  const handleExecuteSubscribe = async () => {
    if (!selectedPlan) return;
    try {
      setSubmitting(true);
      const charge = await subscriptionService.createCheckout({
        plan_id: selectedPlan.id,
        duration_months: durationMonths,
        payment_method: paymentMethod,
      });
      setActiveCharge(charge);
      setQrImgLoaded(false);
      setPaymentDialogOpen(true);
      toast.info("Tagihan siap dibayar");
    } catch (err: any) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        "Gagal membuat tagihan";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} tersalin`);
    } catch {
      toast.error(`Gagal salin ${label}`);
    }
  };

  const selectedPlan =
    plans.find((p) => p.id === selectedPlanId) || plans[1] || plans[0];
  const activePrice = selectedPlan?.prices?.[String(durationMonths)] || 0;
  const activeMethodMeta =
    PAYMENT_METHODS.find(
      (m) => m.id === (activeCharge?.payment_method || paymentMethod)
    ) || PAYMENT_METHODS[0];

  return (
    <div className="w-full max-w-5xl mx-auto py-2 sm:py-4 px-2 sm:px-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Card className="lg:col-span-5 shadow-none border-slate-200">
          <CardHeader className="border-b border-slate-100 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <span>Paket:</span>
                <Badge
                  variant="outline"
                  className="font-mono font-semibold text-slate-900 border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px]"
                >
                  {currentTier} Tier
                </Badge>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleManualCheck}
                disabled={verifyingStatus}
                className="h-7 px-2.5 text-[11px] font-semibold text-slate-700"
              >
                <RefreshCw
                  className={`h-3 w-3 ${verifyingStatus ? "animate-spin" : ""}`}
                />
                <span>
                  {verifyingStatus ? "Mengecek..." : "Cek Status"}
                </span>
              </Button>
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-900 leading-snug">
                Aktifkan Paket untuk Pakai Kasir
              </h2>
              <p className="text-xs leading-relaxed text-slate-600">
                Kasir, daftar menu, pesanan online, stok bahan, dan riwayat
                penjualan aktif begitu paket berjalan.
              </p>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <Table>
              <TableBody>
                {POS_MODULES.map((mod) => (
                  <TableRow
                    key={mod.code}
                    className="hover:bg-transparent border-slate-100"
                  >
                    <TableCell className="w-9 align-top py-2.5 pl-4 pr-1 font-mono tabular-nums text-[11px] font-semibold text-slate-500">
                      {mod.code}
                    </TableCell>
                    <TableCell className="py-2.5 pr-4 pl-1">
                      <div className="text-xs font-semibold text-slate-900">
                        {mod.title}
                      </div>
                      <p className="text-[11px] leading-snug text-slate-600 mt-0.5">
                        {mod.description}
                      </p>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7 shadow-none border-slate-200">
          <CardHeader className="border-b border-slate-100 p-4 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">
                  Pilih Paket MITRA
                </CardTitle>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Bayar langsung lewat QRIS atau Virtual Account
                </p>
              </div>

              <div
                role="group"
                aria-label="Durasi berlangganan"
                className="inline-grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
              >
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setDurationMonths(1)}
                  className={`h-7 px-3 text-xs font-semibold ${
                    durationMonths === 1
                      ? "bg-white text-slate-900 shadow-2xs hover:bg-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Bulanan
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setDurationMonths(12)}
                  className={`h-7 px-3 text-xs font-semibold ${
                    durationMonths === 12
                      ? "bg-white text-slate-900 shadow-2xs hover:bg-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>Tahunan</span>
                  <span className="text-[10px] font-semibold text-red-700">
                    (-2 bln)
                  </span>
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-4 space-y-3.5">
            {loadingPlans ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 p-3 space-y-2"
                  >
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                ))}
              </div>
            ) : plansError ? (
              <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-2 w-full">
                  <span>{plansError}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={loadPlans}
                    className="h-7 text-xs shrink-0"
                  >
                    Coba Lagi
                  </Button>
                </AlertDescription>
              </Alert>
            ) : (
              <>
                <div
                  role="radiogroup"
                  aria-label="Pilihan paket"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  {plans.map((plan) => {
                    const isSelected = selectedPlan?.id === plan.id;
                    const price = plan.prices?.[String(durationMonths)] || 0;

                    return (
                      <button
                        key={plan.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`w-full text-left rounded-lg border p-3 transition-colors duration-150 ease-out cursor-pointer ${
                          isSelected
                            ? "border-red-600 bg-red-50/40 ring-1 ring-red-600"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {plan.name}
                          </span>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <span className="text-xs font-semibold text-slate-900">
                              {formatIDR(price)}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              /{durationMonths === 12 ? "thn" : "bln"}
                            </span>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1 line-clamp-2 leading-snug">
                          {plan.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {selectedPlan?.features && selectedPlan.features.length > 0 && (
                  <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2.5 min-h-[68px]">
                    <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                      Sudah termasuk di paket {selectedPlan.name}:
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1">
                      {selectedPlan.features.slice(0, 4).map((feat, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-1.5 text-[11px] text-slate-700"
                        >
                          <Check className="h-3.5 w-3.5 text-slate-700 shrink-0 mt-0.5" />
                          <span className="truncate">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">
                Cara Bayar
              </div>
              <div
                role="radiogroup"
                aria-label="Metode pembayaran digital"
                className="grid grid-cols-2 sm:grid-cols-3 gap-2"
              >
                {PAYMENT_METHODS.map((method) => {
                  const selected = paymentMethod === method.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setPaymentMethod(method.id)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        selected
                          ? "border-red-600 bg-red-50/40 ring-1 ring-red-600"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex h-7 w-9 items-center justify-center rounded bg-white border border-slate-200 p-0.5 shrink-0 overflow-hidden">
                        <img
                          src={method.image}
                          alt={method.label}
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {method.label}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {method.hint}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex-col items-stretch gap-2.5 border-t border-slate-100 p-4 pt-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-slate-600">
                Total ({selectedPlan?.name || "Paket"} &middot;{" "}
                {durationMonths === 12 ? "12 bulan" : "1 bulan"} &middot;{" "}
                {activeMethodMeta.label})
              </span>
              <span className="font-mono tabular-nums text-base font-semibold text-slate-900">
                {formatIDR(activePrice)}
              </span>
            </div>

            <Button
              type="button"
              size="lg"
              onClick={handleExecuteSubscribe}
              disabled={submitting || loadingPlans || !selectedPlan}
              className="w-full text-sm font-semibold"
            >
              <CreditCard className="h-4 w-4" />
              <span>
                {submitting ? "Membuat tagihan..." : "Aktifkan Paket"}
              </span>
            </Button>
          </CardFooter>
        </Card>
      </div>

      <Dialog
        open={paymentDialogOpen && Boolean(activeCharge)}
        onOpenChange={setPaymentDialogOpen}
      >
        <DialogContent
          onClose={() => setPaymentDialogOpen(false)}
          className="max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-base font-semibold">
              <div className="flex h-8 w-10 items-center justify-center rounded-md bg-white border border-slate-200 p-1 shrink-0 overflow-hidden">
                <img
                  src={activeMethodMeta.image}
                  alt={activeMethodMeta.label}
                  className="h-full w-full object-contain"
                />
              </div>
              <span>Bayar lewat {activeMethodMeta.label}</span>
            </DialogTitle>
            <DialogDescription>
              Selesaikan pembayaran lewat tagihan di bawah ini.
            </DialogDescription>
          </DialogHeader>

          {activeCharge && (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-baseline justify-between gap-2">
                <div className="text-xs text-slate-600 min-w-0">
                  <div>Order ID</div>
                  <div className="font-mono tabular-nums text-slate-900 font-semibold mt-0.5 truncate">
                    {activeCharge.order_id || activeCharge.payment_id}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs text-slate-600">Total Tagihan</div>
                  <div className="font-mono tabular-nums text-base font-semibold text-red-700 mt-0.5">
                    {formatIDR(activeCharge.amount)}
                  </div>
                </div>
              </div>

              {activeCharge.qr_code_url && (
                <div className="flex flex-col items-center gap-2 py-2">
                  <div className="relative h-56 w-56 rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center">
                    {!qrImgLoaded && (
                      <div className="absolute inset-2 flex flex-col items-center justify-center gap-2 bg-slate-50 rounded">
                        <QrCode className="h-6 w-6 text-slate-400" />
                        <span className="text-[11px] text-slate-500">
                          Memuat QRIS...
                        </span>
                      </div>
                    )}
                    <img
                      src={activeCharge.qr_code_url}
                      alt="Kode QRIS Pembayaran Paket"
                      onLoad={() => setQrImgLoaded(true)}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="text-xs text-slate-600 text-center">
                    Scan QRIS lewat e-wallet atau m-banking
                  </p>
                </div>
              )}

              {activeCharge.va_numbers && activeCharge.va_numbers.length > 0 && (
                <div className="space-y-2">
                  {activeCharge.va_numbers.map((va, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-11 items-center justify-center rounded-md bg-white border border-slate-200 p-1 shrink-0 overflow-hidden">
                          <img
                            src={activeMethodMeta.image}
                            alt={va.bank}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-500">
                            <span className="uppercase">{va.bank}</span> Virtual Account
                          </div>
                          <div className="font-mono tabular-nums text-sm sm:text-base font-semibold text-slate-900 mt-0.5 break-all">
                            {va.va_number}
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopyText(va.va_number, "Nomor VA")}
                        className="shrink-0"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin</span>
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {activeCharge.bill_key && (
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2">
                  {activeCharge.biller_code && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600">
                        Kode Perusahaan (Biller)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {activeCharge.biller_code}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-600">
                        Kode Pembayaran (Bill Key)
                      </div>
                      <div className="font-mono tabular-nums text-sm sm:text-base font-semibold text-slate-900 break-all">
                        {activeCharge.bill_key}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleCopyText(activeCharge.bill_key!, "Bill Key")
                      }
                      className="shrink-0"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin</span>
                    </Button>
                  </div>
                </div>
              )}

              {activeCharge.expiry_time && (
                <p className="text-xs text-slate-500 text-center">
                  Batas waktu bayar:{" "}
                  <span className="font-mono tabular-nums">{activeCharge.expiry_time}</span>
                </p>
              )}

              {["EXPIRED", "FAILED", "CANCELED"].includes(
                activeCharge.payment_status
              ) && (
                <Alert variant="destructive">
                  <AlertDescription>
                    Tagihan sudah tidak aktif ({activeCharge.payment_status}). Tutup
                    jendela ini lalu buat tagihan baru.
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPaymentDialogOpen(false)}
            >
              Tutup
            </Button>
            {activeCharge && (
              <Button
                type="button"
                disabled={checkingPayment}
                onClick={() => checkChargeStatus(activeCharge.payment_id, false)}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${checkingPayment ? "animate-spin" : ""}`}
                />
                <span>
                  {checkingPayment ? "Mengecek..." : "Cek Status"}
                </span>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
