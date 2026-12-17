"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  MapPin,
  Printer,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { SiteShell } from "@/components/landing/site-shell";
import {
  COURIER_LOGOS,
  FEATURE_CATALOG,
  PAYMENT_LOGOS,
} from "@/components/landing/site-data";

type KdsStatus = "Diterima" | "Sedang Disiapkan" | "Siap";

const NEXT_KDS: Record<KdsStatus, KdsStatus> = {
  Diterima: "Sedang Disiapkan",
  "Sedang Disiapkan": "Siap",
  Siap: "Diterima",
};

export default function FiturPage() {
  const [kdsStatus, setKdsStatus] = useState<KdsStatus>("Sedang Disiapkan");

  return (
    <SiteShell
      closingTitle="Coba semua fitur MITRA langsung di kedai kamu."
      closingDescription="Daftar akun usaha dalam beberapa menit untuk isi daftar menu, cetak QR meja, aktifkan GoSend & GrabExpress, dan sambungkan printer struk Bluetooth."
    >
      {/* HERO */}
      <section className="border-b border-slate-200 bg-white pt-12 pb-14 sm:pt-16 sm:pb-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold text-red-600">
              Rincian fitur MITRA
            </p>
            <h1
              className="mt-2 font-bold tracking-tight text-slate-900"
              style={{ fontSize: "clamp(2rem, 4vw, 3.1rem)", lineHeight: 1.08 }}
            >
              Satu aplikasi untuk kasir, dapur, pesan antar, stok, dan pembukuan.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              Semua bagian langsung terhubung otomatis. Kamu tidak perlu lagi catat ulang dari
              kertas bon ke buku kas atau hitung sisa stok manual tiap tutup toko.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-2">
            {FEATURE_CATALOG.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition-colors hover:border-red-600 hover:bg-red-50 hover:text-red-700"
              >
                {item.category}
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* MODULE 1: KASIR & PRINTER STRUK */}
      <section id="kasir-pos" className="border-b border-slate-200 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <p className="text-xs font-semibold text-red-600">
                {FEATURE_CATALOG[0].category}
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {FEATURE_CATALOG[0].title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {FEATURE_CATALOG[0].summary}
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
                {FEATURE_CATALOG[0].highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <span className="text-sm font-semibold text-slate-900">Layar Kasir · Laptop, Tablet &amp; HP</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white">
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Printer RPP02N
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    Tahan Wi-Fi Mati
                  </span>
                </div>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="font-bold text-slate-900">1. Langsung Cetak ke Printer Bluetooth RPP02N</p>
                  <p className="mt-1 text-slate-600">
                    Cukup sambungkan sekali lewat Bluetooth di Chrome atau Edge tanpa ribet pasang
                    driver. Setelah halaman di-refresh pun, printer langsung tersambung otomatis.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="font-bold text-slate-900">2. Tetap Bisa Jualan Saat Wi-Fi Putus</p>
                  <p className="mt-1 text-slate-600">
                    Daftar menu tetap muncul di kasir jadi transaksi tunai tidak terhenti.
                    Begitu internet nyala lagi, semua catatan penjualan langsung masuk ke laporan.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="font-bold text-slate-900">3. QRIS Langsung &amp; Struk via WhatsApp</p>
                  <p className="mt-1 text-slate-600">
                    Kasir bisa langsung tampilkan QRIS untuk dipindai pembeli, atau kirim struk
                    belanja ke WhatsApp pelanggan tanpa kertas.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MODULE 2: QR MEJA & PESAN ANTAR */}
      <section id="qr-delivery" className="border-b border-slate-200 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="order-2 space-y-4 lg:order-1 lg:col-span-6">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <span className="text-xs font-bold text-slate-900">Scan QR di Meja</span>
                  <span className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
                    Khusus Makan di Tempat · Meja 3
                  </span>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">
                  Pelanggan duduk di meja, arahkan kamera HP ke QR meja, pilih makanan atau minuman,
                  pakai voucher atau poin member, lalu bayar pakai QRIS. Beres tanpa antre di kasir.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-xs font-bold text-slate-900">Link Toko di Bio IG / WhatsApp</span>
                  <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                    Khusus Pesan Antar
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <MapPin className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span className="font-semibold text-slate-900">
                    Pelanggan bisa simpan alamat &amp; titik peta sekali saja
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {COURIER_LOGOS.map((c) => (
                    <div
                      key={c.name}
                      className="flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3"
                    >
                      <img src={c.src} alt={c.name} className="max-h-5 w-auto object-contain" />
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600">
                  Begitu pelanggan selesai bayar, driver GoSend atau GrabExpress langsung dipanggil
                  otomatis. Pelanggan terima struk WhatsApp berisi link buat lacak posisi driver
                  sampai pesanan tiba.
                </p>
              </div>
            </div>

            <div className="order-1 lg:order-2 lg:col-span-6">
              <p className="text-xs font-semibold text-red-600">
                {FEATURE_CATALOG[1].category}
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {FEATURE_CATALOG[1].title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {FEATURE_CATALOG[1].summary}
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
                {FEATURE_CATALOG[1].highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* MODULE 3: LAYAR PESANAN DAPUR (DARK BAND) */}
      <section id="kds" className="bg-slate-900 py-16 text-white sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <p className="text-xs font-semibold text-red-400">
                {FEATURE_CATALOG[2].category}
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {FEATURE_CATALOG[2].title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                {FEATURE_CATALOG[2].summary}
              </p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-200">
                {FEATURE_CATALOG[2].highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950 p-6 lg:col-span-6">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <p className="font-mono text-xs font-bold tabular-nums text-red-400">Pesanan #DF3214</p>
                  <p className="text-sm font-bold text-white">Meja 04 · Budi Santoso</p>
                </div>
                <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                  {kdsStatus}
                </span>
              </div>

              <ul className="mt-4 space-y-2.5 text-sm text-slate-200">
                <li className="flex justify-between">
                  <span>2x Es Kopi Susu Gula Aren</span>
                  <span className="text-xs text-slate-400">Es sedikit</span>
                </li>
                <li className="flex justify-between">
                  <span>1x Kopi Botolan 250ml</span>
                  <span className="text-xs text-slate-400">Siap ambil</span>
                </li>
              </ul>

              <button
                type="button"
                onClick={() => setKdsStatus(NEXT_KDS[kdsStatus])}
                className="landing-btn mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-700"
              >
                <span>Coba ubah status pesanan</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{NEXT_KDS[kdsStatus]}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* MODULES 4, 5, 6 */}
      <section className="border-b border-slate-200 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] space-y-6 px-4 sm:px-6 lg:px-8">
          {FEATURE_CATALOG.slice(3).map((mod) => (
            <div
              key={mod.id}
              id={mod.id}
              className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs sm:p-8 lg:grid-cols-12 lg:items-start"
            >
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold text-red-600">
                  {mod.category}
                </p>
                <h2 className="mt-1.5 text-xl font-bold text-slate-900 sm:text-2xl">
                  {mod.title}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{mod.summary}</p>
              </div>

              <ul className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
                {mod.highlights.map((h) => (
                  <li
                    key={h}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-medium leading-relaxed text-slate-700"
                  >
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* PAYMENTS & SECURITY STRIP */}
      <section className="border-b border-slate-200 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 lg:col-span-6">
              <h3 className="text-lg font-bold text-slate-900">
                Pembayaran QRIS &amp; Transfer Bank Langsung Aktif
              </h3>
              <p className="mt-2 text-sm text-slate-600">
                Pelanggan bisa bayar pakai QRIS atau Virtual Account bank besar di Indonesia. Status
                lunas langsung terdeteksi otomatis.
              </p>
              <div className="mt-5 grid grid-cols-5 gap-2">
                {PAYMENT_LOGOS.map((logo) => (
                  <div
                    key={logo.name}
                    className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white px-2"
                  >
                    <img src={logo.src} alt={logo.name} className="max-h-7 w-auto object-contain" />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 lg:col-span-6">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-red-600" aria-hidden="true" />
                <h3 className="text-lg font-bold text-slate-900">
                  Keamanan Data &amp; Pemisahan Akses Karyawan
                </h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Semua catatan penjualan tiap toko disimpan terpisah dan aman. Akun kasir hanya bisa
                buka halaman kasir, sementara laporan keuangan, harga, dan pengaturan penting tetap
                dipegang penuh oleh pemilik.
              </p>
              <div className="mt-4 flex flex-wrap gap-4">
                <Link
                  href="/ai-agent"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-red-600 hover:underline"
                >
                  <span>Pelajari Asisten WhatsApp AI</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/harga"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 hover:text-red-600"
                >
                  <span>Lihat daftar harga</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
