"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  Boxes,
  CheckCircle2,
  Clock,
  FileWarning,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useAuthStore } from "@/stores/auth.store";
import {
  fraudService,
  FraudAlertItem,
  FraudOverviewResponse,
  FraudStatus,
} from "@/services/fraud.service";

const CATEGORY_META: Record<
  string,
  { label: string; shortLabel: string; icon: typeof Boxes }
> = {
  INVENTORY_SHRINKAGE: {
    label: "Kebocoran Stok & BOM",
    shortLabel: "Stok & BOM",
    icon: Boxes,
  },
  CASHIER_ANOMALY: {
    label: "Anomali Kasir & Void",
    shortLabel: "Kasir & Void",
    icon: UserCheck,
  },
  RECEIPT_FRAUD: {
    label: "Nota Ganda & Mark-up OCR",
    shortLabel: "Nota OCR",
    icon: FileWarning,
  },
  CASH_LEAKAGE: {
    label: "Anomali Kas & Biaya",
    shortLabel: "Kas & Biaya",
    icon: Wallet,
  },
};

const STATUS_META: Record<FraudStatus, { label: string; badgeClass: string }> = {
  OPEN: {
    label: "Perlu Ditinjau",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
  },
  INVESTIGATING: {
    label: "Sedang Diinvestigasi",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  RESOLVED: {
    label: "Selesai Ditindaklanjuti",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  FALSE_POSITIVE: {
    label: "Ditandai Aman",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

function formatIDR(val: number): string {
  return `Rp${Math.round(val || 0).toLocaleString("id-ID")}`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderEvidenceChips(evidence: Record<string, any>): Array<{ label: string; value: string }> {
  const chips: Array<{ label: string; value: string }> = [];
  if (!evidence || typeof evidence !== "object") return chips;

  if (evidence.product_name) {
    chips.push({ label: "Bahan", value: String(evidence.product_name) });
  }
  if (typeof evidence.unexplained_out_qty === "number") {
    chips.push({
      label: "Keluar Non-POS",
      value: `${evidence.unexplained_out_qty.toLocaleString("id-ID")} ${evidence.unit || ""}`.trim(),
    });
  }
  if (typeof evidence.bom_sale_qty === "number") {
    chips.push({
      label: "Terpakai BOM",
      value: `${evidence.bom_sale_qty.toLocaleString("id-ID")} ${evidence.unit || ""}`.trim(),
    });
  }
  if (typeof evidence.increase_pct === "number") {
    chips.push({ label: "Kenaikan Harga", value: `+${evidence.increase_pct}%` });
  }
  if (typeof evidence.actual_unit_price === "number" && typeof evidence.baseline_unit_price === "number") {
    chips.push({
      label: "Harga Nota vs Standar",
      value: `${formatIDR(evidence.actual_unit_price)} vs ${formatIDR(evidence.baseline_unit_price)}`,
    });
  }
  if (typeof evidence.hours_apart === "number") {
    chips.push({ label: "Selang Waktu", value: `${evidence.hours_apart} jam` });
  }
  if (typeof evidence.z_score === "number") {
    chips.push({ label: "Z-Score", value: String(evidence.z_score) });
  }
  if (typeof evidence.cancel_rate_pct === "number") {
    chips.push({
      label: "Rasio Batal",
      value: `${evidence.cancelled_count}/${evidence.total_orders} (${evidence.cancel_rate_pct}%)`,
    });
  }
  if (evidence.latest_time_wib) {
    chips.push({ label: "Jam Terdeteksi", value: String(evidence.latest_time_wib) });
  }
  if (Array.isArray(evidence.transaction_numbers) && evidence.transaction_numbers.length > 0) {
    chips.push({ label: "No. Transaksi", value: evidence.transaction_numbers.slice(0, 2).join(", ") });
  } else if (evidence.transaction_number) {
    chips.push({ label: "No. Transaksi", value: String(evidence.transaction_number) });
  }
  if (Array.isArray(evidence.sample_order_numbers) && evidence.sample_order_numbers.length > 0) {
    chips.push({ label: "Order Terkait", value: evidence.sample_order_numbers.slice(0, 2).join(", ") });
  }
  if (Array.isArray(evidence.staff_on_shift) && evidence.staff_on_shift.length > 0) {
    chips.push({ label: "Staf Shift", value: evidence.staff_on_shift.join(", ") });
  }
  return chips;
}

export default function FraudGuardPage() {
  const { activeBranch } = useAuthStore();
  const [overview, setOverview] = useState<FraudOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "ALL" | "CLOSED">("ACTIVE");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fraudService.getOverview();
      setOverview(data);
    } catch (err: any) {
      toast.error(err?.response?.data?.error?.message || "Gagal memuat laporan AI Fraud Guard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, activeBranch?.id]);

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const fresh = await fraudService.runScan(30);
      setOverview(fresh);
      window.dispatchEvent(new Event("mitra:fraud-updated"));
      toast.success(
        fresh.open_count > 0
          ? `Audit selesai. Ditemukan ${fresh.open_count} indikasi anomali untuk ditinjau.`
          : "Audit selesai. Kondisi operasional cabang aman."
      );
    } catch (err: any) {
      toast.error(err?.response?.data?.error?.message || "Gagal menjalankan audit AI.");
    } finally {
      setScanning(false);
    }
  };

  const handleUpdateStatus = async (alert: FraudAlertItem, nextStatus: FraudStatus) => {
    setUpdatingId(alert.id);
    try {
      const note = noteDrafts[alert.id];
      await fraudService.updateAlertStatus(alert.id, nextStatus, note);
      const fresh = await fraudService.getOverview();
      setOverview(fresh);
      window.dispatchEvent(new Event("mitra:fraud-updated"));
      toast.success(`Status temuan diperbarui menjadi ${STATUS_META[nextStatus].label}.`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error?.message || "Gagal memperbarui status temuan.");
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredAlerts = useMemo(() => {
    const list = overview?.alerts || [];
    return list.filter((a) => {
      const isClosed = a.status === "RESOLVED" || a.status === "FALSE_POSITIVE";
      if (statusFilter === "ACTIVE" && isClosed) return false;
      if (statusFilter === "CLOSED" && !isClosed) return false;
      if (categoryFilter !== "ALL" && a.category !== categoryFilter) return false;
      return true;
    });
  }, [overview?.alerts, statusFilter, categoryFilter]);

  const riskLevelStyle =
    overview?.risk_level === "KRITIS"
      ? { badge: "bg-red-100 text-red-700 border-red-200", bar: "bg-red-600", text: "text-red-600" }
      : overview?.risk_level === "WASPADA"
      ? { badge: "bg-amber-100 text-amber-800 border-amber-200", bar: "bg-amber-500", text: "text-amber-700" }
      : { badge: "bg-emerald-100 text-emerald-700 border-emerald-200", bar: "bg-emerald-600", text: "text-emerald-700" };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">AI Fraud Guard</h1>
            <Badge variant="outline" className="border-slate-200 bg-white text-xs font-medium text-slate-700">
              {overview?.branch_name || activeBranch?.name || "Cabang Aktif"}
            </Badge>
            <Badge variant="outline" className="border-red-200 bg-red-50 text-[11px] font-semibold text-red-700">
              Hybrid Engine (Statistik + AI)
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Audit otomatis kebocoran stok BOM, anomali kasir & void, nota ganda, dan indikasi mark-up harga belanja.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" asChild className="h-9 rounded-lg border-slate-200 bg-white text-xs font-medium text-slate-700">
            <Link href="/pos/ai">
              <Bot className="mr-1.5 h-3.5 w-3.5 text-red-600" />
              Tanya di Asisten AI
            </Link>
          </Button>
          <Button
            type="button"
            onClick={handleRunScan}
            disabled={scanning || loading}
            className="h-9 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? "Menjalankan Audit..." : "Jalankan Audit AI"}
          </Button>
        </div>
      </div>

      {loading && !overview ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
          ))}
        </div>
      ) : overview ? (
        <>
          {/* KPI Summary Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Skor Risiko Cabang</span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${riskLevelStyle.badge}`}>
                  {overview.risk_level}
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className={`text-2xl font-semibold tabular-nums ${riskLevelStyle.text}`}>
                  {overview.risk_score}
                </span>
                <span className="text-xs text-slate-400 tabular-nums">/ 100</span>
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full transition-colors ${riskLevelStyle.bar}`}
                  style={{ width: `${Math.max(6, Math.min(100, overview.risk_score))}%` }}
                />
              </div>
            </Card>

            <Card className="border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Temuan Aktif</span>
                <ShieldAlert className="h-4 w-4 text-red-600" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
                {overview.open_count}
              </div>
              <p className="mt-2 text-xs text-slate-500 tabular-nums">
                {overview.high_count} tinggi · {overview.medium_count} sedang · {overview.low_count} rendah
              </p>
            </Card>

            <Card className="border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Estimasi Potensi Kebocoran</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
                {formatIDR(overview.estimated_total_loss)}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Akumulasi temuan aktif 30 hari terakhir
              </p>
            </Card>

            <Card className="border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Riwayat Audit</span>
                <Clock className="h-4 w-4 text-slate-400" />
              </div>
              <div className="mt-2 text-base font-semibold text-slate-900 tabular-nums">
                {overview.resolved_count} ditindaklanjuti
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Terakhir dicek: {formatDateTime(overview.last_scanned_at)}
              </p>
            </Card>
          </div>

          {/* AI Executive Summary + Pillar Coverage */}
          <Card className="border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-2 lg:max-w-3xl">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-50 text-red-600">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <h2 className="text-sm font-semibold text-slate-900">Ringkasan Eksekutif AI Auditor</h2>
                </div>
                <p className="text-sm leading-relaxed text-slate-700">{overview.ai_summary}</p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 lg:min-w-[290px]">
                {Object.entries(CATEGORY_META).map(([key, meta]) => {
                  const Icon = meta.icon;
                  const count = overview.category_counts?.[key] || 0;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategoryFilter(categoryFilter === key ? "ALL" : key)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                        categoryFilter === key
                          ? "border-red-300 bg-red-50 text-red-700"
                          : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate font-medium">{meta.shortLabel}</span>
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                          count > 0 ? "bg-red-600 text-white" : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              {(
                [
                  { id: "ACTIVE", label: `Perlu Ditinjau (${overview.open_count})` },
                  { id: "ALL", label: `Semua (${overview.alerts.length})` },
                  { id: "CLOSED", label: `Selesai / Aman (${overview.resolved_count})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    statusFilter === tab.id
                      ? "bg-red-600 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {categoryFilter !== "ALL" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCategoryFilter("ALL")}
                className="h-8 text-xs text-slate-600"
              >
                Tampilkan semua kategori
              </Button>
            )}
          </div>

          {/* Alerts List */}
          {filteredAlerts.length === 0 ? (
            <Card className="border-slate-200 bg-white p-10 text-center shadow-2xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">
                {statusFilter === "ACTIVE"
                  ? "Tidak ada temuan anomali aktif pada filter ini"
                  : "Belum ada catatan temuan untuk filter ini"}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Klik Jalankan Audit AI kapan saja untuk memeriksa ulang stok BOM, nota belanja OCR, dan transaksi kasir terbaru.
              </p>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredAlerts.map((alert) => {
                const cat = CATEGORY_META[alert.category] || {
                  label: alert.category,
                  shortLabel: alert.category,
                  icon: ShieldAlert,
                };
                const CatIcon = cat.icon;
                const stMeta = STATUS_META[alert.status] || STATUS_META.OPEN;
                const sevClass =
                  alert.severity === "HIGH"
                    ? "bg-red-600 text-white"
                    : alert.severity === "MEDIUM"
                    ? "bg-amber-500 text-white"
                    : "bg-slate-500 text-white";
                const sevLabel =
                  alert.severity === "HIGH"
                    ? "Risiko Tinggi"
                    : alert.severity === "MEDIUM"
                    ? "Risiko Sedang"
                    : "Risiko Rendah";
                const evidenceChips = renderEvidenceChips(alert.evidence);
                const isClosed = alert.status === "RESOLVED" || alert.status === "FALSE_POSITIVE";

                return (
                  <Card
                    key={alert.id}
                    className={`border-slate-200 bg-white p-5 shadow-2xs ${isClosed ? "opacity-80" : ""}`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${sevClass}`}>
                            {sevLabel} · {alert.risk_score}/100
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            <CatIcon className="h-3 w-3 text-slate-500" />
                            {cat.label}
                          </span>
                          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${stMeta.badgeClass}`}>
                            {stMeta.label}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">{alert.title}</h3>
                        <p className="text-sm leading-relaxed text-slate-600">{alert.description}</p>
                      </div>

                      <div className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 sm:text-right">
                        <div className="text-[11px] font-medium text-slate-500">Estimasi Dampak</div>
                        <div className="mt-0.5 text-base font-semibold text-red-600 tabular-nums">
                          {formatIDR(alert.estimated_loss)}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {formatDateTime(alert.detected_at)}
                        </div>
                      </div>
                    </div>

                    {/* Layer 1 Evidence Grid */}
                    {evidenceChips.length > 0 && (
                      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                        {evidenceChips.map((chip) => (
                          <div
                            key={`${alert.id}-${chip.label}`}
                            className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2"
                          >
                            <div className="text-[11px] text-slate-500">{chip.label}</div>
                            <div className="mt-0.5 text-xs font-semibold text-slate-800 tabular-nums truncate">
                              {chip.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Layer 2 Explainable AI Box */}
                    {alert.ai_explanation && (
                      <div className="mt-4 rounded-xl border border-red-100 bg-red-50/50 p-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
                          <Bot className="h-3.5 w-3.5" />
                          Analisis & Saran AI Auditor
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-700">
                          {alert.ai_explanation}
                        </p>
                      </div>
                    )}

                    {/* Owner Review Actions */}
                    <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex-1">
                        {isClosed ? (
                          <div className="text-xs text-slate-500">
                            Ditinjau oleh <span className="font-medium text-slate-700">{alert.reviewed_by_name || "Owner"}</span>
                            {alert.reviewed_at ? ` pada ${formatDateTime(alert.reviewed_at)}` : ""}
                            {alert.review_notes ? ` · Catatan: ${alert.review_notes}` : ""}
                          </div>
                        ) : (
                          <div className="relative max-w-md">
                            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                            <input
                              type="text"
                              value={noteDrafts[alert.id] ?? alert.review_notes ?? ""}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({ ...prev, [alert.id]: e.target.value }))
                              }
                              placeholder="Catatan tindak lanjut owner (opsional)..."
                              className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400 focus:border-red-400 focus:outline-none"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!isClosed ? (
                          <>
                            {alert.status !== "INVESTIGATING" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={updatingId === alert.id}
                                onClick={() => handleUpdateStatus(alert, "INVESTIGATING")}
                                className="h-8 border-amber-200 bg-amber-50 text-xs font-medium text-amber-800 hover:bg-amber-100"
                              >
                                Investigasi
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              disabled={updatingId === alert.id}
                              onClick={() => handleUpdateStatus(alert, "RESOLVED")}
                              className="h-8 bg-emerald-600 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              Tandai Selesai
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={updatingId === alert.id}
                              onClick={() => handleUpdateStatus(alert, "FALSE_POSITIVE")}
                              className="h-8 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Bukan Fraud
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={updatingId === alert.id}
                            onClick={() => handleUpdateStatus(alert, "OPEN")}
                            className="h-8 border-slate-200 text-xs font-medium text-slate-700"
                          >
                            Buka Ulang Temuan
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
