"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { StoreIcon } from "lucide-react";

interface StoreNotFoundProps {
  slug: string;
}

export function StoreNotFound({ slug }: StoreNotFoundProps) {
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-md border-slate-200 bg-white shadow-sm rounded-2xl">
        <CardHeader className="pb-3 text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-600 border border-slate-200">
            <StoreIcon className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg font-semibold text-slate-900">
            Toko nggak ketemu
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <Alert variant="destructive">
            <div className="min-w-0 space-y-0.5">
              <AlertTitle className="text-xs font-semibold">
                Link toko belum terdaftar
              </AlertTitle>
              <AlertDescription className="text-xs leading-relaxed">
                Toko <span className="font-mono font-semibold">{slug}</span>{" "}
                nggak ketemu atau lagi tutup sementara. Cek lagi link atau QR
                mejanya ya.
              </AlertDescription>
            </div>
          </Alert>

          <div className="pt-1 flex flex-col sm:flex-row gap-2">
            <Button asChild className="w-full">
              <Link href="/store">Lihat Daftar Toko</Link>
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Portal Pemilik</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
