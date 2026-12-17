"use client";

import { useState, useEffect, useMemo } from "react";
import { inventoryService } from "@/services/inventory.service";
import { useAuthStore } from "@/stores/auth.store";
import { ProductItem } from "@/types/api";
import { formatIDR } from "@/lib/utils";
import { exportToExcel } from "@/lib/excel-export";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  Boxes,
  Plus,
  AlertTriangle,
  RefreshCw,
  Search,
  ArrowDownRight,
  ArrowUpRight,
  SlidersHorizontal,
  CheckCircle2,
  XCircle,
  Download,
  X,
  Scale,
  Building2,
} from "lucide-react";

export default function PosInventoryPage() {
  const { activeBranch } = useAuthStore();
  const [items, setItems] = useState<ProductItem[]>([]);
  const [alerts, setAlerts] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ProductItem | null>(null);
  const [stockAction, setStockAction] = useState<"ADD" | "REDUCE" | "ADJUST">("ADD");
  const [stockQty, setStockQty] = useState("");
  const [stockNotes, setStockNotes] = useState("");

  // New Raw Material Form
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState("RAW_MATERIAL");
  const [costPrice, setCostPrice] = useState("");
  const [currentStock, setCurrentStock] = useState("");
  const [unit, setUnit] = useState("gr");
  const [minStock, setMinStock] = useState("50");

  const loadData = async () => {
    setLoading(true);
    try {
      const [invRes, alertsRes] = await Promise.allSettled([
        inventoryService.listInventory({ limit: 250 }),
        inventoryService.getAlerts(),
      ]);

      if (invRes.status === "fulfilled" && invRes.value?.items) {
        // Filter raw materials & packaging connected to kitchen
        const rawMaterials = invRes.value.items.filter(
          (i) =>
            i.product_type === "raw_material" ||
            i.category === "RAW_MATERIAL" ||
            i.category === "BAHAN BAKU" ||
            i.category === "PACKAGING" ||
            i.category === "KEMASAN" ||
            i.category === "SYRUP" ||
            i.category === "DAIRY" ||
            i.price === 0
        );
        setItems(rawMaterials);
      }

      if (alertsRes.status === "fulfilled" && Array.isArray(alertsRes.value)) {
        setAlerts(alertsRes.value);
      }
    } catch {
      toast.error("Gagal memuat stok bahan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateRawMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Isi nama bahan dulu");
      return;
    }

    setLoading(true);
    try {
      await inventoryService.createProduct({
        name: name.trim(),
        sku: sku.trim() || `RM-${Date.now().toString().slice(-6)}`,
        category: category.toUpperCase(),
        product_type: "raw_material",
        cost_price: parseFloat(costPrice) || 0,
        price: 0,
        current_stock: parseFloat(currentStock) || 0,
        unit: unit.toLowerCase(),
        min_stock: parseFloat(minStock) || 0,
      });

      toast.success(`"${name}" masuk ke daftar stok`);
      setAddModalOpen(false);
      setName("");
      setSku("");
      setCostPrice("");
      setCurrentStock("");
      setMinStock("50");
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal tambah bahan");
    } finally {
      setLoading(false);
    }
  };

  const handleStockAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    const qty = parseFloat(stockQty);
    if (
      isNaN(qty) ||
      (stockAction === "ADJUST" ? qty < 0 : qty <= 0)
    ) {
      toast.error(
        stockAction === "ADJUST"
          ? "Stok hitung ulang tidak boleh minus"
          : "Jumlah harus lebih dari 0"
      );
      return;
    }

    setLoading(true);
    try {
      if (stockAction === "ADD") {
        await inventoryService.stockIn(selectedItem.id, qty, stockNotes);
        toast.success(`Stok ${selectedItem.name} ditambah ${qty} ${selectedItem.unit}`);
      } else if (stockAction === "REDUCE") {
        await inventoryService.stockOut(selectedItem.id, qty, stockNotes);
        toast.success(`Stok ${selectedItem.name} dikurangi ${qty} ${selectedItem.unit}`);
      } else {
        await inventoryService.stockAdjust(selectedItem.id, qty, stockNotes);
        toast.success(`Stok ${selectedItem.name} diubah jadi ${qty} ${selectedItem.unit}`);
      }

      setStockModalOpen(false);
      setStockQty("");
      setStockNotes("");
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal simpan perubahan stok");
    } finally {
      setLoading(false);
    }
  };

  // Export to Excel
  const handleExportExcel = () => {
    if (items.length === 0) {
      toast.info("Belum ada data stok untuk diunduh");
      return;
    }
    const formatted = items.map((i, idx) => ({
      No: idx + 1,
      SKU: i.sku,
      "Nama Bahan Baku": i.name,
      Kategori: i.category,
      "Stok Saat Ini": i.current_stock,
      Satuan: i.unit,
      "Min. Stok": i.min_stock,
      "Harga Modal (IDR)": i.cost_price,
      "Nilai Aset (IDR)": (i.current_stock || 0) * (i.cost_price || 0),
      Status:
        (i.current_stock || 0) <= 0
          ? "Habis"
          : (i.current_stock || 0) <= (i.min_stock || 0)
          ? "Menipis"
          : "Aman",
    }));

    exportToExcel(formatted, `Persediaan_Bahan_Baku_${Date.now()}`, "Bahan Baku");
    toast.success("File Excel stok bahan terunduh");
  };

  const categories = [
    { id: "ALL", label: "Semua Bahan" },
    { id: "RAW_MATERIAL", label: "Bahan Mentah" },
    { id: "DAIRY", label: "Susu & Dairy" },
    { id: "SYRUP", label: "Sirup & Pemanis" },
    { id: "PACKAGING", label: "Kemasan & Cup" },
  ];

  const filteredItems = items.filter((i) => {
    const matchesSearch =
      i.name.toLowerCase().includes(search.toLowerCase()) ||
      i.sku.toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === "ALL" || i.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  // KPI Calculations
  const totalStockValue = items.reduce(
    (acc, it) => acc + (it.current_stock || 0) * (it.cost_price || 0),
    0
  );
  const outOfStockCount = items.filter((i) => (i.current_stock || 0) <= 0).length;
  const lowStockCount = items.filter(
    (i) => (i.current_stock || 0) > 0 && (i.current_stock || 0) <= (i.min_stock || 0)
  ).length;
  const safeStockCount = items.filter((i) => (i.current_stock || 0) > (i.min_stock || 0)).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* 1. TOP HEADER & ACTION BUTTONS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex flex-wrap items-center gap-2">
            <Boxes className="h-5 w-5 text-red-600" />
            <span>Stok Bahan Baku</span>
            <Badge
              variant={activeBranch ? "default" : "secondary"}
              className="text-[11px] font-medium gap-1"
            >
              <Building2 className="h-3 w-3" />
              <span>{activeBranch ? activeBranch.name : "Cabang Utama"}</span>
            </Badge>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {activeBranch
              ? `Stok bahan khusus cabang ${activeBranch.name}. Menu dan resep sama di semua cabang, tapi stok dipotong per outlet.`
              : "Stok bahan Cabang Utama. Pilih cabang di bar atas kalau mau cek atau isi stok cabang lain."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => setAddModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Bahan</span>
          </Button>

          <Button variant="outline" size="sm" onClick={handleExportExcel}>
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Excel</span>
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={loadData}
            title="Muat ulang stok"
            aria-label="Muat ulang stok bahan"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
        </div>
      </div>

      {/* 2. KPI METRIC CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <span className="text-xs font-medium text-slate-600">
              Nilai stok
            </span>
            <p className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
              {formatIDR(totalStockValue)}
            </p>
            <span className="text-[11px] text-slate-500">Total modal bahan tersimpan</span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                Bahan menipis
              </span>
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            </div>
            <p className="text-xl font-semibold text-amber-700 font-mono tabular-nums mt-1">
              {lowStockCount} <span className="text-xs font-normal text-slate-600">bahan</span>
            </p>
            <span className="text-[11px] text-amber-700 font-medium">Hampir habis</span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                Stok habis
              </span>
              <XCircle className="h-4 w-4 text-rose-600" />
            </div>
            <p className="text-xl font-semibold text-rose-700 font-mono tabular-nums mt-1">
              {outOfStockCount} <span className="text-xs font-normal text-slate-600">bahan</span>
            </p>
            <span className="text-[11px] text-rose-600 font-medium">Perlu segera restock</span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                Stok aman
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="text-xl font-semibold text-emerald-700 font-mono tabular-nums mt-1">
              {safeStockCount} <span className="text-xs font-normal text-slate-600">bahan</span>
            </p>
            <span className="text-[11px] text-emerald-700 font-medium">Stok masih cukup</span>
          </CardContent>
        </Card>
      </div>

      {/* 3. FILTER & SEARCH BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
          <Input
            type="text"
            placeholder="Cari nama atau kode bahan"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 sm:pb-0">
          {categories.map((cat) => (
            <Button
              key={cat.id}
              size="sm"
              variant={categoryFilter === cat.id ? "default" : "outline"}
              onClick={() => setCategoryFilter(cat.id)}
              className={`whitespace-nowrap ${
                categoryFilter === cat.id ? "bg-slate-900 hover:bg-slate-800 text-white" : "text-slate-600"
              }`}
            >
              {cat.label}
            </Button>
          ))}
        </div>
      </div>

      {/* 4. RAW MATERIALS TABLE */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Bahan Baku</TableHead>
                <TableHead>Kategori</TableHead>
                <TableHead>Stok Saat Ini</TableHead>
                <TableHead>Satuan</TableHead>
                <TableHead>Modal (HPP)</TableHead>
                <TableHead>Nilai Stok</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="font-medium">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell>
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </TableCell>
                    <TableCell><Skeleton className="h-5 w-20 rounded-md" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-10" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-7 w-20 ml-auto rounded-lg" /></TableCell>
                  </TableRow>
                ))
              ) : filteredItems.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={8} className="py-12 text-center">
                    <div className="mx-auto max-w-sm space-y-2">
                      <Boxes className="mx-auto h-8 w-8 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-900">
                        {search || categoryFilter !== "ALL"
                          ? "Bahan tidak ketemu"
                          : "Belum ada bahan baku"}
                      </p>
                      <p className="text-xs text-slate-600">
                        {search || categoryFilter !== "ALL"
                          ? "Coba kata kunci atau kategori lain."
                          : "Tambahkan biji kopi, susu, sirup, atau kemasan biar stok terpantau otomatis."}
                      </p>
                      {(search || categoryFilter !== "ALL") && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSearch("");
                            setCategoryFilter("ALL");
                          }}
                        >
                          Reset Filter
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredItems.map((item) => {
                  const isOut = (item.current_stock || 0) <= 0;
                  const isLow =
                    (item.current_stock || 0) > 0 &&
                    (item.current_stock || 0) <= (item.min_stock || 0);

                  return (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-[10px] text-slate-600 font-mono">{item.sku}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="text-[10px]">
                          {item.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                        {item.current_stock}
                      </TableCell>
                      <TableCell className="text-slate-600 font-medium lowercase">
                        {item.unit}
                      </TableCell>
                      <TableCell className="text-slate-700 font-mono tabular-nums whitespace-nowrap">
                        {formatIDR(item.cost_price || 0)}
                      </TableCell>
                      <TableCell className="font-semibold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                        {formatIDR((item.current_stock || 0) * (item.cost_price || 0))}
                      </TableCell>
                      <TableCell>
                        {isOut ? (
                          <Badge variant="destructive" className="rounded-full text-[11px] font-medium">
                            Habis
                          </Badge>
                        ) : isLow ? (
                          <Badge variant="warning" className="rounded-full text-[11px] font-medium tabular-nums">
                            Menipis (&le;{item.min_stock})
                          </Badge>
                        ) : (
                          <Badge variant="success" className="rounded-full text-[11px] font-medium">
                            Aman
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedItem(item);
                            setStockAction("ADD");
                            setStockQty("");
                            setStockNotes("");
                            setStockModalOpen(true);
                          }}
                          className="h-7 hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                        >
                          Atur Stok
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* 5. ADD RAW MATERIAL MODAL */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent onClose={() => setAddModalOpen(false)} className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tambah Bahan Baru</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateRawMaterial} className="space-y-4">
            <div>
              <Label htmlFor="inv-name">Nama Bahan</Label>
              <Input
                id="inv-name"
                type="text"
                required
                placeholder="Contoh: Biji Kopi Espresso Blend"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="inv-sku">Kode Bahan</Label>
                <Input
                  id="inv-sku"
                  type="text"
                  placeholder="RM-ESP-01"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="font-mono"
                />
              </div>

              <div>
                <Label htmlFor="inv-cat">Kategori</Label>
                <select
                  id="inv-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
                >
                  <option value="RAW_MATERIAL">Bahan Mentah</option>
                  <option value="DAIRY">Susu & Dairy</option>
                  <option value="SYRUP">Sirup & Pemanis</option>
                  <option value="PACKAGING">Kemasan & Cup</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label htmlFor="inv-stock">Stok Awal</Label>
                <Input
                  id="inv-stock"
                  type="number"
                  step="any"
                  placeholder="1000"
                  value={currentStock}
                  onChange={(e) => setCurrentStock(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>

              <div>
                <Label htmlFor="inv-unit">Satuan</Label>
                <select
                  id="inv-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
                >
                  <option value="gr">Gram (gr)</option>
                  <option value="kg">Kilogram (kg)</option>
                  <option value="ml">Mililiter (ml)</option>
                  <option value="liter">Liter (L)</option>
                  <option value="pcs">Pcs / Lembar</option>
                  <option value="pack">Pack</option>
                </select>
              </div>

              <div>
                <Label htmlFor="inv-min">Batas Min.</Label>
                <Input
                  id="inv-min"
                  type="number"
                  step="any"
                  placeholder="50"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="inv-cost">Harga Modal per Satuan (Rp)</Label>
              <Input
                id="inv-cost"
                type="number"
                placeholder="250"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setAddModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit">Simpan Bahan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 6. STOCK IN / OUT / ADJUST MODAL */}
      <Dialog open={stockModalOpen && Boolean(selectedItem)} onOpenChange={setStockModalOpen}>
        {selectedItem && (
          <DialogContent onClose={() => setStockModalOpen(false)} className="max-w-md">
            <DialogHeader>
              <DialogTitle>Atur Stok: {selectedItem.name}</DialogTitle>
              <DialogDescription>
                Stok sekarang:{" "}
                <span className="font-semibold text-slate-800 tabular-nums">
                  {selectedItem.current_stock} {selectedItem.unit}
                </span>
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleStockAction} className="space-y-4">
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={stockAction === "ADD" ? "outline" : "ghost"}
                  onClick={() => setStockAction("ADD")}
                  className={stockAction === "ADD" ? "bg-white text-emerald-700 shadow-2xs" : "text-slate-600"}
                >
                  <ArrowDownRight className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Masuk (+)</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={stockAction === "REDUCE" ? "outline" : "ghost"}
                  onClick={() => setStockAction("REDUCE")}
                  className={stockAction === "REDUCE" ? "bg-white text-rose-700 shadow-2xs" : "text-slate-600"}
                >
                  <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" />
                  <span>Keluar (-)</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={stockAction === "ADJUST" ? "outline" : "ghost"}
                  onClick={() => setStockAction("ADJUST")}
                  className={stockAction === "ADJUST" ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
                  <span>Opname</span>
                </Button>
              </div>

              <div>
                <Label htmlFor="stock-qty">
                  {stockAction === "ADJUST"
                    ? `Stok fisik hasil hitung (${selectedItem.unit})`
                    : `Jumlah ${stockAction === "ADD" ? "stok masuk" : "stok keluar"} (${selectedItem.unit})`}
                </Label>
                <Input
                  id="stock-qty"
                  type="number"
                  step="any"
                  required
                  min={stockAction === "ADJUST" ? 0 : 0.01}
                  placeholder="Contoh: 500"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>

              <div>
                <Label htmlFor="stock-notes">Catatan (opsional)</Label>
                <Input
                  id="stock-notes"
                  type="text"
                  placeholder={
                    stockAction === "ADD"
                      ? "Belanja dari supplier / restock"
                      : stockAction === "REDUCE"
                      ? "Bahan tumpah atau kedaluwarsa"
                      : "Hasil hitung stok fisik"
                  }
                  value={stockNotes}
                  onChange={(e) => setStockNotes(e.target.value)}
                />
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStockModalOpen(false)}
                >
                  Batal
                </Button>
                <Button type="submit">Simpan Perubahan</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
