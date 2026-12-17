"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { SiteShell } from "@/components/landing/site-shell";
import { WA_SCENARIOS, WaScenarioId } from "@/components/landing/site-data";

const SPECIALIST_AGENTS = [
  {
    name: "Asisten Pengatur",
    role: "Penerima Chat WhatsApp",
    accent: "text-red-300",
    description:
      "Baca pesan WhatsApp kamu dalam bahasa santai sehari-hari, pastikan pesan datang dari nomor pemilik toko, lalu teruskan ke bagian yang tepat biar jawabannya cepat dan pas.",
    tasks: [
      "Paham pesan teks santai maupun kiriman foto struk belanja",
      "Hanya terima perintah keuangan dari nomor WhatsApp pemilik",
      "Jawab singkat, jelas, dan langsung ke intinya",
    ],
  },
  {
    name: "Bagian Keuangan & Foto Nota",
    role: "Belanja & Cek Bon",
    accent: "text-amber-300",
    description:
      "Catat belanja bahan baku langsung dari chat atau foto struk belanja, sekaligus cek foto bon kasir terhadap catatan penjualan supaya tidak ada pesanan yang kelewat.",
    tasks: [
      "Cukup ketik biasa: 'Beli biji kopi 2kg 170rb'",
      "Baca daftar barang dan total harga otomatis dari foto nota",
      "Cek apakah bon pesanan sudah benar masuk hitungan kas",
    ],
  },
  {
    name: "Bagian Laporan Omzet",
    role: "Rekap & File Excel",
    accent: "text-sky-300",
    description:
      "Gabungkan semua pemasukan dari kasir, QR meja, dan pesan antar bersama pengeluaran belanja jadi laporan harian, daftar menu terlaris, dan file Excel siap unduh.",
    tasks: [
      "Tanya omzet hari ini, minggu ini, atau bulan ini kapan saja",
      "Tahu menu paling laris dan jam berapa toko lagi sepi",
      "Langsung kirim file laporan rapi dalam format Excel (.xlsx)",
    ],
  },
  {
    name: "Bagian Stok & Supplier",
    role: "Pengingat & Pesan Stok",
    accent: "text-emerald-300",
    description:
      "Pantau pemakaian bahan di tiap penjualan, perkirakan bahan yang bakal habis menjelang akhir pekan atau hari libur, ingatkan kamu lewat WhatsApp, dan hubungi supplier setelah kamu setuju.",
    tasks: [
      "Ingatkan sebelum bahan baku habis di hari ramai",
      "Koreksi stok mudah lewat chat ('Kurangi stok biji kopi 50 gram')",
      "Pesanan ke WhatsApp supplier baru dikirim setelah kamu balas setuju",
    ],
  },
];

const WA_COMMAND_TABLE = [
  {
    mode: "Chat belanja biasa",
    example: "“Beli biji kopi 2kg 170rb”",
    result: "Pengeluaran Rp 170.000 langsung masuk buku kas dan stok Biji Kopi otomatis bertambah 2.000 gram.",
  },
  {
    mode: "Kirim foto nota / bon",
    example: "Foto struk belanja pasar atau bon pesanan",
    result: "Sistem baca semua item dan harganya, lalu cek apakah bon itu sudah masuk catatan kasir.",
  },
  {
    mode: "Tanya omzet & laporan",
    example: "“Omzet minggu ini berapa?”",
    result: "Asisten balas total pemasukan (Kasir + QR + Pesan Antar), menu terlaris, dan file Excel.",
  },
  {
    mode: "Cek & ubah stok",
    example: "“Kurangi stok biji kopi 50g” / “Stok apa yang mau habis?”",
    result: "Jumlah stok langsung berubah otomatis dan bahan yang hampir habis langsung ditampilkan.",
  },
  {
    mode: "Setujui pesan ke supplier",
    example: "“Setuju, pesan ke Supplier Kopi Nusantara”",
    result: "Daftar pesanan stok resmi langsung dikirim ke nomor WhatsApp supplier langganan kamu.",
  },
];

export default function AiAgentPage() {
  const [waScenario, setWaScenario] = useState<WaScenarioId>("expense");
  const activeWa = WA_SCENARIOS[waScenario];

  return (
    <SiteShell
      closingTitle="Urus belanja, stok, dan laporan cukup sambil balas WhatsApp."
      closingDescription="Sekali sambungkan WhatsApp toko kamu, semua laporan omzet, foto nota, dan pengingat stok langsung masuk ke HP kamu."
    >
      {/* HERO */}
      <section className="border-b border-slate-200 bg-white pt-12 pb-14 sm:pt-16 sm:pb-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold text-red-600">
                Asisten AI di WhatsApp
              </p>
              <h1
                className="mt-2 font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(2rem, 4vw, 3.15rem)", lineHeight: 1.08 }}
              >
                Kelola keuangan, foto nota, dan stok cukup dari WhatsApp.
              </h1>
            </div>
            <div className="lg:col-span-5">
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                Kamu tidak perlu belajar aplikasi pembukuan yang rumit atau buka laptop tiap malam.
                Cukup chat seperti biasa di WhatsApp, 4 asisten pintar MITRA langsung bantu catat,
                hitung, dan ingatkan sebelum bahan habis.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href="/register"
                  className="landing-btn inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-bold text-white hover:bg-red-700"
                >
                  <span>Aktifkan di toko kamu</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/fitur"
                  className="landing-btn inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-900 hover:bg-slate-50"
                >
                  Lihat fitur kasir &amp; toko
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE WHATSAPP SIMULATOR */}
      <section className="border-b border-slate-200 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Lihat contoh chat sehari-hari pemilik kedai.
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Klik tombol di bawah buat lihat contoh balasan asisten WhatsApp MITRA yang langsung
              merapikan pembukuan toko.
            </p>
          </div>

          <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="grid lg:grid-cols-12">
              <div className="border-b border-slate-200 p-5 sm:p-6 lg:col-span-7 lg:border-r lg:border-b-0">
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
                          className={`min-h-[38px] rounded-lg border px-3.5 text-xs font-bold transition-colors ${
                            active
                              ? "border-red-600 bg-red-600 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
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

              <div className="bg-slate-50 p-5 sm:p-6 lg:col-span-5">
                <p className="text-xs font-semibold text-slate-600">
                  Otomatis tercatat di laporan toko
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

                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>
                    Aman: hanya nomor WhatsApp pemilik yang kamu daftarkan yang bisa catat belanja,
                    lihat omzet, dan setujui pesanan ke supplier.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 SPECIALIST AGENTS BREAKDOWN */}
      <section className="bg-slate-900 py-16 text-white sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Tugas 4 asisten pintar di balik WhatsApp toko kamu.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
              Masing-masing punya tugas khusus supaya catatan uang, laporan omzet, dan stok bahan
              tidak tercampur atau salah hitung.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {SPECIALIST_AGENTS.map((ag) => (
              <article
                key={ag.name}
                className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold text-white">{ag.name}</h3>
                  <span className={`text-xs font-semibold ${ag.accent}`}>{ag.role}</span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-300">{ag.description}</p>
                <ul className="mt-5 space-y-2 border-t border-slate-800 pt-4 text-xs text-slate-200">
                  {ag.tasks.map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* WHATSAPP COMMAND REFERENCE TABLE */}
      <section className="border-b border-slate-200 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Cukup kirim pesan seperti ini di WhatsApp.
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Tidak perlu hafal kode atau tombol rumit, pakai bahasa sehari-hari saja.
            </p>
          </div>

          <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="py-3.5 pr-4 pl-5 font-bold text-slate-700">Kebutuhan</th>
                  <th className="px-4 py-3.5 font-bold text-slate-700">Yang Kamu Kirim di WA</th>
                  <th className="py-3.5 pr-5 pl-4 font-bold text-slate-700">Yang Dikerjakan MITRA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {WA_COMMAND_TABLE.map((row) => (
                  <tr key={row.mode} className="hover:bg-slate-50/70">
                    <td className="py-3.5 pr-4 pl-5 font-bold text-slate-900 whitespace-nowrap">
                      {row.mode}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-semibold text-slate-800">{row.example}</td>
                    <td className="py-3.5 pr-5 pl-4 text-slate-600">{row.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
