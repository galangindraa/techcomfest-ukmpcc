"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { authService } from "@/services/auth.service";
import {
  extractAuthError,
  strongPasswordSchema,
} from "@/lib/password-validation";
import { PasswordStrengthChecklist } from "@/components/password-strength-checklist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  KeyRound,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";

const resetSchema = z
  .object({
    email: z.string().optional(),
    otpCode: z.string().optional(),
    newPassword: strongPasswordSchema,
    confirmPassword: z
      .string()
      .min(1, "Konfirmasi password wajib diisi"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Konfirmasi password belum cocok",
    path: ["confirmPassword"],
  });

type ResetFormData = z.infer<typeof resetSchema>;

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";
  const emailParam = searchParams.get("email") || "";
  const hasToken = Boolean(tokenParam.trim());

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormData>({
    resolver: zodResolver(resetSchema),
    mode: "onChange",
    defaultValues: {
      email: emailParam,
      otpCode: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const watchedPassword = watch("newPassword", "");
  const watchedConfirm = watch("confirmPassword", "");

  const onSubmit = async (data: ResetFormData) => {
    if (!hasToken) {
      if (!data.email?.trim()) {
        setError("email", { message: "Email wajib diisi" });
        return;
      }
      if (!data.otpCode?.trim() || data.otpCode.trim().length !== 6) {
        setError("otpCode", { message: "Masukkan 6 digit kode OTP dari email" });
        return;
      }
    }

    try {
      const res = await authService.resetPassword({
        token: hasToken ? tokenParam.trim() : undefined,
        email: !hasToken ? data.email?.trim() : undefined,
        otp_code: !hasToken ? data.otpCode?.trim() : undefined,
        new_password: data.newPassword,
      });
      toast.success(res.message);
      setResetDone(true);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal ganti password. Cek lagi kode OTP atau coba ulang ya."));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans text-slate-800">
      <Card className="w-full max-w-lg rounded-2xl">
        <CardContent className="p-7 sm:p-8">
          <div className="mb-6 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 mb-3">
              <KeyRound className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Buat password baru
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              {hasToken
                ? "Buat password baru yang kuat untuk akun kamu"
                : "Masukkan 6 digit kode OTP dari email dan password baru kamu"}
            </p>
          </div>

          {resetDone ? (
            <div className="space-y-5">
              <Alert variant="success">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <AlertTitle>Password berhasil diganti</AlertTitle>
                  <AlertDescription>
                    Sekarang kamu bisa masuk ke MITRA POS pakai password baru.
                  </AlertDescription>
                </div>
              </Alert>
              <Button asChild size="lg" className="w-full rounded-xl text-sm">
                <Link href="/login">
                  <span>Masuk ke akun</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {!hasToken && (
                <>
                  <div>
                    <Label htmlFor="reset-email">Email</Label>
                    <Input
                      id="reset-email"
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
                    <Label htmlFor="reset-otp">Kode OTP (6 digit)</Label>
                    <Input
                      id="reset-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="000000"
                      {...register("otpCode")}
                      className={`h-10 text-sm font-mono tabular-nums ${
                        errors.otpCode ? "border-red-500 focus-visible:border-red-600" : ""
                      }`}
                    />
                    {errors.otpCode && (
                      <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.otpCode.message}</span>
                      </p>
                    )}
                  </div>
                </>
              )}

              <div>
                <Label htmlFor="reset-password">Password Baru</Label>
                <div className="relative">
                  <Input
                    id="reset-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Minimal 8 karakter"
                    {...register("newPassword")}
                    className={`h-10 pr-10 text-sm ${
                      errors.newPassword ? "border-red-500 focus-visible:border-red-600" : ""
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
                {errors.newPassword && (
                  <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    <span>{errors.newPassword.message}</span>
                  </p>
                )}
              </div>

              <PasswordStrengthChecklist password={watchedPassword} />

              <div>
                <Label htmlFor="reset-confirm-password">Konfirmasi Password Baru</Label>
                <div className="relative">
                  <Input
                    id="reset-confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Ketik ulang password baru"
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

              <Button type="submit" size="lg" disabled={isSubmitting} className="w-full rounded-xl text-sm">
                {isSubmitting ? (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <span>Simpan password baru</span>
                )}
              </Button>
            </form>
          )}

          {!resetDone && (
            <div className="mt-6 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-red-600 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Kembali ke halaman masuk</span>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-xs text-slate-600">
          Memuat halaman...
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
