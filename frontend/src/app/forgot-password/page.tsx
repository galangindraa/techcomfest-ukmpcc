"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { authService } from "@/services/auth.service";
import { extractAuthError } from "@/lib/password-validation";
import { AuthActionResponse } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import { Mail, ArrowLeft, ArrowRight, AlertCircle, CheckCircle2, KeyRound } from "lucide-react";

const forgotSchema = z.object({
  email: z
    .string()
    .min(1, "Email wajib diisi")
    .email("Format email belum sesuai"),
});

type ForgotFormData = z.infer<typeof forgotSchema>;

function getSafeSameOriginLink(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof window === "undefined") return null;
  try {
    if (rawUrl.startsWith("/") && !rawUrl.startsWith("//")) return rawUrl;
    const parsed = new URL(rawUrl, window.location.origin);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.origin === window.location.origin
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [submittedEmail, setSubmittedEmail] = useState<string>("");
  const [actionResult, setActionResult] = useState<AuthActionResponse | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotFormData>({
    resolver: zodResolver(forgotSchema),
    mode: "onChange",
    defaultValues: { email: "" },
  });

  const onSubmit = async (data: ForgotFormData) => {
    try {
      const res = await authService.forgotPassword(data.email);
      setSubmittedEmail(data.email.trim().toLowerCase());
      setActionResult(res);
      toast.success(res.message);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal kirim link reset password. Coba lagi sebentar ya."));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans text-slate-800">
      <Card className="w-full max-w-md rounded-2xl">
        <CardContent className="p-7 sm:p-8">
          <div className="mb-6 text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 mb-3">
              <KeyRound className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Lupa password
            </h1>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Masukkan email akun kamu. Kami akan kirim link dan kode OTP untuk buat password baru.
            </p>
          </div>

          {!actionResult ? (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="forgot-email">Email</Label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="forgot-email"
                    type="email"
                    placeholder="owner@kopinusantara.com"
                    {...register("email")}
                    className={`h-10 pl-10 text-sm ${
                      errors.email ? "border-red-500 focus-visible:border-red-600" : ""
                    }`}
                  />
                </div>
                {errors.email && (
                  <p className="mt-1 text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    <span>{errors.email.message}</span>
                  </p>
                )}
              </div>

              <Button type="submit" size="lg" disabled={isSubmitting} className="w-full rounded-xl text-sm">
                {isSubmitting ? (
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <>
                    <span>Kirim kode reset</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <Alert variant="success">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
                <div>
                  <AlertTitle>Cek email kamu</AlertTitle>
                  <AlertDescription>{actionResult.message}</AlertDescription>
                </div>
              </Alert>

              {actionResult.dev_link && (
                <Alert variant="warning">
                  <div className="w-full space-y-2.5">
                    <AlertTitle>Mode Dev (SMTP belum aktif)</AlertTitle>
                    {actionResult.dev_otp_code && (
                      <p>
                        Kode OTP Reset:{" "}
                        <span className="font-mono font-semibold tabular-nums bg-white px-2 py-0.5 rounded border border-amber-300">
                          {actionResult.dev_otp_code}
                        </span>
                      </p>
                    )}
                    {getSafeSameOriginLink(actionResult.dev_link) && (
                      <Button asChild className="w-full bg-amber-700 hover:bg-amber-800 text-white">
                        <a href={getSafeSameOriginLink(actionResult.dev_link)!}>
                          <span>Buka link reset</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                  </div>
                </Alert>
              )}

              <Button
                type="button"
                size="lg"
                onClick={() =>
                  router.push(`/reset-password?email=${encodeURIComponent(submittedEmail)}`)
                }
                className="w-full rounded-xl text-sm"
              >
                <span>Masukkan kode OTP &amp; password baru</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          <div className="mt-6 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-red-600 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali ke halaman masuk</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
