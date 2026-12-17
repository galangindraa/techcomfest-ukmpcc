"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { storeService } from "@/services/store.service";
import { apiClient } from "@/services/api-client";
import { useAuthStore } from "@/stores/auth.store";
import { exportToExcel } from "@/lib/excel-export";
import { formatIDR, formatDate } from "@/lib/utils";
import { TableQrCard } from "@/components/table-qr-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  UtensilsCrossed,
  RefreshCw,
  Download,
  Users,
  CheckCircle2,
  ChevronRight,
  X,
  CreditCard,
  ShoppingBag,
  Plus,
  Trash2,
  QrCode,
  Copy,
  ExternalLink,
} from "lucide-react";

const DEFAULT_TABLES = [
  "Meja 1",
  "Meja 2",
  "Meja 3",
  "Meja 4",
  "Meja 5",
  "Meja 6",
  "Meja 7",
  "Meja 8",
  "Meja 9",
  "Meja 10",
  "Meja 11",
  "Meja 12",
];

export interface TableItem {
  tableNumber: string;
  status: "Kosong" | "Terisi";
  ordersCount: number;
  totalAmount: number;
  customerName?: string;
  orders: any[];
}

export default function PosMejaPage() {
  const router = useRouter();
  const { activeTenant, activeBranch } = useAuthStore();
  const tenantId = activeTenant?.id || "default";
  const businessSlug = activeTenant?.business_name
    ? activeTenant.business_name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
    : activeTenant?.id || "";

  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableFilter, setTableFilter] = useState<"Semua" | "Kosong" | "Terisi">("Semua");
  const [selectedTable, setSelectedTable] = useState<TableItem | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Table Configuration State
  const [configuredTables, setConfiguredTables] = useState<string[]>(DEFAULT_TABLES);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newTableName, setNewTableName] = useState("");

  // Load configured tables from Backend DB (with localStorage fast cache)
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(`mitra_tables_${tenantId}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setConfiguredTables(parsed);
          }
        }
      } catch {
        // ignore cache parse errors
      }
    }

    if (!activeTenant?.id) return;
    let active = true;
    apiClient
      .get<any>(`/tenants/${activeTenant.id}`)
      .then((res) => {
        if (!active) return;
        const raw = res.data?.store_tables;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setConfiguredTables(parsed);
            if (typeof window !== "undefined") {
              localStorage.setItem(`mitra_tables_${tenantId}`, JSON.stringify(parsed));
            }
          }
        }
      })
      .catch(() => {
        // Keep local cache if offline
      });
    return () => {
      active = false;
    };
  }, [tenantId, activeTenant?.id]);

  const saveTables = (newTables: string[]) => {
    setConfiguredTables(newTables);
    if (typeof window !== "undefined") {
      localStorage.setItem(`mitra_tables_${tenantId}`, JSON.stringify(newTables));
    }
    if (activeTenant?.id) {
      apiClient
        .put(`/tenants/${activeTenant.id}`, {
          store_tables: JSON.stringify(newTables),
        })
        .catch(() => {
          toast.warning("Daftar meja tersimpan di perangkat ini, tapi belum sinkron ke server");
        });
    }
  };

  const fetchOrders = async () => {
    try {
      setLoading(true);
      const res = await storeService.listOrders({ limit: 100 });
      const rawOrders = Array.isArray(res) ? res : (res?.items || []);
      setOrders(rawOrders);
    } catch (err: any) {
      console.error("Gagal memuat status meja:", err);
      setOrders([]);
      toast.error("Belum bisa memuat status meja");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(fetchOrders, 8000);
    return () => clearInterval(interval);
  }, []);

  // Compute dynamic table state based on real backend orders + configured tables
  const dynamicTables: TableItem[] = useMemo(() => {
    const activeOrders = orders.filter((o) => {
      const st = String(o.status || o.order_status || "").toUpperCase();
      return st !== "COMPLETED" && st !== "CANCELLED" && st !== "PENDING_PAYMENT";
    });

    const tableMap = new Map<string, { orders: any[]; totalAmount: number; customerName?: string }>();

    activeOrders.forEach((o) => {
      // Skip delivery orders so they never pollute dine-in tables (e.g. Meja 1)
      if ((o.fulfillment_method || "").toUpperCase() === "DELIVERY") {
        return;
      }

      let tblName: string | null = null;
      if (o.table_number && String(o.table_number).trim()) {
        const raw = String(o.table_number).trim();
        tblName = raw.toLowerCase().startsWith("meja") ? raw : `Meja ${raw}`;
      } else if (o.notes) {
        const match = String(o.notes).match(/meja[:\s]*([a-z0-9_-]+)/i);
        if (match) {
          tblName = `Meja ${match[1]}`;
        }
      }
      if (!tblName) {
        return;
      }

      if (!tableMap.has(tblName)) {
        tableMap.set(tblName, { orders: [], totalAmount: 0, customerName: o.customer_name });
      }
      const entry = tableMap.get(tblName)!;
      entry.orders.push(o);
      entry.totalAmount += Number(o.total_amount || 0);
      if (!entry.customerName && o.customer_name) {
        entry.customerName = o.customer_name;
      }
    });

    // Merge configured tables with any active tables from incoming customer orders
    const allTableNames = Array.from(
      new Set([...configuredTables, ...Array.from(tableMap.keys())])
    );

    // Natural alphanumeric sorting (e.g. Meja 2 before Meja 10, VIP 1, Outdoor 1)
    allTableNames.sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
    );

    return allTableNames.map((tblName) => {
      const active = tableMap.get(tblName);
      if (active && active.orders.length > 0) {
        return {
          tableNumber: tblName,
          status: "Terisi" as const,
          ordersCount: active.orders.length,
          totalAmount: active.totalAmount,
          customerName: active.customerName,
          orders: active.orders,
        };
      }
      return {
        tableNumber: tblName,
        status: "Kosong" as const,
        ordersCount: 0,
        totalAmount: 0,
        customerName: undefined,
        orders: [],
      };
    });
  }, [orders, configuredTables]);

  // Summary Metrics
  const totalTables = dynamicTables.length;
  const occupiedTables = dynamicTables.filter((t) => t.status === "Terisi").length;
  const emptyTables = totalTables - occupiedTables;
  const totalActiveBilling = dynamicTables.reduce((acc, t) => acc + t.totalAmount, 0);

  // Filtered tables
  const filteredTables = dynamicTables.filter((tbl) => {
    if (tableFilter === "Semua") return true;
    return tbl.status === tableFilter;
  });

  const handleAddSingleTable = () => {
    const trimmed = newTableName.trim();
    if (!trimmed) {
      toast.error("Tulis nama meja dulu ya");
      return;
    }
    if (configuredTables.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("Nama meja itu sudah ada");
      return;
    }
    const updated = [...configuredTables, trimmed];
    saveTables(updated);
    setNewTableName("");
    toast.success(`${trimmed} ditambahkan`);
  };

  const handleAddNextTable = () => {
    let maxNum = 0;
    configuredTables.forEach((t) => {
      const match = t.match(/Meja\s*(\d+)/i);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    const nextName = `Meja ${maxNum + 1}`;
    const updated = [...configuredTables, nextName];
    saveTables(updated);
    toast.success(`${nextName} ditambahkan`);
  };

  const handleApplyPreset = (count: number) => {
    const newPresetTables = Array.from({ length: count }, (_, i) => `Meja ${i + 1}`);
    // Keep custom named tables (e.g., VIP, Outdoor, Bar)
    const customTables = configuredTables.filter((t) => !/^Meja\s*\d+$/i.test(t));
    // Keep tables with active orders
    const activeTableNames = dynamicTables
      .filter((t) => t.status === "Terisi")
      .map((t) => t.tableNumber);

    const merged = Array.from(
      new Set([...newPresetTables, ...customTables, ...activeTableNames])
    );
    saveTables(merged);
    toast.success(`Jumlah meja diatur jadi ${merged.length} meja`);
    setAddModalOpen(false);
  };

  const handleDeleteTable = (tblName: string) => {
    const target = dynamicTables.find((t) => t.tableNumber === tblName);
    if (target && target.status === "Terisi") {
      toast.error("Meja belum bisa dihapus, masih ada pesanan aktif");
      return;
    }
    const updated = configuredTables.filter((t) => t !== tblName);
    saveTables(updated);
    if (selectedTable?.tableNumber === tblName) {
      setTableModalOpen(false);
      setSelectedTable(null);
    }
    toast.success(`${tblName} dihapus`);
  };

  const getTableQrLink = (tableNumber: string) => {
    if (typeof window === "undefined") return "";
    const cleanNumber = tableNumber.replace(/^Meja\s*/i, "").trim() || tableNumber;
    const base = `${window.location.origin}/store/${businessSlug}/${encodeURIComponent(cleanNumber)}`;
    return activeBranch?.id
      ? `${base}?branch=${encodeURIComponent(activeBranch.id)}`
      : base;
  };

  const handleCopyQrLink = (tableNumber: string) => {
    const link = getTableQrLink(tableNumber);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(link);
      toast.success(`Link QR ${tableNumber} disalin`);
    }
  };

  const handleExportExcel = () => {
    try {
      const data = dynamicTables.map((t, idx) => ({
        No: idx + 1,
        "Nomor Meja": t.tableNumber,
        Status: t.status,
        "Pesanan Aktif": t.ordersCount,
        "Nama Pelanggan": t.customerName || "-",
        "Total Tagihan (IDR)": t.totalAmount,
      }));
      exportToExcel(data, `Status_Meja_Resto_${Date.now()}`, "Meja");
      toast.success("File Excel status meja diunduh");
    } catch (err: any) {
      toast.error(err.message || "Gagal mengunduh Excel");
    }
  };

  const activeSelectedTable = useMemo(() => {
    if (!selectedTable) return null;
    return (
      dynamicTables.find((t) => t.tableNumber === selectedTable.tableNumber) ||
      selectedTable
    );
  }, [selectedTable, dynamicTables]);

  const handleCompleteOrder = async (orderId: string) => {
    try {
      setUpdatingId(orderId);
      await storeService.updateOrderStatus(orderId, "COMPLETED");
      toast.success("Pesanan ditandai selesai");
      await fetchOrders();
    } catch (err: any) {
      toast.error("Gagal mengubah status pesanan");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <UtensilsCrossed className="h-6 w-6 text-red-600" />
              <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                Meja Resto
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Pantau meja kosong atau terisi dan kelola pesanan tiap meja
            </p>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <Button size="sm" onClick={() => setAddModalOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              <span>Atur Meja</span>
            </Button>
            <Button variant="outline" size="sm" onClick={fetchOrders}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Muat Ulang</span>
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportExcel}>
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>Unduh Excel</span>
            </Button>
          </div>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Total Meja</span>
                <UtensilsCrossed className="h-4 w-4 text-slate-500" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{totalTables}</p>
              <span className="mt-1 block text-[11px] text-slate-500">Semua meja tersedia</span>
            </CardContent>
          </Card>

          <Card className="border-red-100 bg-red-50/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-red-700">Terisi</span>
                <Users className="h-4 w-4 text-red-600" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-red-700">{occupiedTables}</p>
              <span className="mt-1 block text-[11px] tabular-nums text-red-700">
                {totalTables > 0 ? Math.round((occupiedTables / totalTables) * 100) : 0}% terisi
              </span>
            </CardContent>
          </Card>

          <Card className="border-emerald-100 bg-emerald-50/50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-emerald-800">Kosong</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-emerald-800">{emptyTables}</p>
              <span className="mt-1 block text-[11px] text-emerald-700">Siap dipakai</span>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Tagihan Aktif</span>
                <CreditCard className="h-4 w-4 text-slate-500" />
              </div>
              <p className="mt-2 text-lg font-semibold tabular-nums text-slate-900 truncate">
                {formatIDR(totalActiveBilling)}
              </p>
              <span className="mt-1 block text-[11px] text-slate-500">Pesanan berjalan</span>
            </CardContent>
          </Card>
        </div>

        {/* Filter Controls */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            {(["Semua", "Kosong", "Terisi"] as const).map((filter) => (
              <Button
                key={filter}
                size="sm"
                variant={tableFilter === filter ? "default" : "outline"}
                onClick={() => setTableFilter(filter)}
              >
                {filter}
                <span className="ml-1 tabular-nums opacity-85">
                  (
                  {filter === "Semua"
                    ? totalTables
                    : filter === "Terisi"
                    ? occupiedTables
                    : emptyTables}
                  )
                </span>
              </Button>
            ))}
          </div>

          <span className="text-xs text-slate-600">
            Klik kartu meja buat lihat detail, kode QR, atau buka di kasir
          </span>
        </div>

        {/* Grid of Tables */}
        {filteredTables.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-2">
              <UtensilsCrossed className="mx-auto h-9 w-9 text-slate-300" />
              <p className="text-sm font-semibold text-slate-900">
                {tableFilter === "Terisi"
                  ? "Belum ada meja yang terisi"
                  : tableFilter === "Kosong"
                  ? "Semua meja lagi terisi"
                  : "Belum ada meja"}
              </p>
              <p className="text-xs text-slate-600">
                {tableFilter !== "Semua"
                  ? "Coba pilih filter Semua buat melihat seluruh meja."
                  : "Klik Atur Meja di atas buat mulai menambahkan meja."}
              </p>
            </CardContent>
          </Card>
        ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {filteredTables.map((tbl) => {
            const isOccupied = tbl.status === "Terisi";

            return (
              <Card
                key={tbl.tableNumber}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSelectedTable(tbl);
                  setTableModalOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedTable(tbl);
                    setTableModalOpen(true);
                  }
                }}
                className="group relative text-left transition-colors hover:border-red-500 hover:shadow-sm cursor-pointer"
              >
                <CardContent className="p-4 flex flex-col justify-between h-full">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-base font-semibold text-slate-900 group-hover:text-red-600 truncate mr-1">
                        {tbl.tableNumber}
                      </h3>
                      <Badge
                        variant={isOccupied ? "destructive" : "success"}
                        className="rounded-full text-[10px] shrink-0"
                      >
                        {tbl.status}
                      </Badge>
                    </div>

                    <p className="text-xs text-slate-600">
                      {isOccupied
                        ? `${tbl.ordersCount} pesanan aktif`
                        : "Siap dipakai"}
                    </p>

                    {isOccupied && tbl.customerName && (
                      <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-slate-700 truncate">
                        <Users className="h-3 w-3 shrink-0 text-slate-500" />
                        <span className="truncate">{tbl.customerName}</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 font-mono tabular-nums">
                      {tbl.totalAmount > 0 ? formatIDR(tbl.totalAmount) : "-"}
                    </span>
                    <span className="inline-flex items-center text-[11px] font-semibold text-red-600 group-hover:underline">
                      Detail
                      <ChevronRight className="h-3 w-3 ml-0.5" />
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
        )}
      </div>

      {/* MODAL KELOLA & TAMBAH MEJA */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent
          onClose={() => setAddModalOpen(false)}
          className="max-w-lg p-0 overflow-hidden flex flex-col max-h-[90vh] space-y-0"
        >
          <DialogHeader className="px-5 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-600">
                <Plus className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold">
                  Atur Meja
                </DialogTitle>
                <DialogDescription>
                  Sesuaikan jumlah meja untuk {activeTenant?.business_name || "toko kamu"}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="p-5 space-y-5 overflow-y-auto flex-1">
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
              <h4 className="text-xs font-semibold text-slate-800">
                Tambah Meja Satuan
              </h4>
              <div className="flex gap-2">
                <Input
                  type="text"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddSingleTable()}
                  placeholder="Misal: Meja 13, VIP 1, Outdoor 2"
                  className="flex-1"
                />
                <Button onClick={handleAddSingleTable} className="shrink-0">
                  Tambah
                </Button>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-600">
                  Atau tambah nomor berikutnya:
                </span>
                <Button
                  variant="link"
                  size="sm"
                  onClick={handleAddNextTable}
                  className="h-auto p-0 text-[11px]"
                >
                  <Plus className="h-3 w-3" />
                  Tambah Otomatis
                </Button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
              <div>
                <h4 className="text-xs font-semibold text-slate-800">
                  Pilih Jumlah Cepat
                </h4>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Atur banyak meja sekaligus. Meja yang lagi terisi tetap aman
                </p>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[6, 12, 16, 20, 30, 50].map((count) => (
                  <Button
                    key={count}
                    variant="outline"
                    size="sm"
                    onClick={() => handleApplyPreset(count)}
                    className={
                      totalTables === count
                        ? "border-red-600 bg-red-50 text-red-700 hover:bg-red-50 tabular-nums"
                        : "tabular-nums"
                    }
                  >
                    {count} Meja
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-800 tabular-nums">
                  Daftar Meja ({configuredTables.length})
                </h4>
                <span className="text-[11px] text-slate-600">
                  Klik X buat hapus meja kosong
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-lg border border-slate-200 bg-white">
                {configuredTables.map((tblName) => (
                  <Badge
                    key={tblName}
                    variant="secondary"
                    className="gap-1 px-2.5 py-1 border-slate-200"
                  >
                    <span>{tblName}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(tblName)}
                      title={`Hapus ${tblName}`}
                      aria-label={`Hapus ${tblName}`}
                      className="rounded hover:bg-slate-200 p-0.5 text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-slate-200 bg-slate-50 p-4">
            <Button
              onClick={() => setAddModalOpen(false)}
              className="bg-slate-800 hover:bg-slate-900"
            >
              Selesai
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DETAIL MODAL MEJA */}
      <Dialog open={tableModalOpen && Boolean(activeSelectedTable)} onOpenChange={setTableModalOpen}>
        {activeSelectedTable && (
          <DialogContent
            onClose={() => setTableModalOpen(false)}
            className="max-w-lg p-0 overflow-hidden flex flex-col max-h-[85vh] space-y-0"
          >
            <DialogHeader className="px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <DialogTitle className="text-base font-semibold">
                  {activeSelectedTable.tableNumber}
                </DialogTitle>
                <Badge
                  variant={activeSelectedTable.status === "Terisi" ? "destructive" : "success"}
                  className="rounded-full text-[10px]"
                >
                  {activeSelectedTable.status}
                </Badge>
              </div>
              <DialogDescription className="tabular-nums">
                {activeSelectedTable.status === "Terisi"
                  ? `Total tagihan: ${formatIDR(activeSelectedTable.totalAmount)}`
                  : "Belum ada pesanan di meja ini"}
              </DialogDescription>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <TableQrCard
                url={getTableQrLink(activeSelectedTable.tableNumber)}
                tableName={activeSelectedTable.tableNumber}
                storeName={
                  activeBranch
                    ? `${activeTenant?.business_name || "MITRA POS"} | ${activeBranch.name}`
                    : activeTenant?.business_name || "MITRA POS"
                }
              />

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <QrCode className="h-4 w-4 text-red-600" />
                    <span>Link Menu QR</span>
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">
                    Salin atau coba buka
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="text"
                    readOnly
                    value={getTableQrLink(activeSelectedTable.tableNumber)}
                    className="h-8 flex-1 text-[11px] font-mono text-slate-700 select-all"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyQrLink(activeSelectedTable.tableNumber)}
                    title="Salin link"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin</span>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="bg-red-50 text-red-700 border-red-200 hover:bg-red-100 hover:text-red-800"
                  >
                    <a
                      href={getTableQrLink(activeSelectedTable.tableNumber)}
                      target="_blank"
                      rel="noreferrer"
                      title="Buka menu meja ini"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka</span>
                    </a>
                  </Button>
                </div>
              </div>

              {activeSelectedTable.orders.length === 0 ? (
                <div className="py-6 text-center space-y-3">
                  <UtensilsCrossed className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="text-xs font-medium text-slate-600">
                    Meja masih kosong dan siap dipakai pelanggan.
                  </p>
                  <div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDeleteTable(activeSelectedTable.tableNumber)}
                      className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus Meja</span>
                    </Button>
                  </div>
                </div>
              ) : (
                activeSelectedTable.orders.map((order) => (
                  <Card key={order.id} className="bg-slate-50/50 shadow-none">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {order.order_number || order.id}
                          </span>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-xs font-semibold text-slate-700">
                              {order.customer_name || "Pelanggan Meja"}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {formatDate(order.created_at)}
                            </span>
                          </div>
                        </div>
                        <Badge variant="warning" className="text-[10px]">
                          {order.status || order.order_status}
                        </Badge>
                      </div>

                      <div className="space-y-1 rounded-lg bg-white p-3 border border-slate-100 text-xs">
                        {order.items && order.items.length > 0 ? (
                          order.items.map((it: any, idx: number) => (
                            <div key={idx} className="flex justify-between text-slate-700">
                              <span>
                                {it.quantity}x {it.product_name || it.product?.name || "Item Menu"}
                              </span>
                              <span className="font-mono tabular-nums font-medium">
                                {formatIDR(Number(it.subtotal || it.price * it.quantity || 0))}
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-slate-600 text-[11px]">Detail item pesanan</div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-semibold tabular-nums text-slate-900">
                          Total: {formatIDR(order.total_amount)}
                        </span>
                        <Button
                          variant="success"
                          size="sm"
                          onClick={() => handleCompleteOrder(order.id)}
                          disabled={updatingId === order.id}
                        >
                          {updatingId === order.id ? "Menyimpan..." : "Tandai Selesai"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>

            <DialogFooter className="border-t border-slate-200 bg-slate-50 p-4">
              <Button variant="outline" onClick={() => setTableModalOpen(false)}>
                Tutup
              </Button>
              <Button
                onClick={() => {
                  setTableModalOpen(false);
                  router.push(`/pos?table=${encodeURIComponent(activeSelectedTable.tableNumber)}`);
                }}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Buka di Kasir</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
