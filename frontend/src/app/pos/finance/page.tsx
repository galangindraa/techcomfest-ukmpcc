"use client";

import { useState, useEffect } from "react";
import {
  financeService,
  FinanceSummary,
  RealTransaction,
} from "@/services/finance.service";
import { exportToExcel } from "@/lib/excel-export";
import { formatIDR, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Plus,
  RefreshCw,
  Download,
  Search,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";

const INCOME_CATEGORIES = [
  { value: "penjualan_luar", label: "Penjualan Luar Kasir / Katering" },
  { value: "modal_tambahan", label: "Tambahan Modal Kas" },
  { value: "lainnya", label: "Pemasukan Lainnya" },
];

const EXPENSE_CATEGORIES = [
  { value: "bahan_baku", label: "Belanja Bahan Baku Dapur" },
  { value: "operasional", label: "Operasional (Listrik, Air, Internet)" },
  { value: "gaji_karyawan", label: "Gaji & Bonus Karyawan" },
  { value: "sewa_tempat", label: "Sewa Tempat / Perawatan" },
  { value: "lainnya", label: "Pengeluaran Lainnya" },
];

const formatPaymentMethod = (method?: string | null) => {
  const key = (method || "").toLowerCase();
  if (key === "cash") return "Tunai";
  if (key === "qris") return "QRIS";
  if (key === "transfer") return "Transfer";
  return method || "-";
};

export default function PosFinancePage() {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [transactions, setTransactions] = useState<RealTransaction[]>([]);
  const [filterType, setFilterType] = useState<"ALL" | "income" | "expense">("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [trxType, setTrxType] = useState<"income" | "expense">("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("bahan_baku");
  const [description, setDescription] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sumRes, txRes] = await Promise.all([
        financeService.getSummary(),
        financeService.getTransactions({ limit: 100 }),
      ]);
      setSummary(sumRes);
      setTransactions(txRes?.items ?? []);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.detail || "Gagal memuat buku kas"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openModal = (type: "income" | "expense") => {
    setTrxType(type);
    setCategory(type === "income" ? "penjualan_luar" : "bahan_baku");
    setAmount("");
    setDescription("");
    setPaymentMethod("cash");
    setDialogOpen(true);
  };

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return toast.error("Nominal harus lebih dari 0");
    }

    setSaving(true);
    try {
      if (trxType === "income") {
        await financeService.recordIncome({
          total_amount: numAmount,
          category,
          description: description.trim() || "Pemasukan manual",
          payment_method: paymentMethod,
        });
        toast.success("Pemasukan tersimpan");
      } else {
        await financeService.recordExpense({
          total_amount: numAmount,
          category,
          description: description.trim() || "Pengeluaran operasional",
          payment_method: paymentMethod,
        });
        toast.success("Pengeluaran tersimpan");
      }
      setDialogOpen(false);
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan catatan");
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    try {
      const rows = filteredTransactions.map((t, idx) => ({
        No: idx + 1,
        "No. Transaksi": t.transaction_number,
        Tanggal: formatDate(t.transaction_date),
        Tipe: t.transaction_type === "income" ? "Pemasukan" : "Pengeluaran",
        Kategori: t.category,
        Keterangan: t.description || "-",
        Metode: t.payment_method,
        Nominal: t.total_amount,
      }));
      exportToExcel(rows, `Buku_Kas_${Date.now()}`, "Pemasukan Pengeluaran");
      toast.success("File Excel buku kas terunduh");
    } catch (err: any) {
      toast.error(err?.message || "Gagal unduh Excel");
    }
  };

  const filteredTransactions = transactions.filter((t) => {
    const matchesType = filterType === "ALL" || t.transaction_type === filterType;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      t.description?.toLowerCase().includes(q) ||
      t.category?.toLowerCase().includes(q) ||
      t.transaction_number?.toLowerCase().includes(q) ||
      t.payment_method?.toLowerCase().includes(q);
    return matchesType && matchesSearch;
  });

  const netDiff = summary?.net_difference ?? 0;
  const isPositive = netDiff >= 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-red-600" />
            <h1 className="text-base font-semibold text-slate-900">
              Pemasukan &amp; Pengeluaran
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Rekap omzet kasir, catatan belanja bahan, dan arus kas toko
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant="destructive"
            onClick={() => openModal("expense")}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Catat Pengeluaran</span>
          </Button>
          <Button
            size="sm"
            onClick={() => openModal("income")}
            className="bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Catat Pemasukan</span>
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportExcel}>
            <Download className="h-3.5 w-3.5 text-slate-600" />
            <span>Unduh Excel</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={loadData}
            title="Muat ulang buku kas"
            aria-label="Muat ulang buku kas"
          >
            <RefreshCw className={`h-4 w-4 text-slate-600 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Total Pemasukan</span>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
              {formatIDR(summary?.total_income ?? 0)}
            </p>
            <span className="mt-1 block text-[11px] text-slate-600 tabular-nums">
              {summary?.income_count ?? 0} transaksi masuk bulan ini
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Total Pengeluaran</span>
              <TrendingDown className="h-4 w-4 text-rose-600" />
            </div>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-rose-600">
              {formatIDR(summary?.total_expense ?? 0)}
            </p>
            <span className="mt-1 block text-[11px] text-slate-600 tabular-nums">
              {summary?.expense_count ?? 0} transaksi keluar bulan ini
            </span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Selisih Arus Kas</span>
              <Wallet className={`h-4 w-4 ${isPositive ? "text-emerald-600" : "text-rose-600"}`} />
            </div>
            <p
              className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                isPositive ? "text-slate-900" : "text-rose-600"
              }`}
            >
              {formatIDR(netDiff)}
            </p>
            <span className="mt-1 block text-[11px] text-slate-600">
              Pemasukan dikurangi pengeluaran
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 gap-1">
          {[
            { key: "ALL", label: "Semua" },
            { key: "income", label: "Pemasukan" },
            { key: "expense", label: "Pengeluaran" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterType(tab.key as "ALL" | "income" | "expense")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                filterType === tab.key
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500 pointer-events-none" />
          <Input
            type="text"
            placeholder="Cari keterangan atau kategori"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Transactions Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Tanggal</TableHead>
                <TableHead>Tipe</TableHead>
                <TableHead>Kategori</TableHead>
                <TableHead>Keterangan</TableHead>
                <TableHead>Cara Bayar</TableHead>
                <TableHead className="text-right">Nominal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="font-medium">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-20 rounded-md" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-44" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-14" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-4 w-24 ml-auto" /></TableCell>
                  </TableRow>
                ))
              ) : filteredTransactions.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-12 text-center">
                    <div className="mx-auto max-w-sm space-y-2">
                      <Wallet className="mx-auto h-8 w-8 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-900">
                        {search || filterType !== "ALL"
                          ? "Catatan kas tidak ketemu"
                          : "Belum ada catatan kas"}
                      </p>
                      <p className="text-xs text-slate-600">
                        {search || filterType !== "ALL"
                          ? "Coba ganti filter atau kata kunci pencarian."
                          : "Penjualan kasir dan catatan belanja bakal muncul otomatis di sini."}
                      </p>
                      {(search || filterType !== "ALL") && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSearch("");
                            setFilterType("ALL");
                          }}
                        >
                          Reset Filter
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredTransactions.map((trx) => {
                  const isIncome = trx.transaction_type === "income";
                  return (
                    <TableRow key={trx.id}>
                      <TableCell className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDate(trx.transaction_date)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={isIncome ? "secondary" : "destructive"}
                          className={`gap-1 text-[11px] font-medium ${
                            isIncome
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : ""
                          }`}
                        >
                          {isIncome ? (
                            <ArrowUpRight className="h-3 w-3" />
                          ) : (
                            <ArrowDownRight className="h-3 w-3" />
                          )}
                          {isIncome ? "Masuk" : "Keluar"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-800 capitalize">
                        {trx.category.replace(/_/g, " ")}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700 max-w-xs truncate">
                        {trx.description || "-"}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                        {formatPaymentMethod(trx.payment_method)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono tabular-nums font-semibold text-xs whitespace-nowrap ${
                          isIncome ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {isIncome ? "+" : "-"}
                        {formatIDR(trx.total_amount)}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Modal Catat Pemasukan / Pengeluaran */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent onClose={() => setDialogOpen(false)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {trxType === "income" ? "Catat Pemasukan" : "Catat Pengeluaran"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateTransaction} className="space-y-4">
            <div>
              <Label htmlFor="trx-amount">Nominal (Rp)</Label>
              <Input
                id="trx-amount"
                type="number"
                min="1"
                required
                placeholder="50000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1.5 font-mono tabular-nums"
              />
            </div>

            <div>
              <Label htmlFor="trx-category">Kategori</Label>
              <select
                id="trx-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
              >
                {(trxType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map(
                  (c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <Label htmlFor="trx-method">Cara Bayar</Label>
              <select
                id="trx-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1.5 flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
              >
                <option value="cash">Tunai / Kas</option>
                <option value="transfer">Transfer Bank</option>
                <option value="qris">QRIS</option>
              </select>
            </div>

            <div>
              <Label htmlFor="trx-desc">Keterangan</Label>
              <Input
                id="trx-desc"
                type="text"
                placeholder={
                  trxType === "income"
                    ? "Contoh: Pesanan katering kantor"
                    : "Contoh: Beli susu UHT 10 karton"
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1.5"
              />
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Catatan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
