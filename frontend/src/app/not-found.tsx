import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md border-slate-200 bg-white shadow-sm rounded-2xl">
        <CardHeader className="pb-2 text-center space-y-2.5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-600 border border-slate-200">
            <Compass className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg font-semibold text-slate-900">
            Halaman nggak ketemu
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 text-center">
          <p className="text-sm text-slate-600 leading-relaxed">
            Link yang kamu buka mungkin sudah berubah atau halamannya sudah nggak ada.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button asChild variant="outline" className="w-full">
              <Link href="/store">Lihat Daftar Toko</Link>
            </Button>
            <Button asChild className="w-full">
              <Link href="/">Ke Beranda</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
