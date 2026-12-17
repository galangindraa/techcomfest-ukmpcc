"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Tv, ArrowRight } from "lucide-react";

export default function KdsIndexPage() {
  const router = useRouter();
  const [slugInput, setSlugInput] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!slugInput.trim()) return;
    const cleanSlug = slugInput
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");
    if (!cleanSlug) return;
    router.push(`/kds/${encodeURIComponent(cleanSlug)}`);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-600">
            <Tv className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">
              Layar Pesanan Dapur
            </h1>
            <p className="text-xs text-slate-400">
              Pantau antrean pesanan langsung di TV atau tablet dapur
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Nama atau Slug Toko
            </label>
            <input
              type="text"
              required
              placeholder="contoh: kopi-farel"
              value={slugInput}
              onChange={(e) => setSlugInput(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-red-500 focus:outline-none"
            />
            <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
              Mau buka di TV dapur tanpa login? Klik tombol <strong>Layar Dapur</strong> di halaman Kasir biar link aksesnya langsung terpasang.
            </p>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-red-600 hover:bg-red-700 py-3 text-sm font-semibold text-white transition-colors flex items-center justify-center gap-2"
          >
            <span>Buka Layar Dapur</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
