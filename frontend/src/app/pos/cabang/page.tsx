"use client";

import { useEffect, useState } from "react";
import { branchService, RealBranch } from "@/services/branch.service";
import { subscriptionService } from "@/services/subscription.service";
import { useAuthStore } from "@/stores/auth.store";
import { extractAuthError } from "@/lib/password-validation";
import { formatIDR } from "@/lib/utils";
import { LocationPinPicker } from "@/components/location-pin-picker";
import { toast } from "sonner";
import {
  Building2,
  Plus,
  Pencil,
  Trash2,
  MapPin,
  Phone,
  RefreshCw,
  CheckCircle2,
  Receipt,
  Link2,
} from "lucide-react";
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

export default function PosBranchesPage() {
  const { activeBranch, setActiveBranch, activeTenant } = useAuthStore();
  const storeSlug = (activeTenant?.business_name || "toko")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  const handleCopyBranchStoreLink = (branch: RealBranch) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/store/${storeSlug}?branch=${encodeURIComponent(branch.id)}`;
    navigator.clipboard.writeText(url);
    toast.success(`Link toko "${branch.name}" disalin, siap pasang di Google Maps atau bio IG`);
  };
  const [branches, setBranches] = useState<RealBranch[]>([]);
  const [maxBranches, setMaxBranches] = useState<number | null | undefined>(undefined);
  const [planName, setPlanName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RealBranch | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [isActive, setIsActive] = useState(true);

  const loadBranches = async () => {
    try {
      setLoading(true);
      const [data, subStatus] = await Promise.all([
        branchService.listBranches(),
        subscriptionService.getStatus().catch(() => null),
      ]);
      setBranches(data);
      if (subStatus) {
        setMaxBranches(subStatus.max_branches ?? null);
        setPlanName(subStatus.plan_name || subStatus.tier || "");
      }
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa memuat daftar cabang"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranches();
  }, []);

  const openCreateModal = () => {
    setEditing(null);
    setName("");
    setCode("");
    setAddress("");
    setPostalCode("");
    setLatitude(null);
    setLongitude(null);
    setPhone("");
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (branch: RealBranch) => {
    setEditing(branch);
    setName(branch.name);
    setCode(branch.code || "");
    setAddress(branch.address || "");
    setPostalCode(branch.postal_code || "");
    setLatitude(branch.latitude ?? null);
    setLongitude(branch.longitude ?? null);
    setPhone(branch.phone_number || "");
    setIsActive(branch.is_active);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Isi nama cabang dulu ya");
      return;
    }

    try {
      setSaving(true);
      if (editing) {
        await branchService.updateBranch(editing.id, {
          name: name.trim(),
          code: code.trim() || undefined,
          address: address.trim() || undefined,
          postal_code: postalCode.trim() || undefined,
          latitude,
          longitude,
          phone_number: phone.trim() || undefined,
          is_active: isActive,
        });
        toast.success(`Data cabang "${name.trim()}" disimpan`);
      } else {
        await branchService.createBranch({
          name: name.trim(),
          code: code.trim() || undefined,
          address: address.trim() || undefined,
          postal_code: postalCode.trim() || undefined,
          latitude,
          longitude,
          phone_number: phone.trim() || undefined,
        });
        toast.success(`Cabang "${name.trim()}" ditambahkan`);
      }
      setModalOpen(false);
      window.dispatchEvent(new Event("mitra:branches-changed"));
      await loadBranches();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menyimpan cabang"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (branch: RealBranch) => {
    if (!confirm(`Hapus cabang "${branch.name}" dari daftar outlet?`)) return;
    try {
      await branchService.deleteBranch(branch.id);
      if (activeBranch?.id === branch.id) {
        const remaining = branches.filter((b) => b.id !== branch.id && b.is_active);
        const fallback = remaining.find((b) => b.is_main) || remaining[0] || null;
        setActiveBranch(
          fallback
            ? {
                id: fallback.id,
                tenant_id: fallback.tenant_id,
                name: fallback.name,
                code: fallback.code,
                address: fallback.address,
                phone_number: fallback.phone_number,
              }
            : null
        );
      }
      toast.success(`Cabang "${branch.name}" dihapus`);
      window.dispatchEvent(new Event("mitra:branches-changed"));
      await loadBranches();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menghapus cabang"));
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Building2 className="h-6 w-6 text-red-600" />
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Cabang &amp; Outlet
            </h1>
            {maxBranches !== undefined && (
              <Badge variant="secondary" className="text-[10px] font-mono tabular-nums">
                {maxBranches === null
                  ? `${branches.length} Cabang · Tanpa Batas (${planName})`
                  : `${branches.length} / ${maxBranches} Cabang (${planName})`}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Atur cabang aktif untuk kasir, struk 58mm, absensi staf, dan laporan tiap outlet
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={loadBranches}
            title="Muat ulang"
            aria-label="Muat ulang daftar cabang"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
          <Button type="button" size="sm" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Cabang</span>
          </Button>
        </div>
      </div>

      {/* Active Branch Status Banner */}
      {branches.length > 0 && activeBranch && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            <span>
              Cabang aktif:{" "}
              <strong className="font-semibold text-slate-900">{activeBranch.name}</strong>. Kasir,
              stok, pesanan online, AI, dan laporan mengarah ke outlet ini.
            </span>
          </div>
        </div>
      )}

      {/* Branches Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Card key={idx}>
              <CardContent className="p-4 space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-28" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : branches.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <Building2 className="mx-auto h-10 w-10 text-slate-300" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                Belum ada cabang
              </p>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Tambahkan outlet utama atau cabang baru supaya alamat, stok, dan laporan tiap lokasi rapi.
              </p>
            </div>
            <Button type="button" size="sm" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Cabang</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {branches.map((branch) => {
            const isSelected = activeBranch?.id === branch.id;
            return (
              <Card
                key={branch.id}
                className={
                  isSelected
                    ? "border-2 border-red-600 shadow-sm"
                    : "border-slate-200"
                }
              >
                <CardContent className="p-4 flex flex-col justify-between h-full gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {branch.name}
                        </h3>
                        {branch.code && (
                          <span className="text-[11px] font-mono text-slate-500">
                            Kode: {branch.code}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {branch.is_main && (
                          <Badge variant="default" className="text-[10px] bg-slate-900 text-amber-300">
                            Utama
                          </Badge>
                        )}
                        {isSelected && (
                          <Badge variant="default" className="text-[10px] bg-red-600 text-white">
                            Dipakai
                          </Badge>
                        )}
                        <Badge
                          variant={branch.is_active ? "success" : "secondary"}
                          className="text-[10px]"
                        >
                          {branch.is_active ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div>
                        <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                          <Receipt className="h-3 w-3" />
                          <span>Transaksi</span>
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                          {branch.transactions_count ?? 0}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-medium text-slate-500">
                          Omzet
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-700 truncate">
                          {formatIDR(branch.total_revenue ?? 0)}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>{branch.address || "Alamat belum diatur"}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="font-mono tabular-nums">{branch.phone_number || "-"}</span>
                      </div>
                      <div className="pt-0.5 flex flex-wrap items-center gap-1.5">
                        {branch.latitude != null && branch.longitude != null ? (
                          <Badge variant="success" className="text-[10px] font-medium tabular-nums">
                            Pin peta siap ({branch.latitude.toFixed(4)}, {branch.longitude.toFixed(4)})
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200">
                            Pin peta belum diatur · delivery off
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    {branch.is_active ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "secondary" : "default"}
                        disabled={isSelected}
                        onClick={() => {
                          if (isSelected) return;
                          setActiveBranch({
                            id: branch.id,
                            tenant_id: branch.tenant_id,
                            name: branch.name,
                            code: branch.code,
                            address: branch.address,
                            phone_number: branch.phone_number,
                          });
                          toast.success(`Pindah ke cabang "${branch.name}"`);
                        }}
                        className="h-7 text-[11px]"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>{isSelected ? "Sedang Dipakai" : "Pakai Cabang"}</span>
                      </Button>
                    ) : (
                      <span className="text-[11px] text-slate-400">Cabang nonaktif</span>
                    )}
                    <div className="flex items-center gap-1.5">
                      {branch.is_active && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyBranchStoreLink(branch)}
                          className="h-7 text-[11px]"
                          title="Salin link toko online khusus cabang ini"
                        >
                          <Link2 className="h-3 w-3" />
                          <span>Link Toko</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(branch)}
                        className="h-7 text-[11px]"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Ubah</span>
                      </Button>
                      {!branch.is_main && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(branch)}
                          className="h-7 text-[11px] text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Hapus</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Ubah Cabang */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent onClose={() => setModalOpen(false)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {editing ? "Ubah Cabang" : "Tambah Cabang"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="branch-name">Nama Cabang</Label>
              <Input
                id="branch-name"
                type="text"
                required
                placeholder="Tulis nama cabang, misal: Cabang Kemang"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="branch-code">Kode (Opsional)</Label>
                <Input
                  id="branch-code"
                  type="text"
                  placeholder="Misal: KMG-01"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="branch-phone">Nomor HP / WA</Label>
                <Input
                  id="branch-phone"
                  type="text"
                  placeholder="0812xxxxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="branch-address">Alamat &amp; Pin Peta</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setMapPickerOpen(true)}
                  className="h-7 text-xs gap-1"
                >
                  <MapPin className="h-3.5 w-3.5 text-red-600" />
                  <span>
                    {latitude != null && longitude != null ? "Ubah Pin" : "Tandai di Peta"}
                  </span>
                </Button>
              </div>
              <Input
                id="branch-address"
                type="text"
                placeholder="Jl. Kemang Raya No. 12, Jakarta Selatan"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                {latitude != null && longitude != null ? (
                  <span className="font-mono tabular-nums text-emerald-700 font-medium">
                    Pin terpasang: {latitude.toFixed(5)}, {longitude.toFixed(5)}
                    {postalCode ? ` (${postalCode})` : ""}
                  </span>
                ) : (
                  <span className="text-slate-600">
                    Dipakai untuk hitung ongkir dan jemput kurir GoSend/GrabExpress
                  </span>
                )}
              </div>
            </div>

            {editing && (
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                <span>Cabang masih beroperasi</span>
              </label>
            )}

            <DialogFooter className="border-t border-slate-100 pt-3">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : editing ? "Simpan" : "Tambah Cabang"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <LocationPinPicker
        open={mapPickerOpen}
        title={`Tandai Lokasi ${name.trim() || "Cabang"}`}
        subtitle="Titik ini dipakai untuk ongkir otomatis dan jemput kurir GoSend/GrabExpress"
        initialLat={latitude}
        initialLng={longitude}
        initialAddress={address}
        onClose={() => setMapPickerOpen(false)}
        onConfirm={(loc) => {
          setLatitude(loc.latitude);
          setLongitude(loc.longitude);
          if (loc.address) setAddress(loc.address);
          if (loc.postal_code) setPostalCode(loc.postal_code);
          toast.success("Pin lokasi cabang disimpan");
        }}
      />
    </div>
  );
}
