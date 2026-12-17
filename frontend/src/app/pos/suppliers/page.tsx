"use client";

import { useEffect, useState, useCallback } from "react";
import {
  supplierService,
  SupplierItem,
  PurchaseOrderRecord,
} from "@/services/supplier.service";
import { inventoryService } from "@/services/inventory.service";
import { ProductItem } from "@/types/api";
import { formatIDR } from "@/lib/utils";
import { extractAuthError } from "@/lib/password-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  Truck,
  Plus,
  CheckCircle2,
  XCircle,
  PackageCheck,
  Phone,
  RefreshCw,
  Send,
  FileText,
} from "lucide-react";

const STATUS_META: Record<
  string,
  { label: string; className: string }
> = {
  PENDING_APPROVAL: {
    label: "Menunggu Persetujuan",
    className: "border-amber-300 bg-amber-50 text-amber-900",
  },
  APPROVED: {
    label: "Disetujui · Belum Kirim WA",
    className: "border-blue-300 bg-blue-50 text-blue-900",
  },
  ORDERED: {
    label: "Terkirim ke WA",
    className: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  RECEIVED: {
    label: "Barang Diterima",
    className: "border-slate-300 bg-slate-100 text-slate-900",
  },
  REJECTED: {
    label: "Ditolak",
    className: "border-red-300 bg-red-50 text-red-900",
  },
};

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderRecord[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [busyPoId, setBusyPoId] = useState<string | null>(null);

  // Add Supplier modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supName, setSupName] = useState("");
  const [supContact, setSupContact] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supAddress, setSupAddress] = useState("");
  const [supNotes, setSupNotes] = useState("");

  // Create PO modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [savingPo, setSavingPo] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [poQuantity, setPoQuantity] = useState("10");
  const [poUnitPrice, setPoUnitPrice] = useState("");
  const [poNotes, setPoNotes] = useState("");

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [supList, poList, invRes] = await Promise.all([
        supplierService.listSuppliers(),
        supplierService.listPurchaseOrders(),
        inventoryService.listInventory({ limit: 200 }),
      ]);
      setSuppliers(supList);
      setOrders(poList);
      setProducts(invRes.items);
      if (supList.length > 0) {
        setSelectedSupplierId((prev) => prev || supList[0].id);
      }
      if (invRes.items.length > 0) {
        setSelectedProductId((prev) => {
          if (prev) return prev;
          setPoUnitPrice(String(invRes.items[0].cost_price || 0));
          return invRes.items[0].id;
        });
      }
    } catch (err: any) {
      setError(extractAuthError(err, "Gagal memuat data supplier & pesanan stok"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) {
      toast.error("Isi nama supplier dulu");
      return;
    }
    try {
      setSavingSupplier(true);
      await supplierService.createSupplier({
        name: supName.trim(),
        contact_person: supContact.trim() || undefined,
        phone_number: supPhone.trim() || undefined,
        address: supAddress.trim() || undefined,
        notes: supNotes.trim() || undefined,
      });
      toast.success("Supplier tersimpan");
      setSupName("");
      setSupContact("");
      setSupPhone("");
      setSupAddress("");
      setSupNotes("");
      setSupplierModalOpen(false);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal simpan supplier"));
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleProductChange = (prodId: string) => {
    setSelectedProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setPoUnitPrice(String(prod.cost_price || 0));
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(poQuantity);
    if (!selectedSupplierId || !selectedProductId || !qty || qty <= 0) {
      toast.error("Pilih supplier, bahan, dan jumlah yang benar dulu");
      return;
    }
    try {
      setSavingPo(true);
      const unitPriceNum = poUnitPrice ? parseFloat(poUnitPrice) : undefined;
      await supplierService.createPurchaseOrder({
        supplier_id: selectedSupplierId,
        items: [
          {
            product_id: selectedProductId,
            quantity: qty,
            unit_price: unitPriceNum !== undefined && !Number.isNaN(unitPriceNum) ? unitPriceNum : undefined,
          },
        ],
        notes: poNotes.trim() || undefined,
      });
      toast.success("Draft pesanan stok dibuat, menunggu persetujuan");
      setPoNotes("");
      setPoModalOpen(false);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal buat draft pesanan"));
    } finally {
      setSavingPo(false);
    }
  };

  const handleApprovePo = async (po: PurchaseOrderRecord) => {
    try {
      setBusyPoId(po.id);
      const updated = await supplierService.approvePurchaseOrder(po.id);
      if (updated.status === "ORDERED") {
        toast.success(`Pesanan ${po.order_number} disetujui dan terkirim ke WhatsApp supplier`);
      } else {
        toast.success(
          `Pesanan ${po.order_number} disetujui. Sambungkan WhatsApp dan isi nomor supplier biar bisa kirim otomatis.`
        );
      }
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menyetujui pesanan"));
    } finally {
      setBusyPoId(null);
    }
  };

  const handleRejectPo = async (po: PurchaseOrderRecord) => {
    try {
      setBusyPoId(po.id);
      await supplierService.rejectPurchaseOrder(po.id);
      toast.info(`Pesanan ${po.order_number} ditolak`);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menolak pesanan"));
    } finally {
      setBusyPoId(null);
    }
  };

  const handleReceivePo = async (po: PurchaseOrderRecord) => {
    try {
      setBusyPoId(po.id);
      await supplierService.receivePurchaseOrder(po.id);
      toast.success(`Barang ${po.order_number} diterima, stok otomatis bertambah`);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal catat barang diterima"));
    } finally {
      setBusyPoId(null);
    }
  };

  const filteredOrders =
    statusFilter === "ALL"
      ? orders
      : orders.filter((o) => o.status === statusFilter);

  const pendingCount = orders.filter((o) => o.status === "PENDING_APPROVAL").length;
  const orderedCount = orders.filter(
    (o) => o.status === "ORDERED" || o.status === "APPROVED"
  ).length;
  const receivedCount = orders.filter((o) => o.status === "RECEIVED").length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Truck className="h-5 w-5 text-red-600" />
            <span>Supplier &amp; Pesan Stok</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Simpan kontak supplier, setujui belanja stok, dan kirim pesanan langsung ke WhatsApp
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={suppliers.length === 0 || products.length === 0}
            onClick={() => setPoModalOpen(true)}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Buat Pesanan Stok</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSupplierModalOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Supplier</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={loadAll}
            disabled={loading}
            title="Muat ulang data"
            aria-label="Muat ulang data supplier"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Operational Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-600">Total Supplier</p>
            <p className="mt-1 text-2xl font-mono tabular-nums font-semibold text-slate-900">
              {suppliers.length}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-600">Menunggu Persetujuan</p>
            <p className="mt-1 text-2xl font-mono tabular-nums font-semibold text-amber-800">
              {pendingCount}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-600">Sedang Diproses</p>
            <p className="mt-1 text-2xl font-mono tabular-nums font-semibold text-emerald-800">
              {orderedCount}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-600">Selesai Diterima</p>
            <p className="mt-1 text-2xl font-mono tabular-nums font-semibold text-slate-900">
              {receivedCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={loadAll}>
            Coba Lagi
          </Button>
        </div>
      )}

      {/* Main Split Grid: Purchase Orders (8 cols) + Supplier Directory (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Purchase Orders Column */}
        <Card className="lg:col-span-8 border-slate-200 bg-white">
          <CardHeader className="pb-3 border-b border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">
                  Daftar Pesanan Stok (PO)
                </CardTitle>
                <CardDescription className="text-xs text-slate-600">
                  Saat disetujui, pesan langsung terkirim ke WhatsApp supplier kalau nomor &amp; WA sudah tersambung.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "ALL", label: "Semua" },
                  { id: "PENDING_APPROVAL", label: "Menunggu" },
                  { id: "ORDERED", label: "Dikirim WA" },
                  { id: "RECEIVED", label: "Diterima" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-4">
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Truck className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">
                  Belum ada pesanan stok
                </p>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Klik Buat Pesanan Stok di atas, atau ketik &quot;pesan stok kopi 5 kg&quot; lewat Asisten AI.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredOrders.map((po) => {
                  const meta = STATUS_META[po.status] || {
                    label: po.status,
                    className: "border-slate-300 bg-slate-100 text-slate-800",
                  };
                  const isBusy = busyPoId === po.id;
                  return (
                    <div
                      key={po.id}
                      className="py-4 first:pt-1 last:pb-1 flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                              {po.order_number}
                            </span>
                            <Badge
                              variant="outline"
                              className={`text-[11px] font-medium ${meta.className}`}
                            >
                              {meta.label}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs text-slate-700">
                            Supplier:{" "}
                            <span className="font-semibold text-slate-900">
                              {po.supplier_name || "Supplier"}
                            </span>
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                            {formatIDR(Number(po.total_amount || 0))}
                          </p>
                          <p className="text-[11px] text-slate-600 tabular-nums">
                            {new Date(po.created_at).toLocaleDateString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </p>
                        </div>
                      </div>

                      {po.items && po.items.length > 0 && (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 space-y-1">
                          {po.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between text-xs text-slate-800"
                            >
                              <span>
                                {item.product_name || item.product_id} x{" "}
                                <strong className="font-semibold tabular-nums">
                                  {Number(item.quantity)}
                                </strong>
                              </span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {formatIDR(Number(item.subtotal || 0))}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {po.status === "PENDING_APPROVAL" && (
                          <>
                            <Button
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleApprovePo(po)}
                              className="h-8 bg-emerald-700 hover:bg-emerald-800 text-white text-xs"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {isBusy ? "Memproses..." : "Setujui & Kirim WA"}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => handleRejectPo(po)}
                              className="h-8 text-xs text-red-700 border-red-200 hover:bg-red-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Tolak
                            </Button>
                          </>
                        )}

                        {(po.status === "APPROVED" || po.status === "ORDERED") && (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleReceivePo(po)}
                            className="h-8 bg-slate-900 hover:bg-slate-800 text-white text-xs"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            {isBusy ? "Memproses..." : "Barang Diterima (+Stok)"}
                          </Button>
                        )}

                        {po.status === "RECEIVED" && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Stok sudah bertambah
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Supplier Directory Column */}
        <Card className="lg:col-span-4 border-slate-200 bg-white">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="text-base font-semibold text-slate-900">
              Daftar Supplier
            </CardTitle>
            <CardDescription className="text-xs text-slate-600">
              Nomor WhatsApp dipakai untuk kirim pesanan otomatis saat PO disetujui.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4">
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : suppliers.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  Belum ada supplier
                </p>
                <p className="text-xs text-slate-600">
                  Tambahkan minimal 1 supplier biar kasir dan Asisten AI bisa bantu pesan stok.
                </p>
                <Button
                  size="sm"
                  onClick={() => setSupplierModalOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Supplier
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {suppliers.map((sup) => (
                  <div
                    key={sup.id}
                    className="rounded-lg border border-slate-200 p-3 space-y-1.5 bg-slate-50/60"
                  >
                    <p className="text-sm font-semibold text-slate-900">{sup.name}</p>
                    {sup.contact_person && (
                      <p className="text-xs text-slate-700">PIC: {sup.contact_person}</p>
                    )}
                    <div className="flex items-center gap-1.5 text-xs text-slate-700">
                      <Phone className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                      <span className="font-mono tabular-nums">
                        {sup.phone_number || "Belum ada nomor WA"}
                      </span>
                    </div>
                    {sup.address && (
                      <p className="text-xs text-slate-600">{sup.address}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Supplier Dialog */}
      <Dialog open={supplierModalOpen} onOpenChange={setSupplierModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tambah Supplier</DialogTitle>
            <DialogDescription>
              Isi nomor WhatsApp aktif (misal 081234567890) biar pesanan stok bisa langsung terkirim.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSupplier} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="sup-name">Nama Supplier</Label>
              <Input
                id="sup-name"
                required
                placeholder="Contoh: Roastery Nusantara"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="sup-contact">Nama PIC / Sales</Label>
                <Input
                  id="sup-contact"
                  placeholder="Contoh: Pak Hendra"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-phone">Nomor WhatsApp</Label>
                <Input
                  id="sup-phone"
                  placeholder="08xxxxxxxxxx"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-address">Alamat</Label>
              <Input
                id="sup-address"
                placeholder="Alamat gudang atau toko supplier"
                value={supAddress}
                onChange={(e) => setSupAddress(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-notes">Catatan</Label>
              <Input
                id="sup-notes"
                placeholder="Jadwal kirim, minimal order, dll."
                value={supNotes}
                onChange={(e) => setSupNotes(e.target.value)}
              />
            </div>
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSupplierModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={savingSupplier}
              >
                {savingSupplier ? "Menyimpan..." : "Simpan Supplier"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create PO Dialog */}
      <Dialog open={poModalOpen} onOpenChange={setPoModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Buat Pesanan Stok</DialogTitle>
            <DialogDescription>
              Draft pesanan menunggu persetujuan Pemilik atau Admin sebelum dikirim ke WhatsApp supplier.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreatePo} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="po-supplier">Supplier</Label>
              <select
                id="po-supplier"
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.phone_number ? `(${s.phone_number})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="po-product">Produk / Bahan Baku</Label>
              <select
                id="po-product"
                value={selectedProductId}
                onChange={(e) => handleProductChange(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Sisa: {p.current_stock} {p.unit})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="po-qty">Jumlah</Label>
                <Input
                  id="po-qty"
                  type="number"
                  step="any"
                  min="0.1"
                  required
                  value={poQuantity}
                  onChange={(e) => setPoQuantity(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="po-price">Harga Beli Satuan (Rp)</Label>
                <Input
                  id="po-price"
                  type="number"
                  min="0"
                  value={poUnitPrice}
                  onChange={(e) => setPoUnitPrice(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="po-notes">Catatan</Label>
              <Input
                id="po-notes"
                placeholder="Contoh: Kirim sebelum Jumat pagi"
                value={poNotes}
                onChange={(e) => setPoNotes(e.target.value)}
              />
            </div>
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPoModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={savingPo}
              >
                {savingPo ? "Membuat..." : "Buat Pesanan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
