"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu, X } from "lucide-react";
import { SITE_NAV_LINKS } from "./site-data";

interface SiteShellProps {
  children: React.ReactNode;
  closingTitle?: string;
  closingDescription?: string;
}

export function SiteShell({
  children,
  closingTitle = "Siap rapikan kasir, stok, dan pesan antar kedai kamu?",
  closingDescription = "Buat akun usaha dalam beberapa menit untuk isi daftar menu, cetak QR meja, dan aktifkan asisten WhatsApp toko kamu.",
}: SiteShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased selection:bg-red-600 selection:text-white flex flex-col">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-xl focus:bg-slate-900 focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white"
      >
        Lompat ke konten utama
      </a>

      {/* HEADER */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-h-[44px] items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600 text-sm font-bold text-white shadow-2xs"
              aria-hidden="true"
            >
              M
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-bold tracking-tight text-slate-900">
                MITRA
              </span>
              <span className="text-[11px] font-medium text-slate-600">
                Kasir Pintar &amp; Asisten AI
              </span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-1 lg:flex">
            {SITE_NAV_LINKS.map((item) => {
              const isActive = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex min-h-[40px] items-center rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                    isActive
                      ? "bg-red-50 text-red-600"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2.5 lg:flex">
            <Link
              href="/login"
              className="inline-flex min-h-[40px] items-center rounded-xl px-4 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              Masuk
            </Link>
            <Link
              href="/register"
              className="landing-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-4 text-sm font-bold text-white shadow-xs hover:bg-red-700"
            >
              <span>Daftar usaha</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            <span>Menu</span>
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden">
            <nav aria-label="Navigasi mobile" className="flex flex-col gap-1">
              {SITE_NAV_LINKS.map((item) => {
                const isActive = item.exact
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-bold ${
                      isActive
                        ? "bg-red-600 text-white"
                        : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-slate-200 pt-4">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-900"
                >
                  Masuk
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-xl bg-red-600 px-4 text-sm font-bold text-white"
                >
                  Daftar usaha
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="konten-utama" className="flex-1">
        {children}
      </main>

      {/* CLOSING & FOOTER */}
      <footer className="bg-slate-900 text-white">
        <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="flex flex-col justify-between gap-8 border-b border-slate-800 pb-14 lg:flex-row lg:items-end">
            <div className="max-w-xl">
              <h2
                className="font-bold tracking-tight text-white"
                style={{
                  fontSize: "clamp(1.75rem, 3.1vw, 2.5rem)",
                  lineHeight: 1.12,
                }}
              >
                {closingTitle}
              </h2>
              <p className="mt-3 text-sm text-slate-300 sm:text-base">
                {closingDescription}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href="/register"
                className="landing-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-red-600 px-6 text-sm font-bold text-white hover:bg-red-700"
              >
                <span>Daftar usaha</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className="landing-btn inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-700 px-6 text-sm font-bold text-white hover:border-slate-500 hover:bg-slate-800"
              >
                Masuk ke akun
              </Link>
            </div>
          </div>

          <div className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-600 text-xs font-bold text-white"
                  aria-hidden="true"
                >
                  M
                </span>
                <span className="text-base font-bold text-white">MITRA</span>
              </div>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
                Kasir pintar, toko online QR meja &amp; pesan antar, serta asisten WhatsApp otomatis
                untuk warung kopi, kafe, rumah makan, dan toko retail Indonesia.
              </p>
            </div>

            <div className="lg:col-span-3">
              <h3 className="text-sm font-bold text-white">Halaman</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-300">
                {SITE_NAV_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="transition-colors hover:text-white">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-2">
              <h3 className="text-sm font-bold text-white">Fitur Utama</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-300">
                <li>
                  <Link href="/fitur#kasir-pos" className="transition-colors hover:text-white">
                    Kasir &amp; Printer Struk
                  </Link>
                </li>
                <li>
                  <Link href="/fitur#qr-delivery" className="transition-colors hover:text-white">
                    QR Meja &amp; Pesan Antar
                  </Link>
                </li>
                <li>
                  <Link href="/ai-agent" className="transition-colors hover:text-white">
                    Asisten WhatsApp
                  </Link>
                </li>
                <li>
                  <Link href="/fitur#bom-stok" className="transition-colors hover:text-white">
                    Stok &amp; Supplier
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-2">
              <h3 className="text-sm font-bold text-white">Masuk Aplikasi</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-300">
                <li>
                  <Link href="/login" className="transition-colors hover:text-white">
                    Masuk ke akun
                  </Link>
                </li>
                <li>
                  <Link href="/register" className="transition-colors hover:text-white">
                    Daftar usaha baru
                  </Link>
                </li>
                <li>
                  <Link href="/kds" className="transition-colors hover:text-white">
                    Layar Pesanan Dapur
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-start justify-between gap-2 border-t border-slate-800 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center">
            <p>© 2026 MITRA. Kasir Pintar, Toko Online &amp; Asisten WhatsApp UMKM.</p>
            <p>Kasir · QR Meja · GoSend &amp; GrabExpress · QRIS · WhatsApp Bisnis</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
