"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { midtransService, MidtransStatus } from "@/services/midtrans.service";
import { authService } from "@/services/auth.service";
import { branchService, RealBranch } from "@/services/branch.service";
import { extractAuthError } from "@/lib/password-validation";
import {
  whatsappService,
  WAConfig,
  WAStatusResponse,
} from "@/services/whatsapp.service";
import {
  deliveryService,
  BiteshipStatus,
} from "@/services/delivery.service";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Settings,
  CreditCard,
  Smartphone,
  CheckCircle2,
  RefreshCw,
  QrCode,
  Send,
  ExternalLink,
  Truck,
  MapPin,
} from "lucide-react";

const BITESHIP_COURIER_CHOICES = [
  { code: "gojek", label: "GoSend (Gojek Instant / Same Day)", logo: "/couriers/gojek.png" },
  { code: "grab", label: "GrabExpress (Grab Instant / Same Day)", logo: "/couriers/grab.png" },
];

export default function PosIntegrasiPage() {
  // Midtrans State
  const [gwStatus, setGwStatus] = useState<MidtransStatus | null>(null);
  const [midtransLoading, setMidtransLoading] = useState(false);
  const [midtransForm, setMidtransForm] = useState({
    client_key: "",
    server_key: "",
    merchant_id: "",
    environment: "SANDBOX" as "SANDBOX" | "PRODUCTION",
  });

  // WAHA WhatsApp State
  const [wahaStatus, setWahaStatus] = useState<WAStatusResponse | null>(null);
  const [wahaConfig, setWahaConfig] = useState<WAConfig | null>(null);
  const [wahaQr, setWahaQr] = useState<string | null>(null);
  const [wahaMessage, setWahaMessage] = useState<string>("Menghubungkan ke layanan WhatsApp...");
  const [wahaAutoReply, setWahaAutoReply] = useState(true);
  const [wahaLoading, setWahaLoading] = useState(false);

  // Owner WhatsApp Whitelist State
  const [ownerPhone, setOwnerPhone] = useState("");
  const [savingOwnerPhone, setSavingOwnerPhone] = useState(false);

  // Test Message State
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("Halo, ini pesan tes dari MITRA POS.");
  const [sendingTest, setSendingTest] = useState(false);

  // Biteship Delivery State
  const [biteshipStatus, setBiteshipStatus] = useState<BiteshipStatus | null>(null);
  const [biteshipLoading, setBiteshipLoading] = useState(false);
  const [biteshipApiKey, setBiteshipApiKey] = useState("");
  const [selectedCouriers, setSelectedCouriers] = useState<string[]>(["gojek", "grab"]);
  const [branches, setBranches] = useState<RealBranch[]>([]);

  const loadBiteship = async () => {
    try {
      setBiteshipLoading(true);
      const [st, branchList] = await Promise.all([
        deliveryService.getBiteshipStatus(),
        branchService.listBranches().catch(() => [] as RealBranch[]),
      ]);
      setBiteshipStatus(st);
      setBranches(branchList);
      if (st.api_key_masked) setBiteshipApiKey(st.api_key_masked);
      if (st.enabled_couriers) {
        const filtered = st.enabled_couriers
          .split(",")
          .map((c) => c.trim())
          .filter((c) => c === "gojek" || c === "grab");
        setSelectedCouriers(filtered.length > 0 ? filtered : ["gojek", "grab"]);
      }
    } catch {
      // silent
    } finally {
      setBiteshipLoading(false);
    }
  };

  const handleConnectBiteship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!biteshipApiKey.trim() && !biteshipStatus?.is_connected) {
      return toast.error("Isi API Key Biteship dulu ya");
    }
    try {
      setBiteshipLoading(true);
      const st = await deliveryService.connectBiteship({
        api_key: biteshipApiKey.trim() || undefined,
        enabled_couriers: selectedCouriers.join(",") || "gojek,grab",
        is_enabled: true,
      });
      setBiteshipStatus(st);
      if (st.api_key_masked) setBiteshipApiKey(st.api_key_masked);
      toast.success("Kurir Biteship disimpan dan aktif");
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menyimpan pengaturan Biteship"));
    } finally {
      setBiteshipLoading(false);
    }
  };

  const handleDisconnectBiteship = async () => {
    if (!confirm("Nonaktifkan kurir Biteship buat toko ini?")) return;
    try {
      setBiteshipLoading(true);
      await deliveryService.disconnectBiteship();
      setBiteshipStatus({ is_connected: false, is_enabled: false });
      setBiteshipApiKey("");
      toast.info("Kurir Biteship dinonaktifkan");
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menonaktifkan Biteship"));
    } finally {
      setBiteshipLoading(false);
    }
  };

  // Load Midtrans
  const loadMidtrans = async () => {
    try {
      setMidtransLoading(true);
      const st = await midtransService.getStatus();
      setGwStatus(st);
      if (st.client_key_masked) {
        setMidtransForm((prev) => ({
          ...prev,
          client_key: st.client_key_masked || "",
          merchant_id: st.merchant_id || "",
          environment: st.environment || "SANDBOX",
        }));
      }
    } catch {
      // silent
    } finally {
      setMidtransLoading(false);
    }
  };

  // Load WAHA WhatsApp
  const loadWahaIntegration = async () => {
    try {
      setWahaLoading(true);
      const [cfg, st, me] = await Promise.allSettled([
        whatsappService.getConfig(),
        whatsappService.checkStatus(),
        authService.getMe(),
      ]);

      if (me.status === "fulfilled" && me.value?.phone_number) {
        setOwnerPhone(me.value.phone_number);
      }

      if (cfg.status === "fulfilled" && cfg.value) {
        setWahaConfig(cfg.value);
        setWahaAutoReply(cfg.value.auto_reply ?? true);
      }

      if (st.status === "fulfilled" && st.value) {
        setWahaStatus(st.value);
        if (st.value.message) {
          setWahaMessage(st.value.message);
        }
        if (st.value.status !== "CONNECTED") {
          try {
            const qrRes = await whatsappService.getQRCode();
            setWahaQr(qrRes.qr || qrRes.qr_code || null);
            if (qrRes.status === "CONNECTED") {
              const refreshed = await whatsappService.checkStatus();
              setWahaStatus(refreshed);
            } else if (qrRes.message) {
              setWahaMessage(qrRes.message);
            }
          } catch (qrErr: any) {
            setWahaQr(null);
            setWahaMessage(extractAuthError(qrErr, "Gagal menghubungi layanan WhatsApp"));
          }
        } else {
          setWahaQr(null);
        }
      } else if (st.status === "rejected") {
        setWahaMessage(extractAuthError(st.reason, "Belum bisa cek status WhatsApp"));
      }
    } catch {
      // silent
    } finally {
      setWahaLoading(false);
    }
  };

  useEffect(() => {
    loadMidtrans();
    loadWahaIntegration();
    loadBiteship();
  }, []);

  // Connect Midtrans
  const handleConnectMidtrans = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!midtransForm.server_key || !midtransForm.client_key) {
      return toast.error("Isi Server Key dan Client Key dulu ya");
    }

    try {
      setMidtransLoading(true);
      const res = await midtransService.connect(midtransForm);
      setGwStatus(res);
      toast.success("Midtrans tersimpan dan terhubung");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal menyambungkan Midtrans");
    } finally {
      setMidtransLoading(false);
    }
  };

  // Disconnect Midtrans
  const handleDisconnectMidtrans = async () => {
    if (!confirm("Putuskan sambungan Midtrans toko ini?")) return;
    try {
      await midtransService.disconnect();
      setGwStatus({ is_connected: false });
      setMidtransForm({
        client_key: "",
        server_key: "",
        merchant_id: "",
        environment: "SANDBOX",
      });
      toast.info("Sambungan Midtrans diputus");
    } catch (err: any) {
      toast.error("Gagal memutus Midtrans");
    }
  };

  // Update WAHA auto-reply setting
  const handleToggleAutoReply = async (checked: boolean) => {
    setWahaAutoReply(checked);
    try {
      await whatsappService.updateConfig({ auto_reply: checked });
      toast.success("Pengaturan struk WhatsApp disimpan");
    } catch {
      toast.error("Gagal menyimpan pengaturan WhatsApp");
    }
  };

  // Test send WhatsApp message
  const handleSendTestMessage = async () => {
    if (!testPhone.trim()) {
      return toast.error("Tulis nomor WhatsApp tujuan dulu ya");
    }

    try {
      setSendingTest(true);
      await whatsappService.sendMessage({
        phone: testPhone.trim(),
        message: testMessage.trim(),
      });
      toast.success("Pesan tes terkirim ke WhatsApp");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal kirim pesan WhatsApp. Cek apakah perangkat sudah tersambung");
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2">
          <Settings className="h-6 w-6 text-red-600" />
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Pembayaran, WhatsApp &amp; Kurir
          </h1>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Sambungkan QRIS/transfer bank, WhatsApp bisnis, dan kurir pesan antar GoSend/GrabExpress
        </p>
      </div>

      {/* 1. MIDTRANS INTEGRATION CARD */}
      <Card className="rounded-2xl">
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-100 shrink-0">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Pembayaran Digital (Midtrans)
                </h2>
                <p className="text-xs text-slate-600">
                  Terima QRIS, GoPay, ShopeePay, dan Virtual Account langsung ke rekening toko
                </p>
              </div>
            </div>

            <Badge
              variant={gwStatus?.is_connected ? "success" : "secondary"}
              className="gap-1.5 rounded-full px-3 py-1"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  gwStatus?.is_connected ? "bg-emerald-600" : "bg-slate-400"
                }`}
              />
              {gwStatus?.is_connected ? "Terhubung" : "Belum Terhubung"}
            </Badge>
          </div>

          <form onSubmit={handleConnectMidtrans} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="mid-client-key">Client Key</Label>
                <Input
                  id="mid-client-key"
                  type="text"
                  placeholder="SB-Mid-client-..."
                  value={midtransForm.client_key}
                  onChange={(e) =>
                    setMidtransForm({ ...midtransForm, client_key: e.target.value })
                  }
                />
                <span className="block text-[11px] text-slate-500">
                  Diambil dari Dashboard Midtrans &gt; Access Keys
                </span>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mid-server-key">Server Key</Label>
                <Input
                  id="mid-server-key"
                  type="password"
                  placeholder="SB-Mid-server-..."
                  value={midtransForm.server_key}
                  onChange={(e) =>
                    setMidtransForm({ ...midtransForm, server_key: e.target.value })
                  }
                />
                <span className="block text-[11px] text-slate-500">
                  Kunci rahasia buat verifikasi pembayaran
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="mid-merchant-id">Merchant ID</Label>
                <Input
                  id="mid-merchant-id"
                  type="text"
                  placeholder="G12345678"
                  value={midtransForm.merchant_id}
                  onChange={(e) =>
                    setMidtransForm({ ...midtransForm, merchant_id: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mid-env">Mode</Label>
                <select
                  id="mid-env"
                  value={midtransForm.environment}
                  onChange={(e: any) =>
                    setMidtransForm({ ...midtransForm, environment: e.target.value })
                  }
                  className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
                >
                  <option value="SANDBOX">Sandbox (Uji Coba)</option>
                  <option value="PRODUCTION">Production (Live)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                <Button type="submit" disabled={midtransLoading}>
                  {midtransLoading ? "Menyimpan..." : "Simpan & Hubungkan"}
                </Button>
                {gwStatus?.is_connected && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDisconnectMidtrans}
                  >
                    Putuskan
                  </Button>
                )}
              </div>

              <a
                href="https://dashboard.midtrans.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-red-600"
              >
                <span>Dashboard Midtrans</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 2. WAHA WHATSAPP INTEGRATION CARD */}
      <Card className="rounded-2xl">
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  WhatsApp Bisnis Toko
                </h2>
                <p className="text-xs text-slate-600">
                  Kirim struk belanja, link lacak kurir, dan pakai asisten AI lewat nomor WhatsApp toko
                </p>
              </div>
            </div>

            <Badge
              variant={wahaStatus?.status === "CONNECTED" ? "success" : "warning"}
              className="gap-1.5 rounded-full px-3 py-1"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  wahaStatus?.status === "CONNECTED" ? "bg-emerald-600" : "bg-amber-600"
                }`}
              />
              {wahaStatus?.status === "CONNECTED" ? "Terhubung" : "Scan QR"}
            </Badge>
          </div>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <h3 className="text-xs font-semibold text-slate-900 mb-1.5">
                  Cara menyambungkan WhatsApp
                </h3>
                <ol className="list-decimal list-inside text-xs text-slate-700 space-y-1">
                  <li>Buka WhatsApp di HP toko</li>
                  <li>
                    Masuk ke Menu titik tiga (Android) atau Pengaturan (iOS) &gt;{" "}
                    <strong>Perangkat Tertaut</strong>
                  </li>
                  <li>
                    Ketuk <strong>Tautkan Perangkat</strong>, lalu arahkan kamera ke kode QR di samping
                  </li>
                </ol>
              </div>

              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  id="autoReplyToggle"
                  checked={wahaAutoReply}
                  onChange={(e) => handleToggleAutoReply(e.target.checked)}
                  className="rounded border-slate-300 text-red-600 focus:ring-red-500 h-4 w-4 cursor-pointer"
                />
                <label
                  htmlFor="autoReplyToggle"
                  className="text-xs font-medium text-slate-800 cursor-pointer"
                >
                  Kirim struk otomatis ke WhatsApp pelanggan setelah lunas
                </label>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Button
                  variant="success"
                  onClick={loadWahaIntegration}
                  disabled={wahaLoading}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${wahaLoading ? "animate-spin" : ""}`} />
                  <span>Muat Ulang QR</span>
                </Button>
                <Button
                  variant="outline"
                  onClick={async () => {
                    await whatsappService.disconnect();
                    await loadWahaIntegration();
                    toast.info("Sesi WhatsApp diputus");
                  }}
                >
                  Putus Sesi
                </Button>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center p-6 border border-dashed border-slate-300 rounded-2xl bg-slate-50/70 min-h-[240px]">
              {wahaStatus?.status === "CONNECTED" ? (
                <div className="text-center space-y-2">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    WhatsApp Bisnis Aktif
                  </h3>
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    {wahaStatus.phone_number || "Nomor terhubung"}
                  </p>
                  <p className="text-[11px] text-emerald-800 font-medium">
                    Siap kirim struk belanja ke pelanggan
                  </p>
                </div>
              ) : wahaQr ? (
                <div className="text-center">
                  <div className="p-2 bg-white rounded-xl shadow-xs inline-block border border-slate-200">
                    <img
                      src={wahaQr}
                      alt="WAHA QR Code"
                      className="h-44 w-44 object-contain rounded-lg"
                    />
                  </div>
                  <span className="block mt-2 text-[11px] font-medium text-slate-600">
                    Scan pakai kamera WhatsApp di HP kamu
                  </span>
                </div>
              ) : (
                <div className="text-center text-slate-600 space-y-2 max-w-xs">
                  <QrCode className="h-12 w-12 mx-auto text-slate-400" />
                  <p className="text-xs font-medium">
                    {wahaMessage}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-800 mb-1">
              Nomor WhatsApp Owner (Akses AI)
            </h3>
            <p className="text-[11px] text-slate-600 mb-3">
              Cuma nomor HP Owner/Admin di sini yang bisa chat Asisten AI lewat WhatsApp. Nomor pelanggan diabaikan otomatis
            </p>
            <div className="flex flex-col sm:flex-row items-center gap-2">
              <Input
                type="tel"
                placeholder="Misal: 081234567890"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                className="w-full sm:w-64 font-mono tabular-nums"
              />
              <Button
                type="button"
                variant="outline"
                disabled={savingOwnerPhone}
                onClick={async () => {
                  const digits = ownerPhone.replace(/\D/g, "");
                  if (digits.length < 8) {
                    return toast.error("Tulis nomor WhatsApp yang valid (minimal 8 angka)");
                  }
                  try {
                    setSavingOwnerPhone(true);
                    const updated = await authService.updateProfile({ phone_number: digits });
                    setOwnerPhone(updated.phone_number || digits);
                    toast.success("Nomor WhatsApp Owner disimpan");
                  } catch (err: any) {
                    toast.error(extractAuthError(err, "Gagal menyimpan nomor Owner"));
                  } finally {
                    setSavingOwnerPhone(false);
                  }
                }}
                className="w-full sm:w-auto"
              >
                {savingOwnerPhone ? "Menyimpan..." : "Simpan Nomor"}
              </Button>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-800 mb-2">
              Tes Kirim Pesan WhatsApp
            </h3>
            <div className="flex flex-col sm:flex-row items-center gap-2">
              <Input
                type="text"
                placeholder="Misal: 081234567890"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                className="w-full sm:w-52 font-mono tabular-nums"
              />
              <Input
                type="text"
                placeholder="Tulis pesan tes"
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full sm:flex-1"
              />
              <Button
                variant="success"
                onClick={handleSendTestMessage}
                disabled={sendingTest}
                className="w-full sm:w-auto"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sendingTest ? "Mengirim..." : "Kirim Tes"}</span>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECTION 3: BITESHIP COURIER / DELIVERY INTEGRATION */}
      <Card className="rounded-2xl">
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shrink-0">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Kurir Pesan Antar (GoSend &amp; GrabExpress)
                  </h2>
                  {biteshipStatus?.is_connected ? (
                    <Badge variant="success" className="text-[10px]">
                      Aktif ({biteshipStatus.environment || "SANDBOX"})
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">
                      Belum Terhubung
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Aktifkan pesan antar dengan cek ongkir otomatis dan panggil driver langsung dari POS
                </p>
              </div>
            </div>

            <a
              href="https://dashboard.biteship.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-red-600"
            >
              <span>Dashboard Biteship</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <form onSubmit={handleConnectBiteship} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="biteship-api-key">API Key Biteship (Test atau Live)</Label>
              <Input
                id="biteship-api-key"
                type="text"
                placeholder="biteship_test.eyJ... atau biteship_live.eyJ..."
                value={biteshipApiKey}
                onChange={(e) => setBiteshipApiKey(e.target.value)}
              />
              <p className="text-[11px] text-slate-500">
                Tersimpan aman. Pakai awalan biteship_test. kalau mau coba dulu tanpa saldo
              </p>
            </div>

            {/* Per-Branch Pickup Pin Status Summary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Titik Jemput Kurir per Cabang
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Alamat, nomor HP, dan pin peta diatur di menu Cabang biar driver jemput di lokasi yang tepat
                  </p>
                </div>
                <Button asChild type="button" size="sm" variant="outline" className="h-8 text-xs gap-1.5">
                  <Link href="/pos/cabang">
                    <MapPin className="h-3.5 w-3.5 text-red-600" />
                    <span>Atur Pin di Cabang</span>
                  </Link>
                </Button>
              </div>

              {branches.length > 0 && (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {branches.map((b) => {
                    const hasPin = b.latitude != null && b.longitude != null;
                    return (
                      <div key={b.id} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{b.name}</p>
                          <p className="text-[11px] text-slate-600 truncate">
                            {b.address || "Alamat belum diatur"}
                          </p>
                        </div>
                        {hasPin ? (
                          <Badge variant="success" className="text-[10px]">
                            Pin peta siap
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200">
                            Belum ada pin
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Couriers */}
            <div className="space-y-2">
              <Label>Kurir yang Diaktifkan</Label>
              <div className="flex flex-wrap gap-2.5">
                {BITESHIP_COURIER_CHOICES.map((c) => {
                  const checked = selectedCouriers.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() =>
                        setSelectedCouriers((prev) =>
                          prev.includes(c.code)
                            ? prev.filter((x) => x !== c.code)
                            : [...prev, c.code]
                        )
                      }
                      className={`inline-flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        checked
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      <span className="h-7 w-14 rounded-md bg-white border border-slate-200 flex items-center justify-center px-1.5 py-1 shrink-0 overflow-hidden">
                        <img
                          src={c.logo}
                          alt={c.label}
                          className="h-full w-full object-contain"
                        />
                      </span>
                      <span>{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button
                type="submit"
                disabled={biteshipLoading}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {biteshipLoading ? "Menyimpan..." : "Simpan & Aktifkan"}
              </Button>
              {biteshipStatus?.is_connected && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={biteshipLoading}
                  onClick={handleDisconnectBiteship}
                  className="text-red-700 border-red-200 hover:bg-red-50"
                >
                  Nonaktifkan Kurir
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
