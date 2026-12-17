"use client";

import { useState, useEffect, useRef } from "react";
import { useAuthStore } from "@/stores/auth.store";
import { apiClient } from "@/services/api-client";
import { uploadService } from "@/services/upload.service";
import { extractAuthError } from "@/lib/password-validation";
import { getImageUrl, formatIDR } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Palette,
  Upload,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Save,
  ExternalLink,
  Store,
  Clock,
  MessageSquare,
  FileText,
  Check,
  Smartphone,
  Plus,
  Coffee,
  Share2,
  Copy,
  Trash2,
} from "lucide-react";

function deriveOgColors(rawAccent: string) {
  const accent = /^#[0-9a-fA-F]{6}$/.test((rawAccent || "").trim())
    ? rawAccent.trim()
    : "#dc2626";
  const r = parseInt(accent.slice(1, 3), 16);
  const g = parseInt(accent.slice(3, 5), 16);
  const b = parseInt(accent.slice(5, 7), 16);
  const mix = (ratio: number, floor: number) => {
    const nr = Math.min(255, Math.max(floor, Math.round(r * ratio)));
    const ng = Math.min(255, Math.max(floor, Math.round(g * ratio)));
    const nb = Math.min(255, Math.max(floor, Math.round(b * ratio)));
    return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
  };
  return {
    accent,
    bgDark: mix(0.24, 14),
    bgMid: mix(0.42, 22),
    chipBg: `rgba(${r}, ${g}, ${b}, 0.24)`,
    borderTint: `rgba(${r}, ${g}, ${b}, 0.45)`,
  };
}

const ACCENT_PRESETS = [
  { name: "Merah MITRA", hex: "#dc2626", desc: "Warna utama MITRA" },
  { name: "Crimson Bold", hex: "#991b1b", desc: "Merah gelap elegan" },
  { name: "Rose Ruby", hex: "#e11d48", desc: "Merah muda modern" },
  { name: "Cokelat Kopi", hex: "#78350f", desc: "Klasik kafe & kedai kopi" },
  { name: "Hijau Matcha", hex: "#059669", desc: "Segar & natural" },
  { name: "Biru Royal", hex: "#2563eb", desc: "Tenang & rapi" },
  { name: "Ungu Berry", hex: "#7c3aed", desc: "Bold & unik" },
  { name: "Hitam Charcoal", hex: "#1e293b", desc: "Monokrom simpel" },
];

export default function PosTampilanPage() {
  const { activeTenant, setAuth, user, token } = useAuthStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const ogInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<"theme" | "og">("theme");

  // Form State
  const [businessName, setBusinessName] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerUrl, setBannerUrl] = useState("");
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [ogImageUrl, setOgImageUrl] = useState("");
  const [ogImagePreview, setOgImagePreview] = useState<string | null>(null);
  const [ogImageFile, setOgImageFile] = useState<File | null>(null);
  const [ogTitle, setOgTitle] = useState("");
  const [ogDescription, setOgDescription] = useState("");
  const [accentColor, setAccentColor] = useState("#dc2626");
  const [storeLayout, setStoreLayout] = useState<"grid" | "list">("grid");
  const [storeHours, setStoreHours] = useState("08:00 - 22:00 WIB");
  const [storeDescription, setStoreDescription] = useState("");
  const [storeWhatsapp, setStoreWhatsapp] = useState("");

  const [loading, setLoading] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingOg, setUploadingOg] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "og") setActiveTab("og");
    }
  }, []);

  const applyTenantFields = (t: any) => {
    if (!t) return;
    setBusinessName(t.business_name || "");
    setLogoUrl(t.logo_url || "");
    setBannerUrl(t.promo_banner_url || "");
    setOgImageUrl(t.og_image_url || "");
    setOgTitle(t.og_title || "");
    setOgDescription(t.og_description || "");
    setAccentColor(t.store_accent_color || "#dc2626");
    setStoreLayout(t.store_layout === "list" ? "list" : "grid");
    setStoreHours(t.store_hours || "08:00 - 22:00 WIB");
    setStoreDescription(t.store_description || "");
    setStoreWhatsapp(t.store_whatsapp || "");
  };

  // Initialize from active tenant / localStorage AND always refresh live settings from backend DB
  useEffect(() => {
    let cancelled = false;
    let targetId = activeTenant?.id || "";

    if (activeTenant) {
      applyTenantFields(activeTenant);
    } else if (typeof window !== "undefined") {
      const stored = localStorage.getItem("mitra_tenant");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed?.id) {
            targetId = parsed.id;
            applyTenantFields(parsed);
          }
        } catch {}
      }
    }

    const fetchFreshTenant = async () => {
      try {
        let fresh: any = null;
        if (targetId) {
          const res = await apiClient.get(`/tenants/${targetId}`);
          fresh = res.data;
        } else {
          const res = await apiClient.get("/tenants");
          if (Array.isArray(res.data) && res.data.length > 0) {
            fresh = res.data[0];
          }
        }
        if (!cancelled && fresh?.id) {
          applyTenantFields(fresh);
          if (typeof window !== "undefined") {
            const merged = { ...(activeTenant || {}), ...fresh };
            localStorage.setItem("mitra_tenant", JSON.stringify(merged));
          }
          if (user && token) {
            setAuth(user, { ...(activeTenant || {}), ...fresh }, token);
          }
        }
      } catch {
        // Fallback to cached activeTenant already hydrated above
      }
    };

    void fetchFreshTenant();
    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  const businessSlug = businessName
    ? businessName.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-")
    : "kopi-kono";

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Pilih file gambar format PNG atau JPG ya");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran gambar maksimal 5 MB");
      return;
    }

    setLogoFile(file);
    const objectUrl = URL.createObjectURL(file);
    setLogoPreview(objectUrl);
    toast.success("Logo dipilih. Klik Simpan Tampilan buat menerapkan");
  };

  const handleUploadLogoOnly = async () => {
    if (!logoFile) return logoUrl;
    try {
      setUploadingLogo(true);
      const res = await uploadService.uploadLogo(logoFile);
      const newUrl = res?.url;
      if (newUrl) {
        setLogoUrl(newUrl);
        return newUrl;
      }
    } catch (err: any) {
      console.error("Gagal mengunggah logo:", err);
      toast.error(extractAuthError(err, "Gagal upload logo"));
      throw err;
    } finally {
      setUploadingLogo(false);
    }
    return logoUrl;
  };

  const handleBannerSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran banner maksimal 5 MB");
      return;
    }
    setBannerFile(file);
    setBannerPreview(URL.createObjectURL(file));
    toast.success("Banner dipilih. Klik Simpan Tampilan buat menerapkan");
  };

  const handleUploadBannerOnly = async () => {
    if (!bannerFile) return bannerUrl;
    try {
      setUploadingBanner(true);
      const res = await uploadService.uploadLogo(bannerFile);
      const newUrl = res.url;
      setBannerUrl(newUrl);
      return newUrl;
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal upload banner"));
      throw err;
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleOgImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/jpg"].includes(file.type)) {
      toast.error("Gambar preview harus PNG atau JPG biar terbaca di WhatsApp");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran gambar preview maksimal 5 MB");
      return;
    }
    setOgImageFile(file);
    setOgImagePreview(URL.createObjectURL(file));
    toast.success("Gambar preview dipilih. Klik Simpan Tampilan buat menerapkan");
  };

  const handleUploadOgOnly = async () => {
    if (!ogImageFile) return ogImageUrl;
    try {
      setUploadingOg(true);
      const res = await uploadService.uploadLogo(ogImageFile);
      const newUrl = res.url;
      setOgImageUrl(newUrl);
      return newUrl;
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal upload gambar preview"));
      throw err;
    } finally {
      setUploadingOg(false);
    }
  };

  const handleSaveSettings = async () => {
    let targetTenantId = activeTenant?.id;
    if (!targetTenantId && typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("mitra_tenant");
        if (stored) targetTenantId = JSON.parse(stored)?.id;
      } catch {}
    }

    if (!targetTenantId) {
      try {
        const res = await apiClient.get("/tenants");
        if (Array.isArray(res.data) && res.data.length > 0) {
          targetTenantId = res.data[0].id;
        }
      } catch {}
    }

    if (!targetTenantId) {
      toast.error("Data toko nggak ketemu, coba masuk lagi ya");
      return;
    }

    try {
      setLoading(true);

      // 1. Upload logo, promo banner, & custom OG image if changed
      let finalLogoUrl = logoUrl;
      if (logoFile) {
        finalLogoUrl = await handleUploadLogoOnly();
      }
      let finalBannerUrl = bannerUrl;
      if (bannerFile) {
        finalBannerUrl = await handleUploadBannerOnly();
      }
      let finalOgImageUrl = ogImageUrl;
      if (ogImageFile) {
        finalOgImageUrl = await handleUploadOgOnly();
      }

      // 2. Patch tenant settings
      const payload = {
        business_name: businessName.trim() || activeTenant?.business_name || "Kopi Kono",
        logo_url: finalLogoUrl,
        promo_banner_url: finalBannerUrl || "",
        og_image_url: finalOgImageUrl || "",
        og_title: ogTitle.trim(),
        og_description: ogDescription.trim(),
        store_accent_color: accentColor,
        store_layout: storeLayout,
        store_hours: storeHours.trim(),
        store_description: storeDescription.trim(),
        store_whatsapp: storeWhatsapp.trim() || null,
      };

      const res = await apiClient.patch(`/tenants/${targetTenantId}`, payload);
      const updatedTenant = res.data;

      // 3. Update local auth store and storage
      if (typeof window !== "undefined") {
        localStorage.setItem("mitra_tenant", JSON.stringify(updatedTenant));
      }
      if (user && token) {
        setAuth(user, { ...activeTenant, ...updatedTenant }, token);
      }

      toast.success("Tampilan toko & preview link disimpan");
      setLogoFile(null);
      setLogoPreview(null);
      setBannerFile(null);
      setBannerPreview(null);
      setOgImageFile(null);
      setOgImagePreview(null);
    } catch (err: any) {
      console.error("Gagal menyimpan tampilan toko:", err);
      toast.error(extractAuthError(err, "Gagal menyimpan tampilan toko"));
    } finally {
      setLoading(false);
    }
  };

  const currentDisplayLogo = logoPreview || (logoUrl ? getImageUrl(logoUrl) : null);
  const currentDisplayBanner = bannerPreview || (bannerUrl ? getImageUrl(bannerUrl) : null);
  const currentDisplayOgImage = ogImagePreview || (ogImageUrl ? getImageUrl(ogImageUrl) : null);
  const ogPalette = deriveOgColors(accentColor);
  const resolvedOgTitle =
    ogTitle.trim() || `${businessName.trim() || "Toko Online"} | Menu & Pesan Online`;
  const resolvedOgDesc =
    ogDescription.trim() ||
    storeDescription.trim() ||
    `Pesan menu favorit dari ${businessName.trim() || "toko kami"} online tanpa antre. Buka ${storeHours || "setiap hari"}.`;
  const publicStoreUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/store/${businessSlug}`
      : `/store/${businessSlug}`;

  const handleCopyStoreLink = () => {
    if (typeof window === "undefined") return;
    navigator.clipboard.writeText(publicStoreUrl);
    toast.success("Link toko disalin, siap tempel di WhatsApp atau medsos");
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Page Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Palette className="h-6 w-6 text-red-600" />
              <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                Tampilan Toko &amp; Preview Link
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Atur logo, warna tema, tata letak menu, dan tampilan link saat dibagikan ke WhatsApp atau medsos
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/store/${businessSlug}`} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5 text-slate-600" />
                <span>Lihat Toko</span>
              </a>
            </Button>
            <Button
              size="sm"
              onClick={handleSaveSettings}
              disabled={loading || uploadingLogo || uploadingBanner || uploadingOg}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{loading ? "Menyimpan..." : "Simpan Tampilan"}</span>
            </Button>
          </div>
        </div>

        {/* 2-Tab Navigation */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("theme")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === "theme"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            <span>Menu &amp; Warna</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("og")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === "og"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Preview Link (WA / Medsos)</span>
          </button>
        </div>

        {activeTab === "og" ? (
          /* TAB 2: OG IMAGE & SOCIAL LINK PREVIEW EDITOR */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left controls (7 cols) */}
            <div className="lg:col-span-7 space-y-5">
              {/* 1. Gambar OG Custom vs Otomatis Tema */}
              <Card className="rounded-2xl">
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        style={{ backgroundColor: `${accentColor}15`, color: accentColor }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg shrink-0"
                      >
                        <ImageIcon className="h-4 w-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">
                          Gambar Preview Link (1200×630)
                        </h2>
                        <p className="text-[11px] text-slate-600">
                          Otomatis ikut warna tema ({accentColor}), logo, dan nama toko. Bisa juga upload desain sendiri
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant={currentDisplayOgImage ? "default" : "success"}
                      className="rounded-full text-[10px] shrink-0"
                    >
                      {currentDisplayOgImage ? "Gambar Sendiri" : "Otomatis Tema"}
                    </Badge>
                  </div>

                  {currentDisplayOgImage ? (
                    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 aspect-[1200/630]">
                      <img
                        src={currentDisplayOgImage}
                        alt="Pratinjau Gambar OG Custom"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-xs text-slate-700 leading-relaxed">
                      <strong className="font-semibold">Mode otomatis aktif:</strong> Kartu preview dibuat dari warna tema <strong>{accentColor}</strong>, logo, nama toko, dan jam buka. Lihat hasilnya di kanan.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={ogInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg"
                      className="hidden"
                      onChange={handleOgImageSelect}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingOg}
                      onClick={() => ogInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5 text-slate-600" />
                      <span>
                        {uploadingOg
                          ? "Mengunggah..."
                          : currentDisplayOgImage
                          ? "Ganti Gambar"
                          : "Upload Gambar Sendiri"}
                      </span>
                    </Button>
                    {currentDisplayOgImage && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-red-700 hover:text-red-800 hover:bg-red-50"
                        onClick={() => {
                          setOgImageUrl("");
                          setOgImagePreview(null);
                          setOgImageFile(null);
                          toast.info("Kembali ke preview otomatis. Klik Simpan Tampilan buat menerapkan");
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Pakai Otomatis</span>
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Saran ukuran: PNG/JPG <strong>1200 × 630 px</strong> (rasio 1.91:1), maks. 5 MB biar pas di WhatsApp &amp; medsos
                  </p>
                </CardContent>
              </Card>

              {/* 2. Warna Tema Cepat untuk OG */}
              <Card className="rounded-2xl">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">Warna Tema</h2>
                      <p className="text-[11px] text-slate-600">
                        Sinkron otomatis dengan warna aksen halaman toko
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700">{accentColor}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_PRESETS.map((preset) => {
                      const active = accentColor.toLowerCase() === preset.hex.toLowerCase();
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          onClick={() => setAccentColor(preset.hex)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            active
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                          }`}
                        >
                          <span
                            style={{ backgroundColor: preset.hex }}
                            className="h-3.5 w-3.5 rounded-full border border-white/60 shrink-0"
                          />
                          <span>{preset.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              {/* 3. Judul & Deskripsi Khusus Preview Link */}
              <Card className="rounded-2xl">
                <CardContent className="p-5 space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <h2 className="text-sm font-semibold text-slate-900">Judul &amp; Deskripsi Link</h2>
                    <p className="text-[11px] text-slate-600">
                      Biarkan kosong kalau mau otomatis ikut nama dan info toko
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="tampilan-og-title">Judul Preview</Label>
                      <Input
                        id="tampilan-og-title"
                        type="text"
                        maxLength={160}
                        value={ogTitle}
                        onChange={(e) => setOgTitle(e.target.value)}
                        placeholder={`${businessName || "Nama Toko"} | Menu & Pesan Online`}
                      />
                      <p className="text-[11px] text-slate-500">
                        Usahakan di bawah 60 karakter biar nggak terpotong di WhatsApp
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="tampilan-og-desc">Deskripsi Preview</Label>
                      <textarea
                        id="tampilan-og-desc"
                        rows={3}
                        maxLength={500}
                        value={ogDescription}
                        onChange={(e) => setOgDescription(e.target.value)}
                        placeholder={
                          storeDescription ||
                          "Pesan menu favorit online tanpa antre, bayar praktis lewat QRIS"
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:border-slate-800 focus:outline-none resize-none"
                      />
                      <p className="text-[11px] text-slate-500">
                        Usahakan di bawah 150 karakter
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Right: Live WhatsApp Share Card Preview (5 cols) */}
            <div className="lg:col-span-5 sticky top-6 space-y-4">
              <Card className="rounded-2xl overflow-hidden border-slate-200">
                <div className="bg-emerald-800 px-4 py-2.5 text-white flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Share2 className="h-4 w-4" />
                    <span className="text-xs font-semibold">Simulasi di WhatsApp</span>
                  </div>
                  <span className="text-[10px] text-emerald-100 font-mono tabular-nums">1200 × 630</span>
                </div>

                {/* Chat canvas */}
                <div className="bg-[#efeae2] p-4 space-y-3">
                  <div className="ml-auto max-w-[340px] rounded-2xl rounded-tr-sm bg-[#d9fdd3] p-1.5 shadow-xs border border-emerald-200/80">
                    {/* Link preview inner card */}
                    <div className="overflow-hidden rounded-xl bg-white/95 border border-black/5">
                      {/* 1200x630 OG visual */}
                      <div className="aspect-[1200/630] w-full overflow-hidden relative">
                        {currentDisplayOgImage ? (
                          <img
                            src={currentDisplayOgImage}
                            alt="Preview OG Custom"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div
                            style={{
                              backgroundColor: ogPalette.bgDark,
                              backgroundImage: `linear-gradient(135deg, ${ogPalette.bgMid} 0%, ${ogPalette.bgDark} 68%)`,
                            }}
                            className="h-full w-full p-3.5 text-white flex items-center justify-between gap-3 relative"
                          >
                            <div
                              style={{ backgroundColor: ogPalette.accent }}
                              className="absolute top-0 left-0 right-0 h-1.5"
                            />
                            <div className="flex flex-col justify-between min-w-0 flex-1 h-full pt-1">
                              <div>
                                <span
                                  style={{ backgroundColor: ogPalette.accent }}
                                  className="inline-block rounded-full px-2 py-0.5 text-[7px] font-semibold text-white"
                                >
                                  Toko Online Resmi
                                </span>
                                <p className="text-[8px] text-white/80 truncate mt-1">
                                  {storeHours || "Buka Setiap Hari"}
                                </p>
                              </div>

                              <div className="space-y-0.5 my-1">
                                <p className="text-sm font-semibold leading-tight truncate">
                                  {businessName || "Nama Toko"}
                                </p>
                                <p className="text-[9px] text-white/85 line-clamp-2 leading-snug">
                                  {resolvedOgDesc}
                                </p>
                              </div>

                              <div className="flex items-center gap-1 pt-1 border-t border-white/15">
                                <span
                                  style={{ backgroundColor: ogPalette.chipBg }}
                                  className="rounded px-1.5 py-0.5 text-[7px] font-semibold"
                                >
                                  Menu Online
                                </span>
                                <span
                                  style={{ backgroundColor: ogPalette.accent }}
                                  className="rounded px-1.5 py-0.5 text-[7px] font-semibold"
                                >
                                  Bayar QRIS
                                </span>
                              </div>
                            </div>

                            <div className="shrink-0 flex items-center justify-center">
                              {currentDisplayLogo ? (
                                <div
                                  style={{ borderColor: ogPalette.accent }}
                                  className="h-24 w-24 rounded-2xl overflow-hidden border-2 bg-white shadow-sm"
                                >
                                  <img
                                    src={currentDisplayLogo}
                                    alt={businessName || "Logo Toko"}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              ) : (
                                <div
                                  style={{ backgroundColor: ogPalette.accent }}
                                  className="h-24 w-24 rounded-2xl border-2 border-white/25 flex items-center justify-center font-semibold text-3xl text-white"
                                >
                                  {(businessName || "M").charAt(0).toUpperCase()}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* WhatsApp title + description */}
                      <div className="p-2.5 space-y-0.5 bg-slate-50/90">
                        <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                          {resolvedOgTitle}
                        </p>
                        <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                          {resolvedOgDesc}
                        </p>
                        <p className="text-[10px] text-slate-500 font-mono truncate pt-0.5">
                          /store/{businessSlug}
                        </p>
                      </div>
                    </div>

                    {/* Sent message URL */}
                    <div className="px-1.5 pt-1.5 pb-0.5 flex items-end justify-between gap-2">
                      <span className="text-[11px] text-blue-700 underline break-all leading-snug">
                        {publicStoreUrl}
                      </span>
                      <span className="text-[9px] tabular-nums text-slate-500 shrink-0">21:15</span>
                    </div>
                  </div>
                </div>

                <CardContent className="p-4 bg-white space-y-2.5 border-t border-slate-100">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCopyStoreLink}
                      className="flex-1"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Salin Link Toko</span>
                    </Button>
                    <Button asChild size="sm" variant="outline" className="flex-1">
                      <a
                        href={`/api/og/store/${businessSlug}?accent=${encodeURIComponent(accentColor)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Lihat PNG Asli</span>
                      </a>
                    </Button>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Klik <strong>Simpan Tampilan</strong> di kanan atas setelah ganti warna, teks, atau gambar biar langsung aktif saat link dibagikan.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        ) : (
        /* TAB 1: 2-Column Layout: Left Controls, Right Live Phone Mockup */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Configuration Sections (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            {/* 1. UPLOAD LOGO TOKO */}
            <Card className="rounded-2xl">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-600">
                      <ImageIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">Logo Toko</h2>
                      <p className="text-[11px] text-slate-600">
                        Muncul di header menu QR pelanggan dan struk kasir
                      </p>
                    </div>
                  </div>
                  {currentDisplayLogo && (
                    <Badge variant="success" className="rounded-full text-[10px]">
                      Logo Terpasang
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-4">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center group">
                    {currentDisplayLogo ? (
                      <img
                        src={currentDisplayLogo}
                        alt="Logo Toko"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        style={{ backgroundColor: accentColor }}
                        className="flex h-full w-full items-center justify-center font-semibold text-2xl text-white"
                      >
                        {(businessName || "M").charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 flex-1">
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileSelect}
                      accept="image/png,image/jpeg,image/jpg"
                      className="hidden"
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5 text-slate-600" />
                        <span>Pilih Foto Logo</span>
                      </Button>
                      {logoPreview && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setLogoPreview(null);
                            setLogoFile(null);
                          }}
                          className="text-slate-600 hover:text-red-600"
                        >
                          Batal
                        </Button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Format PNG atau JPG, rasio 1:1 (kotak), maks. 5 MB
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 1.5. BANNER PROMO HALAMAN TOKO */}
            <Card className="rounded-2xl">
              <CardContent className="p-5 space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="text-sm font-semibold text-slate-900">Banner Promo</h2>
                  <p className="text-[11px] text-slate-600">
                    Tampil di bagian atas menu online &amp; QR meja (rasio 16:5, maks. 5 MB)
                  </p>
                </div>

                {currentDisplayBanner ? (
                  <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 aspect-[16/5]">
                    <img
                      src={currentDisplayBanner}
                      alt="Pratinjau Banner Promo"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-6 text-center text-xs text-slate-500">
                    Belum ada banner promo terpasang
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleBannerSelect}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingBanner}
                    onClick={() => bannerInputRef.current?.click()}
                  >
                    {uploadingBanner ? "Mengunggah..." : currentDisplayBanner ? "Ganti Banner" : "Upload Banner"}
                  </Button>
                  {currentDisplayBanner && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-700 hover:text-red-800 hover:bg-red-50"
                      onClick={() => {
                        setBannerUrl("");
                        setBannerPreview(null);
                        setBannerFile(null);
                      }}
                    >
                      Hapus Banner
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* 2. PILIHAN WARNA AKSEN BRANDING */}
            <Card className="rounded-2xl">
              <CardContent className="p-5 space-y-4">
                <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-600">
                      <Palette className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">Warna Aksen</h2>
                      <p className="text-[11px] text-slate-600">
                        Dipakai buat tombol, badge meja, kategori aktif, dan harga menu
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      style={{ backgroundColor: accentColor }}
                      className="h-5 w-5 rounded-full border border-white ring-1 ring-slate-200"
                    />
                    <span className="font-mono text-xs font-semibold text-slate-700">{accentColor}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {ACCENT_PRESETS.map((p) => {
                    const isSelected = accentColor.toLowerCase() === p.hex.toLowerCase();
                    return (
                      <button
                        key={p.hex}
                        type="button"
                        onClick={() => setAccentColor(p.hex)}
                        className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? "border-slate-900 bg-slate-50 ring-2 ring-slate-900/10"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                        }`}
                      >
                        <div
                          style={{ backgroundColor: p.hex }}
                          className="h-6 w-6 rounded-lg shrink-0 flex items-center justify-center text-white"
                        >
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold text-slate-900 truncate">
                            {p.name}
                          </span>
                          <span className="block text-[10px] text-slate-500 font-mono truncate">
                            {p.hex}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 flex items-center gap-3">
                  <Label htmlFor="tampilan-color-hex" className="mb-0">
                    Warna Kustom
                  </Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Pemilih warna aksen"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="h-8 w-10 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                    />
                    <Input
                      id="tampilan-color-hex"
                      type="text"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      placeholder="#dc2626"
                      className="w-28 h-8 font-mono uppercase"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 3. PILIHAN TATA LETAK MENU (GRID VS LIST) */}
            <Card className="rounded-2xl">
              <CardContent className="p-5 space-y-4">
                <div className="border-b border-slate-100 pb-3 flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600">
                    <LayoutGrid className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Tata Letak Menu</h2>
                    <p className="text-[11px] text-slate-600">
                      Pilih tampilan katalog produk di HP pelanggan
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setStoreLayout("grid")}
                    className={`cursor-pointer rounded-xl border p-4 text-left transition-colors ${
                      storeLayout === "grid"
                        ? "border-red-600 bg-red-50/40 ring-2 ring-red-600/10"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <LayoutGrid className="h-5 w-5 text-red-600" />
                        <span className="text-xs font-semibold text-slate-900">Grid (2 Kolom)</span>
                      </div>
                      {storeLayout === "grid" && (
                        <span className="rounded-full bg-red-600 p-0.5 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Dua kolom dengan foto besar. Pas buat kafe, resto, bakery, dan kedai kopi
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStoreLayout("list")}
                    className={`cursor-pointer rounded-xl border p-4 text-left transition-colors ${
                      storeLayout === "list"
                        ? "border-red-600 bg-red-50/40 ring-2 ring-red-600/10"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <List className="h-5 w-5 text-red-600" />
                        <span className="text-xs font-semibold text-slate-900">List (1 Kolom)</span>
                      </div>
                      {storeLayout === "list" && (
                        <span className="rounded-full bg-red-600 p-0.5 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Satu kolom ke bawah dengan deskripsi lebih lengkap. Pas buat menu cepat saji
                    </p>
                  </button>
                </div>
              </CardContent>
            </Card>

            {/* 4. INFORMASI DAN JAM OPERASIONAL */}
            <Card className="rounded-2xl">
              <CardContent className="p-5 space-y-4">
                <div className="border-b border-slate-100 pb-3 flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
                    <Store className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Info Toko &amp; Kontak</h2>
                    <p className="text-[11px] text-slate-600">
                      Tampil di halaman menu online pelanggan
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="tampilan-biz-name">Nama Toko / Brand</Label>
                    <Input
                      id="tampilan-biz-name"
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Misal: Kopi Kono"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="tampilan-hours">Jam Buka</Label>
                      <div className="relative">
                        <Clock className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                        <Input
                          id="tampilan-hours"
                          type="text"
                          value={storeHours}
                          onChange={(e) => setStoreHours(e.target.value)}
                          placeholder="08:00 - 22:00 WIB"
                          className="pl-8"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="tampilan-wa">WhatsApp Toko</Label>
                      <div className="relative">
                        <MessageSquare className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                        <Input
                          id="tampilan-wa"
                          type="text"
                          value={storeWhatsapp}
                          onChange={(e) => setStoreWhatsapp(e.target.value)}
                          placeholder="081234567890"
                          className="pl-8"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="tampilan-desc">Deskripsi Singkat</Label>
                    <div className="relative">
                      <FileText className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                      <textarea
                        id="tampilan-desc"
                        rows={2}
                        value={storeDescription}
                        onChange={(e) => setStoreDescription(e.target.value)}
                        placeholder="Espresso bar, manual brew & artisan bakery dengan bahan segar setiap hari"
                        className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:border-red-500 focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* RIGHT: Live Interactive Phone Mockup (5 cols) */}
          <div className="lg:col-span-5 sticky top-6">
            <div className="rounded-3xl border border-slate-800 bg-slate-900 p-3 shadow-2xl">
              {/* Phone Status Notch */}
              <div className="mb-2 flex items-center justify-between px-3 text-[10px] text-slate-400">
                <span className="font-mono tabular-nums">19:30</span>
                <div className="h-3 w-16 rounded-full bg-slate-800 flex items-center justify-center">
                  <div className="h-1.5 w-1.5 rounded-full bg-slate-600"></div>
                </div>
                <span className="tabular-nums">4G · 98%</span>
              </div>

              {/* Smartphone Inner Screen */}
              <div className="rounded-2xl bg-white overflow-hidden shadow-inner flex flex-col min-h-[520px] max-h-[540px]">
                {/* 1. Header Mockup */}
                <div className="bg-white/95 backdrop-blur-xs border-b border-slate-100 px-3 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="relative h-8 w-8 rounded-lg overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0">
                      {currentDisplayLogo ? (
                        <img
                          src={currentDisplayLogo}
                          alt="Logo Preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          style={{ backgroundColor: accentColor }}
                          className="flex h-full w-full items-center justify-center font-semibold text-xs text-white"
                        >
                          {(businessName || "M").charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 leading-tight">
                        {businessName || "MITRA Resto"}
                      </h4>
                      <span
                        style={{ color: accentColor }}
                        className="text-[10px] font-semibold"
                      >
                        Meja 01
                      </span>
                    </div>
                  </div>

                  <span
                    style={{ backgroundColor: `${accentColor}15`, color: accentColor }}
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums"
                  >
                    Member 100p
                  </span>
                </div>

                {/* 2. Banner & Hours */}
                {currentDisplayBanner && (
                  <div className="px-3 pt-2.5 bg-white">
                    <div className="overflow-hidden rounded-xl border border-slate-200 aspect-[16/6]">
                      <img
                        src={currentDisplayBanner}
                        alt="Banner Promo"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                )}
                <div className="p-3 bg-slate-50 border-b border-slate-100 space-y-1">
                  <p className="text-[10px] font-semibold text-slate-800">
                    {storeHours || "08:00 - 22:00 WIB"}
                  </p>
                  <p className="text-[9px] text-slate-600 line-clamp-1">
                    {storeDescription || "Pesan menu favorit langsung dari meja kamu"}
                  </p>
                </div>

                {/* 3. Category Pills Mockup */}
                <div className="px-3 py-2 flex gap-1.5 border-b border-slate-100 overflow-hidden">
                  <span
                    style={{ backgroundColor: accentColor }}
                    className="rounded-lg px-2.5 py-1 text-[10px] font-semibold text-white shadow-2xs"
                  >
                    Semua
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                    Minuman
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                    Makanan
                  </span>
                </div>

                {/* 4. Products Preview (Dynamic based on storeLayout) */}
                <div className="flex-1 p-3 overflow-y-auto space-y-2 bg-slate-50/50">
                  {storeLayout === "grid" ? (
                    /* 2-Column Grid Preview */
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { name: "Kopi Susu Aren", price: 22000, cat: "Coffee" },
                        { name: "Americano Ice", price: 18000, cat: "Coffee" },
                        { name: "Croissant Butter", price: 25000, cat: "Pastry" },
                        { name: "Matcha Latte", price: 24000, cat: "Tea" },
                      ].map((item, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-white p-2 shadow-2xs flex flex-col justify-between"
                        >
                          <div className="h-16 rounded-lg bg-slate-100 mb-1.5 flex items-center justify-center text-slate-400">
                            <Coffee className="h-6 w-6" />
                          </div>
                          <div>
                            <span className="text-[8px] font-medium text-slate-500">
                              {item.cat}
                            </span>
                            <h5 className="text-[10px] font-semibold text-slate-900 truncate">
                              {item.name}
                            </h5>
                          </div>
                          <div className="mt-1 flex items-center justify-between pt-1 border-t border-slate-100">
                            <span
                              style={{ color: accentColor }}
                              className="font-mono tabular-nums text-[10px] font-semibold"
                            >
                              {formatIDR(item.price)}
                            </span>
                            <span
                              style={{ backgroundColor: `${accentColor}15`, color: accentColor }}
                              className="rounded-md p-1"
                            >
                              <Plus className="h-2.5 w-2.5" />
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    /* 1-Column List Preview */
                    <div className="space-y-2">
                      {[
                        { name: "Kopi Susu Aren", price: 22000, cat: "Coffee", desc: "Espresso robusta dengan gula aren asli" },
                        { name: "Americano Ice", price: 18000, cat: "Coffee", desc: "Double shot espresso dingin segar" },
                        { name: "Croissant Butter", price: 25000, cat: "Pastry", desc: "Fresh baked artisan butter pastry" },
                      ].map((item, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs flex items-center justify-between gap-2"
                        >
                          <div className="h-12 w-12 rounded-lg bg-slate-100 shrink-0 flex items-center justify-center text-slate-400">
                            <Coffee className="h-5 w-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="text-[8px] font-medium text-slate-500">
                              {item.cat}
                            </span>
                            <h5 className="text-[10px] font-semibold text-slate-900 truncate">
                              {item.name}
                            </h5>
                            <p className="text-[9px] text-slate-600 truncate">{item.desc}</p>
                            <span
                              style={{ color: accentColor }}
                              className="font-mono tabular-nums text-[10px] font-semibold block mt-0.5"
                            >
                              {formatIDR(item.price)}
                            </span>
                          </div>
                          <span
                            style={{ backgroundColor: `${accentColor}15`, color: accentColor }}
                            className="rounded-lg p-1.5 shrink-0"
                          >
                            <Plus className="h-3 w-3" />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5. Floating Cart Mockup */}
                <div className="p-2.5 border-t border-slate-100 bg-white">
                  <div
                    style={{ backgroundColor: accentColor }}
                    className="rounded-xl p-2 text-white flex items-center justify-between shadow-xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-white/20 px-1 text-[10px] font-semibold tabular-nums">1</span>
                      <span className="text-[10px] font-semibold">Lihat Pesanan</span>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] font-semibold">Rp 22.000</span>
                  </div>
                </div>
              </div>

              {/* Mockup Caption */}
              <div className="mt-2 text-center text-[11px] text-slate-400 flex items-center justify-center gap-1">
                <Smartphone className="h-3 w-3" />
                <span>Pratinjau Layar Pelanggan</span>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
