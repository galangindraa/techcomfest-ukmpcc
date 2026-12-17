"use client";

import { useState, useEffect } from "react";
import { useAuthStore } from "@/stores/auth.store";
import { financeService, RealTransaction } from "@/services/finance.service";
import { formatIDR, formatDate } from "@/lib/utils";
import { exportTransactionsToExcel } from "@/lib/excel-export";
import {
  printViaBrowser58mm,
  thermalPrinter,
  ThermalReceiptPayload,
} from "@/lib/thermal-printer";
import { toast } from "sonner";
import { History, Search, Download, RefreshCw, Printer, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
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

const formatPaymentMethod = (method?: string | null) => {
  const key = (method || "").toLowerCase();
  if (key === "cash") return "Tunai";
  if (key === "qris") return "QRIS";
  if (key === "transfer") return "Transfer";
  return method || "-";
};

export default function PosHistoryPage() {
  const { activeTenant, activeBranch, user } = useAuthStore();
  const [transactions, setTransactions] = useState<RealTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedTrx, setSelectedTrx] = useState<RealTransaction | null>(null);
  const [printing, setPrinting] = useState(false);

  const loadTransactions = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await financeService.getTransactions({
        transaction_type: "income",
        limit: 150,
      });
      setTransactions(res.items || []);
    } catch {
      setTransactions([]);
      setError("Gagal memuat riwayat penjualan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTransactions();
  }, []);

  const handleExport = () => {
    if (transactions.length === 0) {
      toast.info("Belum ada data penjualan untuk diunduh");
      return;
    }
    try {
      exportTransactionsToExcel(transactions);
      toast.success("File Excel riwayat penjualan terunduh");
    } catch (err: any) {
      toast.error(err.message || "Gagal unduh Excel");
    }
  };

  const buildReprintPayload = (trx: RealTransaction): ThermalReceiptPayload => {
    const items =
      trx.items && trx.items.length > 0
        ? trx.items.map((it) => ({
            name: it.item_name,
            quantity: Number(it.quantity),
            unitPrice: Number(it.unit_price),
            subtotal: Number(it.subtotal),
          }))
        : [
            {
              name: trx.description || "Penjualan Kasir",
              quantity: 1,
              unitPrice: Number(trx.total_amount),
              subtotal: Number(trx.total_amount),
            },
          ];

    const branchTitle = trx.branch_name || activeBranch?.name;
    return {
      storeName: branchTitle
        ? `${activeTenant?.business_name || "MITRA POS"} - ${branchTitle}`
        : activeTenant?.business_name || "MITRA POS",
      storeAddress: activeBranch?.address || undefined,
      storePhone: activeBranch?.phone_number || activeTenant?.store_whatsapp || undefined,
      receiptNumber: trx.transaction_number || trx.id.slice(0, 8),
      createdAt: trx.transaction_date || trx.created_at,
      cashierName: user?.full_name || undefined,
      customerName: trx.description?.replace(/^POS Kasir:\s*/i, "") || "Pelanggan",
      fulfillmentLabel: "Cetak Ulang Struk",
      items,
      totalAmount: Number(trx.total_amount),
      paymentMethod: trx.payment_method,
    };
  };

  const handleReprint = async (trx: RealTransaction, forceBrowser = false) => {
    const payload = buildReprintPayload(trx);
    setPrinting(true);
    try {
      if (forceBrowser) {
        printViaBrowser58mm(payload);
        return;
      }
      const mode = await thermalPrinter.connectAndPrintReceipt(payload);
      if (mode === "thermal") {
        toast.success("Struk dicetak ulang ke RPP02N");
      } else {
        toast.info("Membuka cetak 58mm lewat browser");
      }
    } catch (err: any) {
      if (err?.name === "NotFoundError") {
        toast.info("Pilih printer dibatalkan");
      } else {
        toast.error(err?.message || "Gagal cetak ulang struk");
      }
    } finally {
      setPrinting(false);
    }
  };

  const filtered = transactions.filter((t) => {
    const s = search.toLowerCase();
    return (
      t.id.toLowerCase().includes(s) ||
      (t.transaction_number && t.transaction_number.toLowerCase().includes(s)) ||
      (t.description && t.description.toLowerCase().includes(s)) ||
      (t.category && t.category.toLowerCase().includes(s))
    );
  });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <History className="h-5 w-5 text-red-600" />
            <span>Riwayat Penjualan</span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Semua penjualan kasir dan pesanan online. Klik Struk untuk lihat rincian atau cetak ulang.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Excel</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={loadTransactions}
            title="Muat ulang riwayat"
            aria-label="Muat ulang riwayat transaksi"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500 pointer-events-none" />
          <Input
            type="text"
            placeholder="Cari no. struk atau pelanggan"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>No. Struk</TableHead>
                <TableHead>Waktu (WIB)</TableHead>
                <TableHead>Keterangan</TableHead>
                <TableHead>Total Bayar</TableHead>
                <TableHead>Cara Bayar</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="font-medium">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                    <TableCell>
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-44" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16 rounded-md" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-7 w-20 ml-auto rounded-md" /></TableCell>
                  </TableRow>
                ))
              ) : error ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-12 text-center space-y-2">
                    <p className="text-xs font-medium text-rose-700">{error}</p>
                    <Button variant="outline" size="sm" onClick={loadTransactions}>
                      Coba Lagi
                    </Button>
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-12 text-center">
                    <div className="mx-auto max-w-sm space-y-2">
                      <ReceiptText className="mx-auto h-8 w-8 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-900">
                        {search ? "Penjualan tidak ketemu" : "Belum ada penjualan"}
                      </p>
                      <p className="text-xs text-slate-600">
                        {search
                          ? "Coba pakai kata kunci lain."
                          : "Transaksi kasir dan pesanan online bakal tercatat otomatis di sini."}
                      </p>
                      {search && (
                        <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                          Reset Pencarian
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((trx) => (
                  <TableRow key={trx.id}>
                    <TableCell className="font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {trx.transaction_number || trx.id.slice(0, 8)}
                    </TableCell>
                    <TableCell className="text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDate(trx.transaction_date || trx.created_at)}
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold text-slate-900">
                        {trx.description || "Penjualan Kasir"}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                        <span className="tabular-nums">
                          {trx.items && trx.items.length > 0
                            ? `${trx.items.length} jenis menu`
                            : trx.category}
                        </span>
                        {trx.branch_name && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-medium text-slate-700">
                            {trx.branch_name}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatIDR(trx.total_amount)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-[11px] font-medium">
                        {formatPaymentMethod(trx.payment_method)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedTrx(trx)}
                        className="h-7 text-[11px]"
                      >
                        <ReceiptText className="h-3.5 w-3.5" />
                        <span>Struk</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* MODAL DETAIL & CETAK ULANG STRUK */}
      <Dialog
        open={Boolean(selectedTrx)}
        onOpenChange={(open) => {
          if (!open) setSelectedTrx(null);
        }}
      >
        {selectedTrx && (
          <DialogContent onClose={() => setSelectedTrx(null)} className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-red-600" />
                <span className="tabular-nums">Struk {selectedTrx.transaction_number}</span>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">Waktu Transaksi</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatDate(selectedTrx.transaction_date || selectedTrx.created_at)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Cara Bayar</span>
                  <span className="font-semibold text-slate-900">
                    {formatPaymentMethod(selectedTrx.payment_method)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600 shrink-0">Keterangan</span>
                  <span className="font-medium text-slate-900 text-right">
                    {selectedTrx.description || "Penjualan Kasir"}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-600">
                  Rincian Pesanan
                </div>
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {selectedTrx.items && selectedTrx.items.length > 0 ? (
                    selectedTrx.items.map((it, idx) => (
                      <div key={it.id || idx} className="flex items-center justify-between p-2.5">
                        <div>
                          <div className="font-semibold text-slate-900">{it.item_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {it.quantity} x {formatIDR(it.unit_price)}
                          </div>
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatIDR(it.subtotal)}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-3 text-slate-600">
                      {selectedTrx.description || "Transaksi Penjualan"}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                <span className="text-sm font-semibold text-slate-700">Total Bayar</span>
                <span className="font-mono tabular-nums text-lg font-semibold text-red-600">
                  {formatIDR(selectedTrx.total_amount)}
                </span>
              </div>
            </div>

            <DialogFooter className="border-t border-slate-100 pt-3 flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={printing}
                onClick={() => handleReprint(selectedTrx, true)}
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak via Browser</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={printing}
                onClick={() => handleReprint(selectedTrx, false)}
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{printing ? "Mencetak..." : "Cetak RPP02N"}</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
