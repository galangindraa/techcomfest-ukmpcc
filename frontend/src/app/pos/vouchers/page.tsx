"use client";

import { useState, useEffect } from "react";
import {
  voucherService,
  RealVoucher,
  DynamicDiscountRecommendation,
  DynamicDiscountResponse,
} from "@/services/voucher.service";
import { formatIDR } from "@/lib/utils";
import { exportVouchersToExcel } from "@/lib/excel-export";
import { extractAuthError } from "@/lib/password-validation";
import { toast } from "sonner";
import { Tag, Plus, Download, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

export default function PosVouchersPage() {
  const [vouchers, setVouchers] = useState<RealVoucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [discountData, setDiscountData] = useState<DynamicDiscountResponse | null>(null);
  const [applyingCode, setApplyingCode] = useState<string | null>(null);

  const [newCode, setNewCode] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newType, setNewType] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [newValue, setNewValue] = useState("");
  const [newMinOrder, setNewMinOrder] = useState("");
  const [newMaxDiscount, setNewMaxDiscount] = useState("");

  const loadVouchers = async () => {
    setLoading(true);
    try {
      const [data, recs] = await Promise.all([
        voucherService.listVouchers(),
        voucherService.getRecommendations().catch(() => null),
      ]);
      setVouchers(data);
      setDiscountData(recs);
    } catch {
      setVouchers([]);
    } finally {
      setLoading(false);
    }
  };

  const handleApplyRecommendation = async (rec: DynamicDiscountRecommendation) => {
    try {
      setApplyingCode(rec.code);
      await voucherService.createVoucher({
        code: rec.code,
        title: rec.title,
        description: rec.description,
        discount_type: rec.discount_type,
        discount_value: rec.discount_value,
        min_order: rec.min_order,
        max_discount: rec.max_discount,
        usage_limit: rec.usage_limit,
        is_active: true,
      });
      toast.success(`Promo ${rec.code} diaktifkan`);
      await loadVouchers();
    } catch (err: any) {
      toast.error(extractAuthError(err, `Gagal mengaktifkan promo ${rec.code}`));
    } finally {
      setApplyingCode(null);
    }
  };

  useEffect(() => {
    loadVouchers();
  }, []);

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newTitle.trim() || !newValue) {
      toast.error("Isi kode, judul, dan nilai diskon dulu ya");
      return;
    }
    try {
      await voucherService.createVoucher({
        code: newCode.trim().toUpperCase(),
        title: newTitle.trim(),
        description: newDesc.trim() || undefined,
        discount_type: newType,
        discount_value: parseFloat(newValue) || 0,
        min_order: parseFloat(newMinOrder) || 0,
        max_discount: newMaxDiscount ? parseFloat(newMaxDiscount) : undefined,
        is_active: true,
      });
      toast.success(`Voucher ${newCode.trim().toUpperCase()} dibuat`);
      setModalOpen(false);
      setNewCode("");
      setNewTitle("");
      setNewDesc("");
      setNewValue("");
      setNewMinOrder("");
      setNewMaxDiscount("");
      loadVouchers();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal membuat voucher"));
    }
  };

  const handleToggleVoucher = async (id: string, code: string) => {
    try {
      const updated = await voucherService.toggleVoucher(id);
      toast.success(`Voucher ${code} sekarang ${updated.is_active ? "aktif" : "nonaktif"}`);
      loadVouchers();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal ubah status voucher"));
    }
  };

  const handleDeleteVoucher = async (id: string, code: string) => {
    if (!confirm(`Hapus voucher ${code}?`)) return;
    try {
      await voucherService.deleteVoucher(id);
      toast.success(`Voucher ${code} dihapus`);
      loadVouchers();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menghapus voucher"));
    }
  };

  const handleExport = () => {
    if (vouchers.length === 0) {
      toast.info("Belum ada voucher buat diunduh");
      return;
    }
    try {
      exportVouchersToExcel(vouchers);
      toast.success("File Excel voucher diunduh");
    } catch (err: any) {
      toast.error(err.message || "Gagal mengunduh Excel");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <Tag className="h-5 w-5 text-red-600" />
            <span>Promo &amp; Voucher</span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Buat kode diskon buat pelanggan pesan online atau langsung di kasir
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Voucher</span>
          </Button>
          <Button variant="outline" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Excel</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={loadVouchers}
            title="Muat ulang"
            aria-label="Muat ulang daftar voucher"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
        </div>
      </div>

      {discountData && discountData.recommendations.length > 0 && (
        <Card className="p-4 border-slate-200 bg-white space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Saran Promo Otomatis
              </h3>
              <p className="text-xs text-slate-600 tabular-nums">
                Dari {discountData.analyzed_transactions} transaksi 30 hari terakhir · Rata-rata belanja{" "}
                {formatIDR(discountData.average_order_value)} · {discountData.calendar_context}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {discountData.recommendations.map((rec) => (
              <div
                key={rec.code}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600">
                      {rec.strategy}
                    </span>
                    <span className="font-mono text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                      {rec.code}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900">{rec.title}</p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{rec.reason}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <span className="text-xs font-semibold tabular-nums text-slate-800">
                    {rec.discount_type === "PERCENT"
                      ? `${rec.discount_value}%`
                      : formatIDR(rec.discount_value)}{" "}
                    · Min. {formatIDR(rec.min_order)}
                  </span>
                  {rec.already_exists ? (
                    <Badge variant="outline" className="text-[11px] text-emerald-800 border-emerald-300 bg-emerald-50">
                      Sudah Aktif
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      disabled={applyingCode === rec.code}
                      onClick={() => handleApplyRecommendation(rec)}
                      className="h-7 text-xs bg-slate-900 hover:bg-slate-800 text-white"
                    >
                      {applyingCode === rec.code ? "Mengaktifkan..." : "Aktifkan"}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Kode</TableHead>
              <TableHead>Promo</TableHead>
              <TableHead>Diskon</TableHead>
              <TableHead>Min. Belanja</TableHead>
              <TableHead>Terpakai</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="font-medium">
            {loading ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <TableRow key={idx} className="hover:bg-transparent">
                  <TableCell><Skeleton className="h-6 w-24 rounded-md" /></TableCell>
                  <TableCell>
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-52" />
                    </div>
                  </TableCell>
                  <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                  <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                  <TableCell className="text-right"><Skeleton className="h-4 w-12 ml-auto" /></TableCell>
                </TableRow>
              ))
            ) : vouchers.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={7} className="py-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-900">
                    Belum ada promo aktif
                  </p>
                  <p className="text-xs text-slate-600">
                    Buat kode voucher pertama biar pelanggan makin semangat belanja.
                  </p>
                  <div className="pt-1">
                    <Button size="sm" onClick={() => setModalOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Buat Voucher</span>
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              vouchers.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className="font-mono font-semibold text-red-600 bg-red-50 border-red-200 px-2 py-0.5"
                    >
                      {v.code}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="font-semibold text-slate-900">{v.title}</div>
                    {v.description && (
                      <div className="text-[11px] text-slate-600 line-clamp-1">{v.description}</div>
                    )}
                  </TableCell>
                  <TableCell className="font-semibold tabular-nums text-slate-800">
                    {v.discount_type === "PERCENT"
                      ? `${v.discount_value}% ${v.max_discount ? `(Maks ${formatIDR(v.max_discount)})` : ""}`
                      : formatIDR(v.discount_value)}
                  </TableCell>
                  <TableCell className="tabular-nums text-slate-600">
                    {v.min_order > 0 ? formatIDR(v.min_order) : "Tanpa Min."}
                  </TableCell>
                  <TableCell className="tabular-nums text-slate-600">
                    {v.usage_count} {v.usage_limit ? `/ ${v.usage_limit}` : "kali"}
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => handleToggleVoucher(v.id, v.code)}
                      className="cursor-pointer"
                    >
                      <Badge
                        variant={v.is_active ? "success" : "secondary"}
                        className="rounded-full text-[10px]"
                      >
                        {v.is_active ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </button>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => handleDeleteVoucher(v.id, v.code)}
                      className="h-auto p-0 text-red-600"
                    >
                      Hapus
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent onClose={() => setModalOpen(false)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Buat Voucher Baru</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateVoucher} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="voucher-code">Kode Voucher</Label>
                <Input
                  id="voucher-code"
                  type="text"
                  required
                  placeholder="DISKON10"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  className="font-mono font-semibold uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="voucher-type">Tipe Diskon</Label>
                <select
                  id="voucher-type"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as "PERCENT" | "FIXED")}
                  className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
                >
                  <option value="PERCENT">Persen (%)</option>
                  <option value="FIXED">Potongan (Rp)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="voucher-title">Judul Promo</Label>
              <Input
                id="voucher-title"
                type="text"
                required
                placeholder="Misal: Promo Opening 10%"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="voucher-desc">Catatan (Opsional)</Label>
              <Input
                id="voucher-desc"
                type="text"
                placeholder="Berlaku buat semua menu kopi"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="voucher-value">
                  {newType === "PERCENT" ? "Besar Diskon (%)" : "Potongan (Rp)"}
                </Label>
                <Input
                  id="voucher-value"
                  type="number"
                  required
                  min={1}
                  placeholder={newType === "PERCENT" ? "10" : "10000"}
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="voucher-min-order">Min. Belanja (Rp)</Label>
                <Input
                  id="voucher-min-order"
                  type="number"
                  min={0}
                  placeholder="25000"
                  value={newMinOrder}
                  onChange={(e) => setNewMinOrder(e.target.value)}
                />
              </div>
            </div>

            {newType === "PERCENT" && (
              <div className="space-y-1.5">
                <Label htmlFor="voucher-max-disc">Maks. Diskon (Rp, Opsional)</Label>
                <Input
                  id="voucher-max-disc"
                  type="number"
                  min={0}
                  placeholder="20000"
                  value={newMaxDiscount}
                  onChange={(e) => setNewMaxDiscount(e.target.value)}
                />
              </div>
            )}

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
