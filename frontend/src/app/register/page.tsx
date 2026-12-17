"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";
import {
  extractAuthError,
  strongPasswordSchema,
} from "@/lib/password-validation";
import { PasswordStrengthChecklist } from "@/components/password-strength-checklist";
import { GoogleAuthButton } from "@/components/google-auth-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import {
  UserPlus,
  Store,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
} from "lucide-react";

const registerSchema = z
  .object({
    fullName: z
      .string()
      .min(2, "Nama lengkap minimal 2 karakter")
      .max(100, "Nama lengkap maksimal 100 karakter"),
    businessName: z
      .string()
      .min(2, "Nama usaha minimal 2 karakter")
      .max(100, "Nama usaha maksimal 100 karakter"),
    email: z
      .string()
      .min(1, "Email wajib diisi")
      .email("Format email belum sesuai"),
    password: strongPasswordSchema,
    confirmPassword: z
      .string()
      .min(1, "Konfirmasi password wajib diisi"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Konfirmasi password belum cocok",
    path: ["confirmPassword"],
  });

type RegisterFormData = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const { setAuth, clearLocalAuth, token, user } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (!token || !user) return;
    let active = true;
    authService
      .getMe()
      .then((fresh) => {
        if (!active) return;
        if (fresh.is_email_verified === false) {
          router.replace(`/verify-email?email=${encodeURIComponent(fresh.email)}`);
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

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    mode: "onChange",
    defaultValues: {
      fullName: "",
      businessName: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  const watchedPassword = watch("password", "");
  const watchedConfirm = watch("confirmPassword", "");
  const watchedBusinessName = watch("businessName", "");

  const handleOwnerSubmit = async (data: RegisterFormData) => {
    try {
      const res = await authService.register({
        full_name: data.fullName,
        business_name: data.businessName,
        email: data.email,
        password: data.password,
      });
      setAuth(res.user, res.tenant, res.access_token);
      if (
        typeof window !== "undefined" &&
        (res.dev_verification_link || res.dev_otp_code)
      ) {
        sessionStorage.setItem(
          "mitra_dev_verify_preview",
          JSON.stringify({
            dev_link: res.dev_verification_link,
            dev_otp_code: res.dev_otp_code,
          })
        );
      }
      toast.success(
        "Akun berhasil dibuat. Cek email kamu untuk verifikasi ya."
      );
      router.replace(
        `/verify-email?email=${encodeURIComponent(res.user.email)}`
      );
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal daftar, coba lagi sebentar ya."));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans text-slate-800">
      <Card className="w-full max-w-lg rounded-2xl">
        <CardContent className="p-7 sm:p-8">
          <div className="mb-6 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 mb-3">
              <Store className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-red-600">
              Daftar MITRA
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Buat akun usaha kamu untuk mulai pakai MITRA POS
            </p>
          </div>

          <form onSubmit={handleSubmit(handleOwnerSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="reg-fullname">Nama Lengkap</Label>
              <Input
                id="reg-fullname"
                type="text"
                placeholder="Budi Santoso"
                {...register("fullName")}
                className={`h-10 text-sm ${
                  errors.fullName ? "border-red-500 focus-visible:border-red-600" : ""
                }`}
              />
              {errors.fullName && (
                <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{errors.fullName.message}</span>
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="reg-business">Nama Usaha / Toko</Label>
              <Input
                id="reg-business"
                type="text"
                placeholder="Kopi Nusantara"
                {...register("businessName")}
                className={`h-10 text-sm ${
                  errors.businessName ? "border-red-500 focus-visible:border-red-600" : ""
                }`}
              />
              {errors.businessName && (
                <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{errors.businessName.message}</span>
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="reg-email">Email</Label>
              <Input
                id="reg-email"
                type="email"
                placeholder="owner@kopinusantara.com"
                {...register("email")}
                className={`h-10 text-sm ${
                  errors.email ? "border-red-500 focus-visible:border-red-600" : ""
                }`}
              />
              {errors.email && (
                <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{errors.email.message}</span>
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="reg-password">Password</Label>
              <div className="relative">
                <Input
                  id="reg-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Minimal 8 karakter"
                  {...register("password")}
                  className={`h-10 pr-10 text-sm ${
                    errors.password ? "border-red-500 focus-visible:border-red-600" : ""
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
              {errors.password && (
                <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{errors.password.message}</span>
                </p>
              )}
            </div>

            <PasswordStrengthChecklist password={watchedPassword} />

            <div>
              <Label htmlFor="reg-confirm">Konfirmasi Password</Label>
              <div className="relative">
                <Input
                  id="reg-confirm"
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="Ketik ulang password"
                  {...register("confirmPassword")}
                  className={`h-10 pr-10 text-sm ${
                    errors.confirmPassword ? "border-red-500 focus-visible:border-red-600" : ""
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
                  aria-label={
                    showConfirmPassword ? "Sembunyikan konfirmasi password" : "Lihat konfirmasi password"
                  }
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{errors.confirmPassword.message}</span>
                </p>
              )}
              {watchedConfirm &&
                !errors.confirmPassword &&
                watchedPassword === watchedConfirm && (
                  <p className="mt-1 text-xs text-emerald-700 flex items-center gap-1 font-semibold">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>Password cocok</span>
                  </p>
                )}
            </div>

            <Button type="submit" size="lg" disabled={isSubmitting} className="w-full rounded-xl text-sm mt-2">
              {isSubmitting ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  <span>Buat akun usaha</span>
                </>
              )}
            </Button>

            <GoogleAuthButton
              mode="register"
              businessName={watchedBusinessName}
              disabled={isSubmitting}
            />
          </form>

          <div className="mt-6 text-center text-xs text-slate-600">
            Sudah punya akun?{" "}
            <Link href="/login" className="font-bold text-red-600 hover:underline">
              Masuk
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
