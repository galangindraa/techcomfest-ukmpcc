"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";
import { useCustomerStore } from "@/stores/customer.store";
import { extractAuthError } from "@/lib/password-validation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Loader2, Store } from "lucide-react";

function parseJwtPayloadClient(token: string | undefined): { client?: string } | null {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(atob(padded)) as { client?: string };
  } catch {
    return null;
  }
}

function GoogleCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuth } = useAuthStore();
  const { setCustomer, setVouchers } = useCustomerStore();
  const startedRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [iosReturnUrl, setIosReturnUrl] = useState<string | null>(null);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const oauthError = searchParams.get("error");
    const code = searchParams.get("code");
    const state = searchParams.get("state") || undefined;

    // If OAuth originated from the native iOS app, hand the authorization code
    // back to ASWebAuthenticationSession via custom scheme without consuming it here.
    const statePayload = parseJwtPayloadClient(state);
    if (statePayload?.client === "ios") {
      const qs = new URLSearchParams();
      if (oauthError) qs.set("error", oauthError);
      if (code) qs.set("code", code);
      if (state) qs.set("state", state);
      const target = `mitrastore://google-callback?${qs.toString()}`;
      setIosReturnUrl(target);
      window.location.replace(target);
      return;
    }

    if (oauthError) {
      setErrorMessage(
        oauthError === "access_denied"
          ? "Akses akun Google dibatalkan. Silakan coba lagi atau masuk dengan cara lain."
          : "Masuk dengan Google tidak dapat dilanjutkan saat ini. Silakan coba lagi."
      );
      return;
    }

    if (!code) {
      setErrorMessage("Proses masuk dengan Google belum selesai. Silakan coba lagi.");
      return;
    }

    authService
      .googleCallback(code, state)
      .then((res) => {
        if (res.auth_scope === "store_customer") {
          const slug = (res.business_slug || "").trim();
          if (res.requires_phone_verification && res.google_signup_token) {
            const params = new URLSearchParams({
              google_signup_token: res.google_signup_token,
              ...(res.google_profile?.name ? { name: res.google_profile.name } : {}),
              ...(res.google_profile?.email ? { email: res.google_profile.email } : {}),
            });
            toast.info("Satu langkah lagi: verifikasi nomor WhatsApp Anda.");
            router.replace(
              slug ? `/store/${slug}/register?${params.toString()}` : `/store`
            );
            return;
          }
          if (res.customer && res.customer_token) {
            setCustomer(res.customer, res.customer_token, slug || undefined);
            setVouchers(res.vouchers || []);
            toast.success(`Selamat datang, ${res.customer.name}!`);
            router.replace(slug ? `/store/${slug}` : "/store");
            return;
          }
        }
        setAuth(res.user, res.tenant, res.access_token);
        toast.success(`Selamat datang, ${res.user.full_name}!`);
        router.replace("/pos");
      })
      .catch((err) => {
        setErrorMessage(
          extractAuthError(err, "Gagal menyelesaikan proses masuk dengan Google.")
        );
      });
  }, [router, searchParams, setAuth, setCustomer, setVouchers]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <Card className="w-full max-w-md border-slate-200 bg-white shadow-sm rounded-2xl">
        <CardContent className="p-6 sm:p-8 text-center">
          <div className="flex flex-col items-center mb-6">
            <div className="h-12 w-12 bg-red-600 rounded-xl flex items-center justify-center text-white mb-3">
              <Store className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Autentikasi Google MITRA
            </h1>
          </div>

          {iosReturnUrl ? (
            <div className="py-4 space-y-4">
              <p className="text-sm font-medium text-slate-700">
                Mengembalikan Anda ke aplikasi MITRA di iOS...
              </p>
              <Button asChild className="w-full">
                <a href={iosReturnUrl}>Buka Aplikasi iOS</a>
              </Button>
            </div>
          ) : errorMessage ? (
            <div className="space-y-4 text-left">
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <AlertTitle>Gagal Masuk dengan Google</AlertTitle>
                  <AlertDescription>{errorMessage}</AlertDescription>
                </div>
              </Alert>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button asChild variant="outline" className="w-full">
                  <Link href="/login">
                    <ArrowLeft className="h-4 w-4" />
                    <span>Kembali ke Masuk</span>
                  </Link>
                </Button>
                <Button asChild className="w-full">
                  <Link href="/register">Daftar Manual</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-4 flex flex-col items-center gap-3 text-slate-600">
              <Loader2 className="h-7 w-7 animate-spin text-red-600" />
              <p className="text-sm font-medium text-slate-700">
                Menyelesaikan autentikasi Google Anda...
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <Loader2 className="h-7 w-7 animate-spin text-red-600" />
        </div>
      }
    >
      <GoogleCallbackContent />
    </Suspense>
  );
}
