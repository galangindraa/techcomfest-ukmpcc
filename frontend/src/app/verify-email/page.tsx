"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authService } from "@/services/auth.service";
import { useAuthStore } from "@/stores/auth.store";
import { extractAuthError } from "@/lib/password-validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  MailCheck,
  Mail,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RefreshCw,
} from "lucide-react";

interface DevVerifyPreview {
  dev_link?: string | null;
  dev_otp_code?: string | null;
}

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

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";
  const emailParam = searchParams.get("email") || "";
  const { user, activeTenant, token, setAuth, logout } = useAuthStore();

  const [email, setEmail] = useState(emailParam || user?.email || "");
  const [otpCode, setOtpCode] = useState("");
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    tokenParam ? "verifying" : "idle"
  );
  const [statusMessage, setStatusMessage] = useState("");
  const [submittingOtp, setSubmittingOtp] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [devPreview, setDevPreview] = useState<DevVerifyPreview | null>(null);

  useEffect(() => {
    if (!email && (emailParam || user?.email)) {
      setEmail(emailParam || user?.email || "");
    }
  }, [emailParam, user?.email, email]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem("mitra_dev_verify_preview");
      if (raw) {
        setDevPreview(JSON.parse(raw));
      }
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const markLocalUserVerified = async () => {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("mitra_dev_verify_preview");
    }
    if (user && activeTenant && token) {
      setAuth(
        {
          ...user,
          is_email_verified: true,
          email_verified_at: new Date().toISOString(),
        },
        activeTenant,
        token
      );
    }
  };

  useEffect(() => {
    if (!tokenParam) return;
    let active = true;

    setStatus("verifying");
    authService
      .verifyEmail({ token: tokenParam })
      .then(async (res) => {
        if (!active) return;
        await markLocalUserVerified();
        setStatus("verified");
        setStatusMessage(res.message);
        toast.success(res.message);
      })
      .catch((err) => {
        if (!active) return;
        const msg = extractAuthError(
          err,
          "Link verifikasi tidak berlaku atau sudah kedaluwarsa."
        );
        setStatus("error");
        setStatusMessage(msg);
      });

    return () => {
      active = false;
    };
  }, [tokenParam]);

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error("Isi email akun kamu dulu ya.");
      return;
    }
    if (otpCode.trim().length !== 6) {
      toast.error("Masukkan 6 digit kode verifikasi ya.");
      return;
    }

    setSubmittingOtp(true);
    try {
      const res = await authService.verifyEmail({
        email: email.trim(),
        otp_code: otpCode.trim(),
      });
      await markLocalUserVerified();
      setStatus("verified");
      setStatusMessage(res.message);
      toast.success(res.message);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Kode verifikasi belum cocok. Cek lagi email kamu ya."));
    } finally {
      setSubmittingOtp(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      toast.error("Isi email kamu dulu ya.");
      return;
    }

    setResending(true);
    try {
      const res = await authService.resendVerification(email.trim());
      toast.success(res.message);
      setCooldown(45);
      if (res.dev_link || res.dev_otp_code) {
        const preview = { dev_link: res.dev_link, dev_otp_code: res.dev_otp_code };
        setDevPreview(preview);
        if (typeof window !== "undefined") {
          sessionStorage.setItem("mitra_dev_verify_preview", JSON.stringify(preview));
        }
      }
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal kirim ulang kode verifikasi. Coba lagi sebentar ya."));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans text-slate-800">
      <Card className="w-full max-w-md rounded-2xl">
        <CardContent className="p-7 sm:p-8 space-y-6">
          <div className="text-center">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 mb-3">
              <MailCheck className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Cek email kamu
            </h1>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Masukkan 6 digit kode verifikasi yang kami kirim ke email untuk aktifkan akun MITRA POS.
            </p>
          </div>

          {status === "verifying" && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center space-y-3">
              <div className="h-6 w-6 mx-auto animate-spin rounded-full border-2 border-red-600 border-t-transparent" />
              <p className="text-xs font-semibold text-slate-700">
                Lagi verifikasi email kamu...
              </p>
            </div>
          )}

          {status === "verified" && (
            <div className="space-y-4">
              <Alert variant="success">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <AlertTitle>Email sudah terverifikasi</AlertTitle>
                  <AlertDescription>
                    {statusMessage || "Akun kamu sudah aktif dan siap dipakai."}
                  </AlertDescription>
                </div>
              </Alert>
              <Button
                type="button"
                size="lg"
                onClick={() => router.replace(token ? "/pos" : "/login")}
                className="w-full rounded-xl text-sm"
              >
                <span>{token ? "Masuk ke Dashboard POS" : "Masuk ke akun"}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          {(status === "idle" || status === "error") && (
            <div className="space-y-4">
              {status === "error" && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
              )}

              {devPreview && (devPreview.dev_link || devPreview.dev_otp_code) && (
                <Alert variant="warning">
                  <div className="w-full space-y-2.5">
                    <AlertTitle>Mode Dev (SMTP belum aktif)</AlertTitle>
                    {devPreview.dev_otp_code && (
                      <p>
                        Kode Verifikasi:{" "}
                        <span className="font-mono font-semibold tabular-nums bg-white px-2 py-0.5 rounded border border-amber-300">
                          {devPreview.dev_otp_code}
                        </span>
                      </p>
                    )}
                    {getSafeSameOriginLink(devPreview.dev_link) && (
                      <Button asChild className="w-full bg-amber-700 hover:bg-amber-800 text-white">
                        <a href={getSafeSameOriginLink(devPreview.dev_link)!}>
                          <span>Verifikasi langsung via link</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    )}
                  </div>
                </Alert>
              )}

              <form onSubmit={handleOtpSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="verify-email-input">Email</Label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="verify-email-input"
                      type="email"
                      required
                      placeholder="owner@kopinusantara.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-10 pl-10 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="verify-otp-input">Kode Verifikasi (6 digit)</Label>
                  <Input
                    id="verify-otp-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="000000"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    className="h-10 text-sm font-mono tabular-nums"
                  />
                </div>

                <Button type="submit" size="lg" disabled={submittingOtp} className="w-full rounded-xl text-sm">
                  {submittingOtp ? (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  ) : (
                    <span>Verifikasi email</span>
                  )}
                </Button>
              </form>

              <div className="pt-2 border-t border-slate-100 flex flex-col gap-2 text-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResend}
                  disabled={resending || cooldown > 0}
                  className="text-slate-700 hover:text-red-600"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
                  <span className="tabular-nums">
                    {cooldown > 0
                      ? `Kirim ulang dalam ${cooldown} detik`
                      : "Kirim ulang kode"}
                  </span>
                </Button>

                <div className="text-xs text-slate-600">
                  Salah akun?{" "}
                  <Link
                    href="/login"
                    onClick={() => {
                      if (token) logout();
                    }}
                    className="font-bold text-red-600 hover:underline"
                  >
                    Masuk pakai akun lain
                  </Link>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 text-xs text-slate-600">
          Memuat halaman...
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
