"use client";

import { useState, useEffect, useMemo } from "react";
import { inventoryService } from "@/services/inventory.service";
import { uploadService } from "@/services/upload.service";
import { ProductItem } from "@/types/api";
import { formatIDR, getImageUrl } from "@/lib/utils";
import { extractAuthError } from "@/lib/password-validation";
import { exportProductsToExcel } from "@/lib/excel-export";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  Package,
  Plus,
  BookOpen,
  Trash2,
  Search,
  RefreshCw,
  Download,
  X,
  Edit3,
  Scale,
  UtensilsCrossed,
  Truck,
} from "lucide-react";

interface RecipeRow {
  ingredient_id: string;
  quantity_required: number;
  unit: string;
}

export default function PosProductPage() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [rawMaterials, setRawMaterials] = useState<ProductItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");

  // Product Add / Edit Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);

  // Recipe (BOM) Modal
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [selectedProductForRecipe, setSelectedProductForRecipe] = useState<ProductItem | null>(null);
  const [recipeRows, setRecipeRows] = useState<RecipeRow[]>([]);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [loadingRecipe, setLoadingRecipe] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await inventoryService.listInventory({ limit: 300 });
      const allItems = res?.items || [];

      // Finished goods / Selling menu
      const menuProducts = allItems.filter(
        (i) =>
          i.product_type !== "raw_material" &&
          i.category !== "RAW_MATERIAL" &&
          i.category !== "BAHAN BAKU" &&
          i.category !== "PACKAGING" &&
          i.price > 0
      );
      setProducts(menuProducts);

      // Raw materials for recipe composition
      const raw = allItems.filter(
        (i) =>
          i.product_type === "raw_material" ||
          i.category === "RAW_MATERIAL" ||
          i.category === "BAHAN BAKU" ||
          i.category === "PACKAGING" ||
          i.category === "SYRUP" ||
          i.category === "DAIRY" ||
          i.price === 0
      );
      setRawMaterials(raw);
    } catch {
      toast.error("Gagal memuat daftar menu");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Save Product (Create or Update)
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct?.name || !editingProduct?.price) {
      toast.error("Isi nama menu dan harga jual dulu");
      return;
    }

    setLoading(true);
    try {
      if (editingProduct.id) {
        await inventoryService.updateProduct(editingProduct.id, {
          name: editingProduct.name.trim(),
          price: parseFloat(editingProduct.price),
          category: editingProduct.category,
          unit: editingProduct.unit || "porsi",
          image_url: editingProduct.image_url,
          is_delivery_available: editingProduct.is_delivery_available !== false,
        });
        toast.success(`Menu "${editingProduct.name}" diperbarui`);
      } else {
        await inventoryService.createProduct({
          name: editingProduct.name.trim(),
          category: editingProduct.category || "Makanan",
          price: parseFloat(editingProduct.price),
          current_stock: parseInt(editingProduct.current_stock || "50", 10),
          unit: editingProduct.unit || "porsi",
          image_url: editingProduct.image_url,
          is_delivery_available: editingProduct.is_delivery_available !== false,
          product_type: "finished_goods",
        });
        toast.success(`Menu "${editingProduct.name}" ditambahkan`);
      }

      setProductModalOpen(false);
      setEditingProduct(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan menu");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteProduct = async (productId: string, productName: string) => {
    if (!confirm(`Hapus menu ${productName}?`)) return;
    try {
      await inventoryService.deleteProduct(productId);
      toast.success(`${productName} dihapus`);
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal menghapus menu");
    }
  };

  // OPEN RECIPE MODAL & LOAD EXISTING RECIPE
  const handleOpenRecipeModal = async (product: ProductItem) => {
    setSelectedProductForRecipe(product);
    setRecipeModalOpen(true);
    setLoadingRecipe(true);
    setRecipeRows([]);

    try {
      const existing = await inventoryService.getRecipe(product.id);
      if (existing && existing.items && Array.isArray(existing.items)) {
        setRecipeRows(
          existing.items.map((it: any) => ({
            ingredient_id: it.ingredient_id,
            quantity_required: parseFloat(it.quantity_required) || 0,
            unit: it.unit || "gr",
          }))
        );
      } else {
        // Start with one blank row
        if (rawMaterials.length > 0) {
          setRecipeRows([
            {
              ingredient_id: rawMaterials[0].id,
              quantity_required: 10,
              unit: rawMaterials[0].unit || "gr",
            },
          ]);
        }
      }
    } catch {
      // blank start
    } finally {
      setLoadingRecipe(false);
    }
  };

  const handleAddRecipeRow = () => {
    if (rawMaterials.length === 0) {
      toast.error("Belum ada stok bahan baku. Tambahkan dulu di halaman Stok Bahan");
      return;
    }
    setRecipeRows((prev) => [
      ...prev,
      {
        ingredient_id: rawMaterials[0].id,
        quantity_required: 1,
        unit: rawMaterials[0].unit || "gr",
      },
    ]);
  };

  const handleRemoveRecipeRow = (idx: number) => {
    setRecipeRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveRecipe = async () => {
    if (!selectedProductForRecipe) return;

    if (recipeRows.length === 0) {
      toast.error("Tambahkan minimal 1 bahan baku dulu");
      return;
    }

    setSavingRecipe(true);
    try {
      await inventoryService.createRecipe(selectedProductForRecipe.id, {
        name: `Resep ${selectedProductForRecipe.name}`,
        items: recipeRows.map((r) => ({
          ingredient_id: r.ingredient_id,
          quantity_required: r.quantity_required,
          unit: r.unit,
        })),
      });

      toast.success(`Resep "${selectedProductForRecipe.name}" tersimpan. Stok bahan otomatis terpotong tiap menu ini terjual.`);
      setRecipeModalOpen(false);
      setSelectedProductForRecipe(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal menyimpan resep");
    } finally {
      setSavingRecipe(false);
    }
  };

  // Estimated Food Cost from Recipe
  const estimatedHpp = useMemo(() => {
    return recipeRows.reduce((sum, row) => {
      const mat = rawMaterials.find((m) => m.id === row.ingredient_id);
      if (!mat || !mat.cost_price) return sum;
      return sum + mat.cost_price * (row.quantity_required || 0);
    }, 0);
  }, [recipeRows, rawMaterials]);

  const handleToggleDelivery = async (product: ProductItem) => {
    const nextVal = product.is_delivery_available === false;
    try {
      await inventoryService.updateProduct(product.id, { is_delivery_available: nextVal });
      setProducts((prev) =>
        prev.map((item) =>
          item.id === product.id ? { ...item, is_delivery_available: nextVal } : item
        )
      );
      toast.success(
        nextVal
          ? `"${product.name}" sekarang bisa dipesan antar`
          : `"${product.name}" diset khusus makan di tempat atau ambil sendiri`
      );
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal ubah status pesan antar"));
    }
  };

  // Categories Filter
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category.toUpperCase());
    });
    return ["ALL", "DELIVERY_ONLY", ...Array.from(set)];
  }, [products]);

  const filteredProducts = products.filter((p) => {
    const matchCat =
      categoryFilter === "ALL"
        ? true
        : categoryFilter === "DELIVERY_ONLY"
        ? p.is_delivery_available !== false
        : p.category === categoryFilter;
    const matchSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.sku.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* 1. TOP HEADER & ACTION BUTTONS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Package className="h-5 w-5 text-red-600" />
            <span>Daftar Menu &amp; Resep</span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Atur menu jualan beserta takaran bahannya biar stok terpotong otomatis
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              setEditingProduct({
                name: "",
                category: "MAKANAN",
                price: 0,
                unit: "porsi",
                current_stock: 50,
                is_delivery_available: true,
              });
              setProductModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Menu</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (products.length === 0) {
                toast.info("Belum ada menu untuk diunduh");
                return;
              }
              try {
                exportProductsToExcel(products as any);
                toast.success("File Excel daftar menu terunduh");
              } catch (err: any) {
                toast.error(err?.message || "Gagal unduh Excel");
              }
            }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Excel</span>
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={loadData}
            title="Muat ulang daftar menu"
            aria-label="Muat ulang data produk"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
        </div>
      </div>

      {/* 2. FILTER & SEARCH BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
          <Input
            type="text"
            placeholder="Cari nama atau kode menu"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 sm:pb-0">
          {categories.map((cat) => (
            <Button
              key={cat}
              size="sm"
              variant={categoryFilter === cat ? "default" : "outline"}
              onClick={() => setCategoryFilter(cat)}
              className={`whitespace-nowrap ${
                categoryFilter === cat ? "bg-slate-900 hover:bg-slate-800 text-white" : "text-slate-600"
              }`}
            >
              {cat === "ALL"
                ? "Semua"
                : cat === "DELIVERY_ONLY"
                ? "Bisa Diantar"
                : cat}
            </Button>
          ))}
        </div>
      </div>

      {/* 3. PRODUCTS TABLE */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Nama Menu</TableHead>
                <TableHead>Kategori</TableHead>
                <TableHead>Harga Jual</TableHead>
                <TableHead>Satuan</TableHead>
                <TableHead>Pesan Antar</TableHead>
                <TableHead>Takaran Bahan</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="font-medium">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Skeleton className="h-10 w-10 rounded-lg" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-4 w-36" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell><Skeleton className="h-5 w-20 rounded-md" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-12" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16 rounded-md" /></TableCell>
                    <TableCell><Skeleton className="h-7 w-28 rounded-lg" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-7 w-16 ml-auto rounded-md" /></TableCell>
                  </TableRow>
                ))
              ) : filteredProducts.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={7} className="py-12 text-center">
                    <div className="mx-auto max-w-sm space-y-2">
                      <Package className="mx-auto h-8 w-8 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-900">
                        {search || categoryFilter !== "ALL"
                          ? "Menu tidak ketemu"
                          : "Belum ada menu"}
                      </p>
                      <p className="text-xs text-slate-600">
                        {search || categoryFilter !== "ALL"
                          ? "Coba kata kunci atau kategori lain."
                          : "Tambahkan menu pertama biar langsung tampil di kasir dan toko online."}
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
                filteredProducts.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center">
                          {p.image_url ? (
                            <img
                              src={getImageUrl(p.image_url)}
                              alt={p.name}
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <Package className="h-5 w-5 text-slate-400" />
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="text-[10px] text-slate-600 font-mono">{p.sku}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="text-[10px]">
                        {p.category}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-semibold text-slate-900 font-mono tabular-nums text-sm whitespace-nowrap">
                      {formatIDR(p.price)}
                    </TableCell>
                    <TableCell className="text-slate-600 lowercase">
                      {p.unit || "porsi"}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => handleToggleDelivery(p)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          p.is_delivery_available !== false
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                            : "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        <Truck className="h-3 w-3" />
                        <span>
                          {p.is_delivery_available !== false ? "Bisa Diantar" : "Khusus di Tempat"}
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenRecipeModal(p)}
                        className="h-7 border-red-200 bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700 whitespace-nowrap"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>Atur Resep</span>
                      </Button>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => {
                            setEditingProduct({
                              id: p.id,
                              name: p.name,
                              category: p.category,
                              price: p.price,
                              unit: p.unit,
                              image_url: p.image_url,
                              is_delivery_available: p.is_delivery_available !== false,
                            });
                            setProductModalOpen(true);
                          }}
                          className="h-7 w-7 text-slate-600"
                          title="Ubah menu"
                          aria-label={`Ubah ${p.name}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => handleDeleteProduct(p.id, p.name)}
                          className="h-7 w-7 text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                          title="Hapus menu"
                          aria-label={`Hapus ${p.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* 4. RECIPE (BOM) MODAL */}
      <Dialog open={recipeModalOpen && Boolean(selectedProductForRecipe)} onOpenChange={setRecipeModalOpen}>
        {selectedProductForRecipe && (
          <DialogContent
            onClose={() => setRecipeModalOpen(false)}
            className="max-w-xl max-h-[90vh] flex flex-col"
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-red-600" />
                <span>Resep: {selectedProductForRecipe.name}</span>
              </DialogTitle>
              <DialogDescription>
                Pilih bahan baku yang otomatis berkurang tiap menu ini terjual
              </DialogDescription>
            </DialogHeader>

            {loadingRecipe ? (
              <div className="space-y-3 py-4">
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {rawMaterials.length === 0 ? (
                  <Alert variant="warning">
                    <AlertDescription>
                      Belum ada stok bahan baku. Tambahkan dulu di halaman <strong>Stok Bahan</strong>.
                    </AlertDescription>
                  </Alert>
                ) : (
                  recipeRows.map((row, index) => {
                    const selectedMat = rawMaterials.find((m) => m.id === row.ingredient_id);

                    return (
                      <div
                        key={index}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                      >
                        <div className="flex-1 min-w-0">
                          <Label className="text-[11px] text-slate-600 mb-1">
                            Bahan baku
                          </Label>
                          <select
                            value={row.ingredient_id}
                            onChange={(e) => {
                              const newId = e.target.value;
                              const mat = rawMaterials.find((m) => m.id === newId);
                              setRecipeRows((prev) =>
                                prev.map((r, i) =>
                                  i === index
                                    ? {
                                        ...r,
                                        ingredient_id: newId,
                                        unit: mat?.unit || "gr",
                                      }
                                    : r
                                )
                              );
                            }}
                            className="flex h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 font-medium focus:border-red-500 focus:outline-none"
                          >
                            {rawMaterials.map((mat) => (
                              <option key={mat.id} value={mat.id}>
                                {mat.name} (Stok: {mat.current_stock} {mat.unit})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="w-24">
                          <Label className="text-[11px] text-slate-600 mb-1">
                            Takaran
                          </Label>
                          <Input
                            type="number"
                            step="any"
                            min={0.01}
                            required
                            value={row.quantity_required}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              setRecipeRows((prev) =>
                                prev.map((r, i) =>
                                  i === index ? { ...r, quantity_required: val } : r
                                )
                              );
                            }}
                            className="h-8 font-mono tabular-nums"
                          />
                        </div>

                        <div className="w-20">
                          <Label className="text-[11px] text-slate-600 mb-1">
                            Satuan
                          </Label>
                          <Input
                            type="text"
                            readOnly
                            value={row.unit || selectedMat?.unit || "gr"}
                            className="h-8 bg-slate-100 text-slate-600 font-mono"
                          />
                        </div>

                        <div className="pt-4">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveRecipeRow(index)}
                            className="h-8 w-8 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            title="Hapus baris bahan"
                            aria-label="Hapus baris bahan"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddRecipeRow}
                  className="w-full rounded-xl border-dashed border-slate-300 text-slate-600 hover:border-red-500 hover:text-red-600"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Bahan</span>
                </Button>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-slate-700">Estimasi modal (HPP):</span>
                <span className="ml-2 font-mono tabular-nums font-semibold text-red-600 text-sm">
                  {formatIDR(estimatedHpp)}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">
                Harga jual:{" "}
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatIDR(selectedProductForRecipe.price)}
                </span>
              </div>
            </div>

            <DialogFooter className="border-t border-slate-100 pt-3">
              <Button type="button" variant="outline" onClick={() => setRecipeModalOpen(false)}>
                Batal
              </Button>
              <Button type="button" onClick={handleSaveRecipe} disabled={savingRecipe}>
                {savingRecipe ? "Menyimpan..." : "Simpan Resep"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* 5. ADD / EDIT PRODUCT MODAL */}
      <Dialog open={productModalOpen && Boolean(editingProduct)} onOpenChange={setProductModalOpen}>
        {editingProduct && (
          <DialogContent onClose={() => setProductModalOpen(false)} className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingProduct.id ? "Ubah Menu" : "Tambah Menu"}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div>
                <Label htmlFor="product-name">Nama Menu</Label>
                <Input
                  id="product-name"
                  type="text"
                  required
                  placeholder="Contoh: Kopi Susu Aren"
                  value={editingProduct.name}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, name: e.target.value })
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="product-cat">Kategori</Label>
                  <select
                    id="product-cat"
                    value={editingProduct.category}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, category: e.target.value })
                    }
                    className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
                  >
                    <option value="MAKANAN">Makanan</option>
                    <option value="MINUMAN">Minuman</option>
                    <option value="SNACK">Snack</option>
                    <option value="DESSERT">Dessert</option>
                    <option value="COFFEE">Coffee</option>
                  </select>
                </div>

                <div>
                  <Label htmlFor="product-price">Harga Jual (Rp)</Label>
                  <Input
                    id="product-price"
                    type="number"
                    required
                    min={0}
                    placeholder="20000"
                    value={editingProduct.price}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, price: e.target.value })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="product-unit">Satuan Jual</Label>
                <Input
                  id="product-unit"
                  type="text"
                  placeholder="porsi / cup / pcs"
                  value={editingProduct.unit || "porsi"}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, unit: e.target.value })
                  }
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProduct.is_delivery_available !== false}
                  onChange={(e) =>
                    setEditingProduct({
                      ...editingProduct,
                      is_delivery_available: e.target.checked,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <div className="text-xs">
                  <span className="font-semibold text-slate-900 block">
                    Bisa dipesan antar (GoSend / GrabExpress)
                  </span>
                  <span className="text-[11px] text-slate-600">
                    Kalau dicentang, menu ini tampil di pilihan Pesan Antar pada toko online.
                  </span>
                </div>
              </label>

              <div>
                <Label htmlFor="product-image">Foto Menu</Label>
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center">
                    {editingProduct.image_url ? (
                      <img
                        src={getImageUrl(editingProduct.image_url)}
                        alt="Preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="h-6 w-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    <input
                      id="product-image"
                      type="file"
                      accept="image/png,image/jpeg,image/jpg"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          try {
                            const res = await uploadService.uploadProductImage(file);
                            setEditingProduct({ ...editingProduct, image_url: res.url });
                            toast.success("Foto menu terunggah");
                          } catch (err: any) {
                            toast.error(extractAuthError(err, "Gagal unggah foto menu"));
                          }
                        }
                      }}
                      className="block w-full text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-red-50 file:text-red-700 hover:file:bg-red-100"
                    />
                    <p className="text-[10px] text-slate-600">Format PNG atau JPG, maks. 5 MB</p>
                  </div>
                </div>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setProductModalOpen(false)}
                >
                  Batal
                </Button>
                <Button type="submit">Simpan Menu</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
