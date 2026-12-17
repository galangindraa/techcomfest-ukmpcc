"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";
import { extractAuthError } from "@/lib/password-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { GoogleAuthButton } from "@/components/google-auth-button";
import { toast } from "sonner";
import { AlertCircle, Eye, EyeOff, LogIn, Store } from "lucide-react";

function mapLoginErrorMessage(err: any): string {
  const raw = extractAuthError(err, "Gagal masuk, cek lagi email dan password-nya ya.");
  if (raw.toLowerCase().includes("invalid email or password")) {
    return "Email atau password salah. Cek lagi lalu coba masuk ya.";
  }
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const { setAuth, clearLocalAuth, token, user } = useAuthStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !user) return;
    let active = true;
    authService
      .getMe()
      .then((fresh) => {
        if (!active) return;
        if (fresh.is_email_verified === false) {
          router.replace(`/verify-email?email=${encodeURIComponent(fresh.email)}`);
        } else if (fresh.is_superadmin && !fresh.active_tenant?.id) {
          router.replace("/admin");
        } else {
          router.replace("/pos");
        }
      })
      .catch(() => {
        if (!active) return;
        clearLocalAuth();
      });
    return () => {
      active = false;
    };
  }, [token, user, router, clearLocalAuth]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (!email || !password) {
      setPasswordError("Isi email dan password dulu ya.");
      return;
    }

    setLoading(true);
    try {
      const res = await authService.login(email, password);
      setAuth(res.user, res.tenant, res.access_token);
      if (res.user.is_email_verified === false) {
        toast.info("Cek email kamu untuk verifikasi akun dulu ya.");
        router.replace(`/verify-email?email=${encodeURIComponent(res.user.email)}`);
        return;
      }
      toast.success(`Halo lagi, ${res.user.full_name}.`);
      if (res.user.is_superadmin && (!res.tenant?.id || res.tenant.id === "default")) {
        router.replace("/admin");
      } else {
        router.replace("/pos");
      }
    } catch (err: any) {
      setPasswordError(mapLoginErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-[100dvh] overflow-hidden items-center justify-center bg-slate-100 p-3 sm:p-4 font-sans text-slate-800">
      <Card className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto scrollbar-none rounded-2xl">
        <CardContent className="p-6 sm:p-7">
          <div className="mb-6 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 mb-3">
              <Store className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-red-600">
              MITRA POS
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Masuk ke akun kasir dan kelola usaha kamu
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                required
                placeholder="owner@mitra.id"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                className="h-10 text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label htmlFor="login-password" className="mb-0">
                  Password
                </Label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Lupa password?
                </Link>
              </div>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError(null);
                  }}
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? "login-password-error" : undefined}
                  className={`h-10 pr-10 text-sm ${
                    passwordError ? "border-red-500 focus-visible:border-red-600 focus-visible:ring-red-500/20" : ""
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                  aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {passwordError && (
                <p
                  id="login-password-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-red-600 flex items-center gap-1.5"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{passwordError}</span>
                </p>
              )}
            </div>

            <Button type="submit" size="lg" disabled={loading} className="w-full rounded-xl text-sm">
              {loading ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  <span>Masuk ke akun</span>
                </>
              )}
            </Button>

            <GoogleAuthButton mode="login" disabled={loading} />
          </form>

          <div className="mt-6 text-center text-xs text-slate-600">
            Belum punya akun?{" "}
            <Link href="/register" className="font-bold text-red-600 hover:underline">
              Daftar sekarang
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
