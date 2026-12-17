"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  ChevronDown,
  MapPin,
  Minus,
  Printer,
  ShieldCheck,
  ShoppingBag,
  WifiOff,
} from "lucide-react";
import { SiteShell } from "./site-shell";
import {
  BillingCycle,
  COMPARISON_ROWS,
  COURIER_LOGOS,
  FEATURE_CATALOG,
  GENERAL_FAQS,
  PAYMENT_LOGOS,
  ROLE_JOURNEYS,
  RoleTab,
  SUBSCRIPTION_PLANS,
  UMKM_PAIN_POINTS,
  WA_SCENARIOS,
  WaScenarioId,
  formatRupiah,
} from "./site-data";

type WorkspaceTab = "whatsapp" | "pos" | "storefront";

export function MitraLanding() {
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>("whatsapp");
  const [waScenario, setWaScenario] = useState<WaScenarioId>("expense");
  const [roleTab, setRoleTab] = useState<RoleTab>("customer");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [selectedDeliveryCourier, setSelectedDeliveryCourier] = useState<"gojek" | "grab">("grab");
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const activeWa = WA_SCENARIOS[waScenario];
  const activeRole = ROLE_JOURNEYS[roleTab];
  const deliveryFee = selectedDeliveryCourier === "grab" ? 10000 : 12000;

  return (
    <SiteShell>
      {/* 1. HERO + LIVE INTERACTIVE WORKSPACE */}
      <section className="border-b border-slate-200 bg-white pt-10 pb-16 sm:pt-14 sm:pb-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="landing-enter grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-10">
            <div className="lg:col-span-7">
              <h1
                className="font-bold tracking-tight text-slate-900"
                style={{
                  fontSize: "clamp(2.1rem, 4.2vw, 3.35rem)",
                  lineHeight: 1.08,
                }}
              >
                Kasir pintar, pesan antar, dan asisten WhatsApp untuk kedai kamu.
              </h1>
            </div>

            <div className="lg:col-span-5 lg:pb-1">
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                Semua urusan harian warung kopi dan resto jadi satu: kasir tetap jalan saat
                Wi-Fi mati, pelanggan pesan lewat QR meja atau GoSend &amp; GrabExpress, sampai
                catat foto nota dan pesan stok ke supplier langsung dari WhatsApp.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link
                  href="/register"
                  className="landing-btn inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-bold text-white shadow-xs hover:bg-red-700"
                >
                  <span>Daftar usaha</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/fitur"
                  className="landing-btn inline-flex min-h-[46px] items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-900 hover:border-slate-300 hover:bg-slate-50"
                >
                  Lihat semua fitur
                </Link>
              </div>
              <p className="mt-3 text-xs font-medium text-slate-600">
                Mulai <span className="font-mono font-bold tabular-nums text-slate-900">Rp 99.000/bulan</span> ·
                Pelanggan pesan langsung dari browser tanpa download aplikasi
              </p>
            </div>
          </div>

          {/* LIVE INTERACTIVE PRODUCT APP-FRAME */}
          <div className="landing-enter-delay mt-9 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-5">
              <div
                role="tablist"
                aria-label="Coba tampilan fitur MITRA"
                className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1"
              >
                {(
                  [
                    { id: "whatsapp", label: "Asisten WhatsApp" },
                    { id: "pos", label: "Kasir & Printer Struk" },
                    { id: "storefront", label: "QR Meja & Pesan Antar" },
                  ] as const
                ).map((tab) => {
                  const active = workspaceTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setWorkspaceTab(tab.id)}
                      className={`min-h-[38px] rounded-lg px-3.5 text-xs font-bold transition-colors sm:text-sm ${
                        active
                          ? "bg-red-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="hidden items-center gap-2 text-xs font-medium text-slate-600 md:flex">
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                <span>
                  {workspaceTab === "whatsapp" && "Cukup chat atau kirim foto nota lewat WhatsApp"}
                  {workspaceTab === "pos" && "Tetap jalan saat Wi-Fi mati · Cetak struk RPP02N"}
                  {workspaceTab === "storefront" && "Bayar QRIS · Antar otomatis lewat GoSend & GrabExpress"}
                </span>
              </div>
            </div>

            {workspaceTab === "whatsapp" && (
              <div className="grid lg:grid-cols-12">
                <div className="border-b border-slate-200 bg-white p-5 sm:p-6 lg:col-span-7 lg:border-r lg:border-b-0">
                  <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Pilih contoh chat WhatsApp">
                    {(Object.values(WA_SCENARIOS) as Array<(typeof WA_SCENARIOS)[WaScenarioId]>).map(
                      (sc) => {
                        const active = waScenario === sc.id;
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setWaScenario(sc.id)}
                            className={`min-h-[36px] rounded-lg border px-3 text-xs font-bold transition-colors ${
                              active
                                ? "border-slate-900 bg-slate-900 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                            }`}
                          >
                            {sc.label}
                          </button>
                        );
                      }
                    )}
                  </div>

                  <div className="mt-5 space-y-3.5">
                    <div className="ml-auto max-w-[90%] rounded-xl rounded-tr-sm border border-emerald-200 bg-emerald-50 px-4 py-3">
                      <p className="font-mono text-[11px] font-semibold tabular-nums text-emerald-800">
                        {activeWa.senderNote}
                      </p>
                      <p className="mt-1 text-sm font-medium text-slate-900">
                        {activeWa.ownerPrompt}
                      </p>
                    </div>

                    <div className="mr-auto max-w-[92%] rounded-xl rounded-tl-sm border border-slate-200 bg-slate-50 px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-red-600">
                          Asisten MITRA · {activeWa.agentTag}
                        </span>
                        <span className="text-[11px] font-medium text-slate-600">Otomatis</span>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                        {activeWa.botReply}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-between bg-slate-50 p-5 sm:p-6 lg:col-span-5">
                  <div>
                    <p className="text-xs font-semibold text-slate-600">
                      Otomatis masuk ke pembukuan toko
                    </p>
                    <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-4">
                      {activeWa.dbEffects.map((row) => (
                        <div
                          key={row.label}
                          className="flex items-center justify-between gap-3 py-3 text-sm"
                        >
                          <span className="text-slate-700">{row.label}</span>
                          <span
                            className={`font-mono text-xs font-bold tabular-nums ${
                              row.tone === "positive"
                                ? "text-emerald-700"
                                : row.tone === "negative"
                                ? "text-red-600"
                                : "text-slate-900"
                            }`}
                          >
                            {row.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span>Cukup pakai WhatsApp yang sudah ada di HP kamu.</span>
                    <Link
                      href="/ai-agent"
                      className="inline-flex shrink-0 items-center gap-1 font-bold text-red-600 hover:underline"
                    >
                      <span>Lihat cara kerjanya</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {workspaceTab === "pos" && (
              <div className="grid lg:grid-cols-12">
                <div className="border-b border-slate-200 bg-slate-50 p-5 sm:p-6 lg:col-span-7 lg:border-r lg:border-b-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <span className="text-sm font-semibold text-slate-900">Daftar Menu &amp; Tambah Manual</span>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white">
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        Printer RPP02N Aktif
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        <WifiOff className="h-3 w-3" aria-hidden="true" />
                        Aman Saat Wi-Fi Mati
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                    {[
                      { name: "Es Kopi Susu Gula Aren", bom: "Otomatis potong 18 g kopi & 150 ml susu", price: "Rp 25.000", qty: 2 },
                      { name: "Kopi Botolan 250ml", bom: "Siap etalase · Bisa pesan antar", price: "Rp 18.000", qty: 1 },
                      { name: "Croissant Butter", bom: "Sisa stok etalase: 9 pcs", price: "Rp 22.000", qty: 0 },
                      { name: "Tambah Pesanan Manual", bom: "Ketik nama & harga bebas di kasir", price: "Bebas atur", qty: 0 },
                    ].map((item) => (
                      <div
                        key={item.name}
                        className="flex items-start justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="truncate text-sm font-bold text-slate-900">{item.name}</p>
                          <p className="mt-0.5 text-xs text-slate-600">{item.bom}</p>
                          <p className="mt-1.5 font-mono text-xs font-bold tabular-nums text-slate-900">
                            {item.price}
                          </p>
                        </div>
                        {item.qty > 0 && (
                          <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 font-mono text-xs font-semibold tabular-nums text-white">
                            {item.qty}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col justify-between bg-white p-5 sm:p-6 lg:col-span-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                        <ShoppingBag className="h-4 w-4 text-red-600" aria-hidden="true" />
                        Pesanan Aktif
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                        Meja 03 · 3 item
                      </span>
                    </div>
                    <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm">
                      <div className="flex justify-between py-2.5">
                        <span className="font-medium text-slate-800">2x Es Kopi Susu</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">Rp 50.000</span>
                      </div>
                      <div className="flex justify-between py-2.5">
                        <span className="font-medium text-slate-800">1x Kopi Botolan 250ml</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">Rp 18.000</span>
                      </div>
                      <div className="flex justify-between py-3 font-bold">
                        <span className="text-slate-900">Total Tagihan</span>
                        <span className="font-mono tabular-nums text-red-600">Rp 68.000</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl bg-red-600 px-4 py-3 text-xs font-bold text-white">
                    <span>Terima Tunai atau QRIS</span>
                    <span className="text-red-100">Langsung cetak struk</span>
                  </div>
                </div>
              </div>
            )}

            {workspaceTab === "storefront" && (
              <div className="grid lg:grid-cols-12">
                <div className="border-b border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6 lg:border-r lg:border-b-0">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <span className="text-xs font-bold text-slate-900">Scan QR di Meja</span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800">
                      Makan di Tempat · Meja 3
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    Pelanggan cukup arahkan kamera HP ke QR di meja, pilih menu, pakai voucher atau
                    tukar poin belanja (1 poin = Rp 100), lalu bayar pakai QRIS tanpa perlu daftar
                    akun atau download aplikasi.
                  </p>
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span>Pantau Pesanan Langsung</span>
                      <span className="text-emerald-700">Lunas → Sedang Disiapkan</span>
                    </div>
                    <p className="mt-1 text-slate-600">
                      Begitu pembayaran masuk, pesanan langsung tampil di layar barista &amp; dapur.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-50 p-5 sm:p-6 lg:col-span-6">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <span className="text-xs font-bold text-slate-900">Link Toko di Bio IG / WhatsApp</span>
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                      Pesan Antar Driver
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                    <MapPin className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                    <span className="truncate font-bold text-slate-900">
                      Titik Peta Tersimpan · Margonda, Depok
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { id: "grab", name: "Grab Instant", fee: 10000, logo: "/couriers/grab.png" },
                        { id: "gojek", name: "GoSend Instant", fee: 12000, logo: "/couriers/gojek.png" },
                      ] as const
                    ).map((c) => {
                      const active = selectedDeliveryCourier === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedDeliveryCourier(c.id)}
                          className={`flex items-center justify-between gap-2 rounded-xl border bg-white p-2.5 text-left transition-colors ${
                            active
                              ? "border-red-600 ring-1 ring-red-600"
                              : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <div className="min-w-0">
                            <img
                              src={c.logo}
                              alt={c.name}
                              className="h-4 w-auto object-contain"
                            />
                            <p className="mt-1 font-mono text-xs font-bold tabular-nums text-slate-900">
                              {formatRupiah(c.fee)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                    <span>Begitu dibayar, driver langsung dipanggil dan link lacak dikirim ke WA</span>
                    <span className="font-mono font-bold tabular-nums text-red-600">
                      {formatRupiah(18000 + deliveryFee)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. MASALAH LAPANGAN UMKM -> SOLUSI MITRA */}
      <section className="border-b border-slate-200 bg-slate-50 py-20 sm:py-24">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-6">
              <h2
                className="font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(1.75rem, 3vw, 2.45rem)", lineHeight: 1.12 }}
              >
                Dibuat khusus supaya urus kedai tiap hari lebih ringan.
              </h2>
            </div>
            <div className="lg:col-span-6">
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                UMKM menyerap 61,21% tenaga kerja swasta di Indonesia (Siregar et al., 2026), tapi
                banyak pemilik usaha masih harus cek stok, catat nota, dan rekap penjualan manual.
                MITRA bantu bereskan empat masalah yang paling sering terjadi di kedai kamu.
              </p>
            </div>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {UMKM_PAIN_POINTS.map((item) => (
              <div
                key={item.problem}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
              >
                <p className="text-xs font-medium text-slate-500">
                  Masalah yang sering terjadi
                </p>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  {item.problem}
                </h3>
                <div className="mt-4 border-t border-slate-100 pt-3.5">
                  <p className="text-xs font-semibold text-red-600">
                    Cara MITRA membantu
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{item.solution}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. KATALOG FITUR LENGKAP (6 MODUL INTI + LINK KE /fitur) */}
      <section className="border-b border-slate-200 bg-white py-20 sm:py-24 lg:py-28">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h2
                className="font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(1.8rem, 3.1vw, 2.55rem)", lineHeight: 1.12 }}
              >
                Semua fitur yang langsung bisa kamu pakai di MITRA.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                Semuanya langsung terhubung otomatis. Tiap ada transaksi di kasir, QR meja, atau
                pesan antar, stok bahan langsung berkurang dan laporan uang langsung terisi.
              </p>
            </div>

            <Link
              href="/fitur"
              className="landing-btn inline-flex min-h-[44px] w-fit items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold text-slate-900 hover:border-slate-300 hover:bg-slate-100"
            >
              <span>Baca penjelasan tiap fitur</span>
              <ArrowRight className="h-4 w-4 text-red-600" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURE_CATALOG.map((mod) => (
              <article
                key={mod.id}
                className="landing-card-lift flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-6"
              >
                <div>
                  <span className="text-xs font-semibold text-red-600">
                    {mod.category}
                  </span>
                  <h3 className="mt-2 text-lg font-bold leading-snug text-slate-900">
                    {mod.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    {mod.summary}
                  </p>
                  <ul className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-700">
                    {mod.highlights.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={`/fitur#${mod.id}`}
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 hover:text-red-600"
                >
                  <span>Lihat detail fitur ini</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. 4 ASISTEN AI DI WHATSAPP (Dark Slate Band) */}
      <section className="bg-slate-900 py-20 text-white sm:py-24 lg:py-28">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h2
                className="font-bold tracking-tight text-white"
                style={{ fontSize: "clamp(1.85rem, 3.3vw, 2.65rem)", lineHeight: 1.12 }}
              >
                Seperti punya 4 staf admin pintar yang siap 24 jam di WhatsApp kamu.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Cukup kirim pesan singkat atau foto nota belanja seperti chat biasa. Asisten MITRA
                langsung bagi tugas ke bagian keuangan, laporan, dan stok tanpa perlu buka laptop.
              </p>
            </div>

            <Link
              href="/ai-agent"
              className="landing-btn inline-flex min-h-[44px] w-fit items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-bold text-white hover:border-slate-500"
            >
              <span>Coba contoh chat Asisten AI</span>
              <ArrowRight className="h-4 w-4 text-red-400" aria-hidden="true" />
            </Link>
          </div>

          {/* PLAIN-LANGUAGE MULTI-AGENT FLOW DIAGRAM */}
          <div className="mt-12 rounded-2xl border border-slate-800 bg-slate-950/70 p-5 sm:p-8">
            <div className="grid items-center gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-3">
                <p className="text-xs font-medium text-slate-400">
                  Dari aktivitas harian
                </p>
                <ul className="mt-3 space-y-2 text-sm text-slate-100">
                  <li className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span>Chat &amp; Foto Nota WA</span>
                    <span className="text-[11px] font-semibold text-emerald-400">Pemilik</span>
                  </li>
                  <li className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span>Penjualan di Kasir</span>
                    <span className="text-[11px] text-slate-300">Otomatis</span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>QR Meja &amp; Pesan Antar</span>
                    <span className="text-[11px] text-slate-300">Pelanggan</span>
                  </li>
                </ul>
              </div>

              <div className="hidden lg:col-span-1 lg:flex lg:justify-center" aria-hidden="true">
                <svg width="56" height="24" viewBox="0 0 56 24" fill="none">
                  <line x1="0" y1="12" x2="56" y2="12" stroke="#334155" strokeWidth="2" />
                  <line
                    x1="0"
                    y1="12"
                    x2="56"
                    y2="12"
                    stroke="#EF4444"
                    strokeWidth="2"
                    className="agent-flow-line"
                  />
                </svg>
              </div>

              <div className="rounded-xl border border-red-500/50 bg-red-950/30 p-5 lg:col-span-3">
                <p className="text-xs font-semibold text-red-300">
                  Asisten pengatur
                </p>
                <h3 className="mt-1.5 text-lg font-bold text-white">Penerima Perintah WA</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  Paham bahasa sehari-hari kamu, pastikan pesan datang dari nomor pemilik, lalu
                  teruskan ke bagian yang tepat.
                </p>
              </div>

              <div className="hidden lg:col-span-1 lg:flex lg:justify-center" aria-hidden="true">
                <svg width="56" height="220" viewBox="0 0 56 220" fill="none">
                  <path d="M0 110 C28 110, 28 32, 56 32" stroke="#334155" strokeWidth="2" />
                  <path
                    d="M0 110 C28 110, 28 32, 56 32"
                    stroke="#EF4444"
                    strokeWidth="2"
                    className="agent-flow-line"
                  />
                  <line x1="0" y1="110" x2="56" y2="110" stroke="#334155" strokeWidth="2" />
                  <line
                    x1="0"
                    y1="110"
                    x2="56"
                    y2="110"
                    stroke="#EF4444"
                    strokeWidth="2"
                    className="agent-flow-line"
                  />
                  <path d="M0 110 C28 110, 28 188, 56 188" stroke="#334155" strokeWidth="2" />
                  <path
                    d="M0 110 C28 110, 28 188, 56 188"
                    stroke="#EF4444"
                    strokeWidth="2"
                    className="agent-flow-line"
                  />
                </svg>
              </div>

              <div className="space-y-3 lg:col-span-4">
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-white">Bagian Keuangan &amp; Foto Nota</h4>
                    <span className="text-[11px] font-semibold text-red-300">Nota &amp; Kas</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Baca foto struk belanja, catat pengeluaran dari chat, dan cek bon supaya tidak ada yang kelewat.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-white">Bagian Laporan Omzet</h4>
                    <span className="text-[11px] font-semibold text-sky-300">File Excel</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Gabungkan pemasukan kasir &amp; pesan online jadi rekap harian, menu terlaris, dan file Excel siap unduh.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-white">Bagian Stok &amp; Supplier</h4>
                    <span className="text-[11px] font-semibold text-emerald-300">Anti Kehabisan</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    Ingatkan sebelum bahan habis di akhir pekan, lalu kirim pesanan belanja ke WhatsApp supplier begitu kamu setuju.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <dl className="mt-10 grid gap-6 border-t border-slate-800 pt-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-slate-400">Tenaga kerja swasta di UMKM</dt>
              <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">61,21%</dd>
              <dd className="mt-0.5 text-[11px] text-slate-400">Siregar et al., 2026</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Asisten pintar siap 24 jam</dt>
              <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">4 Bagian</dd>
              <dd className="mt-0.5 text-[11px] text-slate-400">Pengatur, Keuangan, Laporan, Stok</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Aplikasi baru untuk pelanggan</dt>
              <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">0 Download</dd>
              <dd className="mt-0.5 text-[11px] text-slate-400">Langsung lewat QR, link web &amp; WhatsApp</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Cetak struk &amp; tahan internet mati</dt>
              <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">Kertas 58mm</dd>
              <dd className="mt-0.5 text-[11px] text-slate-400">Printer Bluetooth RPP02N + Mode Offline</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* 5. THREE ROLES, ONE WORKFLOW */}
      <section className="border-b border-slate-200 bg-white py-20 sm:py-24 lg:py-28">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h2
                className="font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(1.75rem, 3.1vw, 2.5rem)", lineHeight: 1.12 }}
              >
                Mudah dipakai pelanggan, kasir, maupun pemilik usaha.
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Pilih peran pengguna MITRA"
              className="inline-flex w-fit rounded-xl border border-slate-200 bg-slate-100 p-1"
            >
              {(Object.values(ROLE_JOURNEYS) as Array<(typeof ROLE_JOURNEYS)[RoleTab]>).map(
                (r) => {
                  const active = roleTab === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setRoleTab(r.id)}
                      className={`min-h-[42px] rounded-lg px-4 text-sm font-bold transition-colors ${
                        active
                          ? "bg-red-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {r.role}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="mt-10 grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 lg:col-span-6">
              <img
                src={activeRole.imageSrc}
                alt={activeRole.imageAlt}
                className="aspect-[4/3] w-full object-cover"
              />
            </div>

            <div className="lg:col-span-6">
              <h3
                className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
                style={{ lineHeight: 1.18 }}
              >
                {activeRole.headline}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {activeRole.summary}
              </p>

              <ol className="mt-7 divide-y divide-slate-200 border-t border-b border-slate-200">
                {activeRole.steps.map((step, i) => (
                  <li key={step.title} className="flex items-start gap-4 py-4">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-50 font-mono text-xs font-semibold tabular-nums text-red-600">
                      {i + 1}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-900">{step.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 6. PEMBAYARAN, KURIR, PRINTER & KEAMANAN */}
      <section className="border-b border-slate-200 bg-slate-50 py-20 sm:py-24 lg:py-28">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2
              className="font-bold tracking-tight text-slate-900"
              style={{ fontSize: "clamp(1.75rem, 3vw, 2.45rem)", lineHeight: 1.12 }}
            >
              Langsung cocok dengan QRIS, GoSend, GrabExpress, dan printer struk yang sudah ada.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-12">
            <div className="landing-card-lift flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-7">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Terima QRIS &amp; Transfer Bank Otomatis
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Kode QRIS dan nomor transfer bank utama langsung muncul saat bayar. Begitu uang
                  masuk, pesanan otomatis ditandai lunas tanpa perlu cek mutasi satu per satu.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-5 gap-2.5">
                {PAYMENT_LOGOS.map((logo) => (
                  <div
                    key={logo.name}
                    className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2"
                  >
                    <img
                      src={logo.src}
                      alt={logo.name}
                      className="max-h-7 w-auto object-contain"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="landing-card-lift flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-5">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Pesan Antar GoSend &amp; GrabExpress
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Pelanggan tinggal tandai alamat di peta. Begitu pesanan dibayar, driver otomatis
                  dipanggil dan link lacak langsung dikirim ke WhatsApp pelanggan.
                </p>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3">
                {COURIER_LOGOS.map((logo) => (
                  <div
                    key={logo.name}
                    className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4"
                  >
                    <img
                      src={logo.src}
                      alt={logo.name}
                      className="max-h-6 w-auto object-contain"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="landing-card-lift rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-5">
              <h3 className="text-lg font-bold text-slate-900">
                Printer Struk Bluetooth RPP02N &amp; Tahan Wi-Fi Mati
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Cetak struk kertas 58mm langsung lewat Bluetooth tanpa ribet pasang driver. Kalau
                internet kedai lagi mati, kasir tetap jalan terima tunai dan otomatis tercatat
                begitu internet nyala lagi.
              </p>
            </div>

            <div className="landing-card-lift rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-7">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-red-600" aria-hidden="true" />
                <h3 className="text-lg font-bold text-slate-900">
                  Data Penjualan &amp; Uang Toko Terjaga Aman
                </h3>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-3 text-sm">
                <div>
                  <p className="font-bold text-slate-900">Data Tiap Toko Terpisah</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Catatan penjualan, stok bahan, dan daftar pelanggan kedai kamu tersimpan khusus
                    dan tidak tercampur toko lain.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-900">Anti Harga Dimanipulasi</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Total tagihan, potongan voucher, dan bukti lunas QRIS selalu dicek ulang
                    otomatis sebelum pesanan dibuat.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-900">Akun Staf &amp; Pemilik Terpisah</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Kasir hanya bisa buka halaman kasir, sementara laporan keuangan dan pengaturan
                    penting tetap dipegang pemilik.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. COMPETITOR COMPARISON */}
      <section className="border-b border-slate-200 bg-white py-20 sm:py-24 lg:py-28">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-4">
              <h2
                className="font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(1.75rem, 2.8vw, 2.3rem)", lineHeight: 1.15 }}
              >
                Bedanya MITRA dengan aplikasi kasir biasa.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
                Aplikasi kasir biasa cuma mencatat transaksi. MITRA ikut bantu cek foto nota,
                ingatkan stok sebelum habis, kasih saran promo di jam sepi, sampai hubungi supplier
                lewat WhatsApp.
              </p>
              <Link
                href="/harga#perbandingan-lengkap"
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-red-600 hover:underline"
              >
                <span>Lihat perbandingan paket lengkap</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="lg:col-span-8">
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="py-3.5 pr-4 pl-5 font-semibold text-slate-700">Manfaat untuk Pemilik</th>
                      <th className="bg-slate-900 px-4 py-3.5 text-center font-semibold text-white">
                        MITRA
                      </th>
                      <th className="px-4 py-3.5 text-center font-semibold text-slate-600">Majoo</th>
                      <th className="px-4 py-3.5 text-center font-semibold text-slate-600">Moka</th>
                      <th className="px-4 py-3.5 text-center font-semibold text-slate-600">
                        BukuWarung
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {COMPARISON_ROWS.map((row) => (
                      <tr key={row.feature} className="hover:bg-slate-50/70">
                        <td className="py-3.5 pr-4 pl-5 font-semibold text-slate-900">
                          {row.feature}
                        </td>
                        <td className="bg-slate-50 px-4 py-3.5 text-center">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                            <Check className="h-3.5 w-3.5" aria-label="Tersedia" />
                          </span>
                        </td>
                        {[row.majoo, row.moka, row.bukuWarung].map((supported, idx) => (
                          <td key={idx} className="px-4 py-3.5 text-center">
                            {supported ? (
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                                <Check className="h-3.5 w-3.5" aria-label="Tersedia" />
                              </span>
                            ) : (
                              <span className="inline-flex h-6 w-6 items-center justify-center text-slate-400">
                                <Minus className="h-3.5 w-3.5" aria-label="Tidak tersedia" />
                              </span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. MODULAR PRICING PREVIEW */}
      <section className="border-b border-slate-200 bg-slate-50 py-20 sm:py-24 lg:py-28">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-xl">
              <h2
                className="font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(1.75rem, 3vw, 2.45rem)", lineHeight: 1.12 }}
              >
                Pilih paket sesuai ukuran usaha kamu.
              </h2>
              <p className="mt-3 text-sm text-slate-600 sm:text-base">
                Ambil fitur yang dibutuhkan dulu, bisa naik paket kapan saja saat usaha makin
                ramai.{" "}
                <Link
                  href="/harga"
                  className="inline-flex items-center gap-1 font-bold text-red-600 hover:underline"
                >
                  <span>Lihat rincian lengkap</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Pilih cara bayar langganan"
              className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={billingCycle === "monthly"}
                onClick={() => setBillingCycle("monthly")}
                className={`min-h-[42px] rounded-lg px-4 text-sm font-bold transition-colors ${
                  billingCycle === "monthly"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Bulanan
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={billingCycle === "yearly"}
                onClick={() => setBillingCycle("yearly")}
                className={`min-h-[42px] rounded-lg px-4 text-sm font-bold transition-colors ${
                  billingCycle === "yearly"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Tahunan (Hemat 2 Bulan)
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const price = billingCycle === "monthly" ? plan.monthly : plan.yearly;
              const periodLabel = billingCycle === "monthly" ? "/ bulan" : "/ tahun";
              const isDark = plan.featured;

              return (
                <div
                  key={plan.id}
                  className={`landing-card-lift flex flex-col justify-between rounded-2xl border p-6 shadow-2xs ${
                    isDark
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-900"
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-lg font-bold">{plan.name}</h3>
                      {isDark && (
                        <span className="text-[11px] font-semibold text-red-300">
                          Paling Populer
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-2 text-sm leading-relaxed ${
                        isDark ? "text-slate-300" : "text-slate-600"
                      }`}
                    >
                      {plan.description}
                    </p>

                    <div
                      className={`mt-5 border-t pt-5 ${
                        isDark ? "border-slate-800" : "border-slate-100"
                      }`}
                    >
                      <span className="font-mono text-2xl font-bold tabular-nums">{formatRupiah(price)}</span>
                      <span
                        className={`ml-1.5 text-xs ${
                          isDark ? "text-slate-400" : "text-slate-600"
                        }`}
                      >
                        {periodLabel}
                      </span>
                    </div>

                    <ul
                      className={`mt-5 space-y-2.5 text-sm ${
                        isDark ? "text-slate-200" : "text-slate-700"
                      }`}
                    >
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5">
                          <Check
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isDark ? "text-emerald-400" : "text-emerald-600"
                            }`}
                            aria-hidden="true"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href="/register"
                    className={`landing-btn mt-7 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 text-sm font-bold ${
                      isDark
                        ? "bg-red-600 text-white hover:bg-red-700"
                        : "border border-slate-200 bg-slate-50 text-slate-900 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    Pilih {plan.name}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 9. FAQ RINGKAS */}
      <section className="border-b border-slate-200 bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2
                className="font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(1.65rem, 2.6vw, 2.2rem)", lineHeight: 1.15 }}
              >
                Pertanyaan yang sering ditanyakan pemilik usaha.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Masih penasaran cara pakainya? Cek halaman{" "}
                <Link href="/fitur" className="font-bold text-red-600 hover:underline">
                  Fitur
                </Link>{" "}
                atau{" "}
                <Link href="/ai-agent" className="font-bold text-red-600 hover:underline">
                  Asisten AI
                </Link>
                .
              </p>
            </div>

            <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-slate-50/50 lg:col-span-8">
              {GENERAL_FAQS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.q} className="px-5 py-4 sm:px-6">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex min-h-[40px] w-full items-center justify-between gap-4 text-left"
                    >
                      <span className="text-sm font-bold text-slate-900 sm:text-base">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-red-600" : ""
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 pr-6 text-sm leading-relaxed text-slate-600">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
