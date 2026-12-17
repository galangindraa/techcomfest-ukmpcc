"use client";

import { useState } from "react";
import { authService } from "@/services/auth.service";
import { extractAuthError } from "@/lib/password-validation";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";

interface GoogleAuthButtonProps {
  mode: "login" | "register";
  businessName?: string;
  authScope?: "owner" | "store_customer";
  businessSlug?: string;
  disabled?: boolean;
}

function GoogleLogoIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

/**
 * Shared Google OAuth trigger button for owner login and registration.
 */
export function GoogleAuthButton({
  mode,
  businessName,
  authScope = "owner",
  businessSlug,
  disabled = false,
}: GoogleAuthButtonProps) {
  const [loading, setLoading] = useState(false);
  const [configMessage, setConfigMessage] = useState<string | null>(null);
  const [isUnconfigured, setIsUnconfigured] = useState(false);
  const [redirectUri, setRedirectUri] = useState<string | null>(null);

  const label = mode === "register" ? "Daftar dengan Google" : "Masuk dengan Google";

  const handleGoogleClick = async () => {
    setLoading(true);
    setConfigMessage(null);
    setIsUnconfigured(false);
    setRedirectUri(null);
    try {
      const res = await authService.getGoogleAuthUrl({
        mode,
        business_name: businessName,
        auth_scope: authScope,
        business_slug: businessSlug,
      });
      if (res.configured && res.auth_url) {
        const parsed = new URL(res.auth_url);
        if (parsed.protocol !== "https:" || parsed.hostname !== "accounts.google.com") {
          throw new Error("Gagal membuka halaman masuk Google. Silakan coba lagi.");
        }
        window.location.href = parsed.toString();
        return;
      }
      setIsUnconfigured(true);
      setConfigMessage(
        authScope === "store_customer"
          ? "Masuk dengan Google belum tersedia saat ini. Silakan masuk menggunakan nomor WhatsApp."
          : res.message || "Login Google belum tersedia saat ini."
      );
      setRedirectUri(authScope === "owner" ? res.redirect_uri || null : null);
    } catch (err: any) {
      setConfigMessage(
        extractAuthError(
          err,
          authScope === "store_customer"
            ? "Masuk dengan Google belum dapat digunakan saat ini. Silakan masuk dengan nomor WhatsApp."
            : "Gagal memulai proses masuk dengan Google. Silakan coba lagi."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative flex items-center py-1">
        <div className="grow border-t border-slate-200" />
        <span className="mx-3 shrink-0 text-xs font-medium text-slate-500">
          atau
        </span>
        <div className="grow border-t border-slate-200" />
      </div>

      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={disabled || loading}
        onClick={handleGoogleClick}
        className="w-full h-10 bg-white border-slate-200 text-slate-800 hover:bg-slate-50 text-sm font-medium"
      >
        {loading ? (
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-transparent" />
        ) : (
          <>
            <GoogleLogoIcon />
            <span>{label}</span>
          </>
        )}
      </Button>

      {configMessage && (
        <Alert variant="destructive" className="text-left">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <AlertTitle className="text-xs font-semibold">
              {isUnconfigured && authScope === "owner"
                ? "Google Login Belum Aktif"
                : "Gagal Masuk dengan Google"}
            </AlertTitle>
            <AlertDescription className="text-xs space-y-1">
              <p>{configMessage}</p>
              {redirectUri && authScope === "owner" && (
                <p className="font-mono text-[11px] break-all text-red-700">
                  Redirect URI: {redirectUri}
                </p>
              )}
            </AlertDescription>
          </div>
        </Alert>
      )}
    </div>
  );
}
