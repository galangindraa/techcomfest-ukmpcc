"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { SiteShell } from "@/components/landing/site-shell";
import {
  BillingCycle,
  COMPARISON_ROWS,
  SUBSCRIPTION_PLANS,
  formatRupiah,
} from "@/components/landing/site-data";
import {
  SubscriptionFeatureDefinition,
  SubscriptionPlanItem,
  subscriptionService,
} from "@/services/subscription.service";

const PLAN_MATRIX: Array<{
  feature: string;
  starter: string | boolean;
  pro: string | boolean;
  growth: string | boolean;
  enterprise: string | boolean;
}> = [
  { feature: "Jumlah Cabang Usaha", starter: "1 Cabang", pro: "Hingga 3 Cabang", growth: "Hingga 5 Cabang", enterprise: "Tanpa Batas" },
  { feature: "Kasir Cepat & Tambah Pesanan Manual", starter: true, pro: true, growth: true, enterprise: true },
  { feature: "Tetap Jalan Saat Wi-Fi Mati & Cetak Struk 58mm", starter: true, pro: true, growth: true, enterprise: true },
  { feature: "Scan QR Meja (Dine In) & Pesan Antar GoSend/Grab", starter: false, pro: true, growth: true, enterprise: true },
  { feature: "Layar Pesanan Dapur / Barista", starter: false, pro: true, growth: true, enterprise: true },
  { feature: "Potong Stok Bahan Otomatis Sesuai Takaran", starter: true, pro: true, growth: true, enterprise: true },
  { feature: "Asisten WhatsApp Pemilik & Baca Foto Nota Belanja", starter: true, pro: true, growth: true, enterprise: true },
  { feature: "Cek Foto Bon Terhadap Catatan Kasir", starter: true, pro: true, growth: true, enterprise: true },
  { feature: "Pengingat Stok Sebelum Habis di Akhir Pekan", starter: false, pro: true, growth: true, enterprise: true },
  { feature: "Kirim Pesanan Stok Otomatis ke WhatsApp Supplier", starter: false, pro: false, growth: true, enterprise: true },
  { feature: "Saran Diskon Jam Sepi & Banner Promo Toko", starter: false, pro: true, growth: true, enterprise: true },
  { feature: "Unduh Laporan Keuangan Excel (.xlsx)", starter: true, pro: true, growth: true, enterprise: true },
];

const BILLING_FAQS = [
  {
    q: "Bagaimana cara bayar dan mulai pakai?",
    a: "Setelah daftar akun usaha, kamu bisa langsung pilih paket dan bayar lewat QRIS atau transfer bank (BCA, BNI, BRI, Mandiri). Begitu lunas, semua fitur langsung aktif otomatis.",
  },
  {
    q: "Boleh mulai dari paket paling murah dulu?",
    a: "Boleh banget. Kamu bisa mulai dari Starter (Rp 99.000/bulan) dulu lalu naik ke Pro atau Growth kapan saja saat usaha makin ramai. Semua data menu dan catatan penjualan tetap aman.",
  },
  {
    q: "Apakah ongkir GoSend / GrabExpress dipotong dari biaya paket?",
    a: "Tidak. Ongkir pesan antar dibayar langsung oleh pelanggan saat memesan, sesuai tarif asli GoSend atau GrabExpress dari lokasi kedai ke alamat pembeli.",
  },
];

export default function HargaPage() {
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [livePlans, setLivePlans] = useState<SubscriptionPlanItem[] | null>(null);
  const [liveFeatureDefs, setLiveFeatureDefs] = useState<SubscriptionFeatureDefinition[] | null>(
    null
  );

  useEffect(() => {
    let active = true;
    subscriptionService
      .getPlans()
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res?.plans) && res.plans.length > 0) {
          setLivePlans(res.plans);
        }
        if (Array.isArray(res?.feature_definitions) && res.feature_definitions.length > 0) {
          setLiveFeatureDefs(res.feature_definitions);
        }
      })
      .catch(() => {
        // Keep static fallback if backend unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const displayPlans = useMemo(() => {
    if (!livePlans || livePlans.length === 0) return SUBSCRIPTION_PLANS;
    return livePlans.map((lp) => {
      const fallback = SUBSCRIPTION_PLANS.find((s) => s.id === lp.id);
      return {
        id: lp.id,
        name: lp.name || fallback?.name || lp.id,
        description: lp.description || fallback?.description || "",
        monthly: Number(lp.prices?.["1"] ?? fallback?.monthly ?? 0),
        yearly: Number(lp.prices?.["12"] ?? fallback?.yearly ?? 0),
        featured: lp.id === "pro",
        features: lp.features && lp.features.length > 0 ? lp.features : fallback?.features || [],
      };
    });
  }, [livePlans]);

  const dynamicMatrix = useMemo(() => {
    if (!livePlans || livePlans.length === 0 || !liveFeatureDefs || liveFeatureDefs.length === 0) {
      return PLAN_MATRIX;
    }
    const byId = Object.fromEntries(livePlans.map((p) => [p.id, p]));
    const branchLabel = (pid: string) => {
      const p = byId[pid];
      if (!p) return "-";
      if (p.max_branches === null || p.max_branches === undefined) return "Tanpa Batas";
      return p.max_branches === 1 ? "1 Cabang" : `Hingga ${p.max_branches} Cabang`;
    };
    const entVal = (pid: string, key: string) => Boolean(byId[pid]?.entitlements?.[key]);

    return [
      {
        feature: "Jumlah Cabang Usaha",
        starter: branchLabel("starter"),
        pro: branchLabel("pro"),
        growth: branchLabel("growth"),
        enterprise: branchLabel("enterprise"),
      },
      {
        feature: "Kasir Cepat, Cetak Struk 58mm & Mode Offline",
        starter: true,
        pro: true,
        growth: true,
        enterprise: true,
      },
      {
        feature: "Potong Stok Bahan Otomatis Sesuai Resep",
        starter: true,
        pro: true,
        growth: true,
        enterprise: true,
      },
      ...liveFeatureDefs.map((f) => ({
        feature: f.label,
        starter: entVal("starter", f.key),
        pro: entVal("pro", f.key),
        growth: entVal("growth", f.key),
        enterprise: entVal("enterprise", f.key),
      })),
    ];
  }, [livePlans, liveFeatureDefs]);

  const renderCell = (val: string | boolean) => {
    if (typeof val === "string") {
      return <span className="font-mono text-xs font-bold tabular-nums text-slate-800">{val}</span>;
    }
    if (val) {
      return (
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <Check className="h-3.5 w-3.5" aria-label="Termasuk" />
        </span>
      );
    }
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center text-slate-400">
        <Minus className="h-3.5 w-3.5" aria-label="Tidak termasuk" />
      </span>
    );
  };

  return (
    <SiteShell
      closingTitle="Pilih paket yang paling pas buat kedai kamu hari ini."
      closingDescription="Mulai dari Starter Rp 99.000/bulan atau langsung pilih Pro Business untuk QR meja, pesan antar GoSend/GrabExpress, dan potong stok bahan otomatis."
    >
      {/* HERO & PRICING CARDS */}
      <section className="border-b border-slate-200 bg-slate-50 pt-12 pb-20 sm:pt-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-red-600">
                Harga &amp; pilihan paket
              </p>
              <h1
                className="mt-2 font-bold tracking-tight text-slate-900"
                style={{ fontSize: "clamp(2rem, 4vw, 3.1rem)", lineHeight: 1.08 }}
              >
                Harga jelas, tanpa biaya tersembunyi.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                Pilih bayar bulanan atau tahunan (lebih hemat 2 bulan). Bisa langsung aktifkan pakai
                QRIS atau transfer bank dari halaman kasir.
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
            {displayPlans.map((plan) => {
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
                      <h2 className="text-lg font-bold">{plan.name}</h2>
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

      {/* FULL FEATURE MATRIX PER PLAN */}
      <section className="border-b border-slate-200 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Rincian yang didapat di setiap paket.
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Lihat fitur apa saja yang sudah termasuk dari paket Starter sampai Enterprise.
            </p>
          </div>

          <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="py-3.5 pr-4 pl-5 font-semibold text-slate-700">Fitur</th>
                  <th className="px-4 py-3.5 text-center font-semibold text-slate-700">Starter</th>
                  <th className="bg-slate-900 px-4 py-3.5 text-center font-semibold text-white">
                    Pro Business
                  </th>
                  <th className="px-4 py-3.5 text-center font-semibold text-slate-700">Growth</th>
                  <th className="px-4 py-3.5 text-center font-semibold text-slate-700">Enterprise</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {dynamicMatrix.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/70">
                    <td className="py-3.5 pr-4 pl-5 font-semibold text-slate-900">{row.feature}</td>
                    <td className="px-4 py-3.5 text-center">{renderCell(row.starter)}</td>
                    <td className="bg-slate-50 px-4 py-3.5 text-center">{renderCell(row.pro)}</td>
                    <td className="px-4 py-3.5 text-center">{renderCell(row.growth)}</td>
                    <td className="px-4 py-3.5 text-center">{renderCell(row.enterprise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* COMPETITOR BENCHMARKING */}
      <section id="perbandingan-lengkap" className="border-b border-slate-200 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Perbandingan MITRA dengan aplikasi kasir lain.
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Lihat kelebihan yang bantu pemilik usaha hemat waktu setiap hari.
            </p>
          </div>

          <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="py-3.5 pr-4 pl-5 font-semibold text-slate-700">Manfaat untuk Pemilik</th>
                  <th className="bg-slate-900 px-4 py-3.5 text-center font-semibold text-white">MITRA</th>
                  <th className="px-4 py-3.5 text-center font-semibold text-slate-600">Majoo</th>
                  <th className="px-4 py-3.5 text-center font-semibold text-slate-600">Moka</th>
                  <th className="px-4 py-3.5 text-center font-semibold text-slate-600">BukuWarung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/70">
                    <td className="py-3.5 pr-4 pl-5 font-semibold text-slate-900">{row.feature}</td>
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
      </section>

      {/* BILLING FAQ */}
      <section className="border-b border-slate-200 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Pertanyaan seputar pembayaran &amp; paket.
          </h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {BILLING_FAQS.map((item) => (
              <div
                key={item.q}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-5"
              >
                <h3 className="text-sm font-bold text-slate-900">{item.q}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
