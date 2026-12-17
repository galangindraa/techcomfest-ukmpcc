"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

export default function GlobalAppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      console.error("[MITRA Error Boundary]", error);
    }
  }, [error]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md border-slate-200 bg-white shadow-sm rounded-2xl">
        <CardHeader className="pb-2 text-center space-y-2.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
            <RefreshCw className="h-5 w-5" />
          </div>
          <CardTitle className="text-lg font-semibold text-slate-900">
            Ada kendala sebentar
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 text-center">
          <p className="text-sm text-slate-600 leading-relaxed">
            Halamannya lagi belum bisa dimuat. Coba muat ulang atau balik ke
            beranda ya.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button onClick={reset} className="w-full">
              Muat Ulang
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link href="/">Ke Beranda</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
