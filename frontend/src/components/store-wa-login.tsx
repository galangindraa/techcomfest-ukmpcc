"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { storeService } from "@/services/store.service";
import { useCustomerStore } from "@/stores/customer.store";
import { CustomerProfile, StoreVoucher } from "@/types/api";
import { extractAuthError } from "@/lib/password-validation";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
} from "lucide-react";

interface StoreWhatsAppLoginProps {
  businessSlug?: string;
  accentColor?: string;
  onSuccess?: (result: {
    customer: CustomerProfile;
    vouchers: StoreVoucher[];
  }) => void;
}

interface ActiveChallenge {
  challenge_id: string;
  bot_phone: string;
  message_text: string;
  wa_url: string;
  expires_at: number;
}

export function StoreWhatsAppLogin({
  businessSlug,
  accentColor = "#16a34a",
  onSuccess,
}: StoreWhatsAppLoginProps) {
  const { setCustomer, setVouchers } = useCustomerStore();

  const [challenge, setChallenge] = useState<ActiveChallenge | null>(null);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [remainingSec, setRemainingSec] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const completedRef = useRef(false);

  const checkStatus = useCallback(
    async (manual: boolean) => {
      if (!challenge || completedRef.current) return;
      if (manual) {
        setChecking(true);
        setStatusNote(null);
      }
      try {
        const res = await storeService.checkWhatsAppLoginStatus(
          challenge.challenge_id,
          businessSlug
        );
        if (res.status === "VERIFIED" && res.customer && res.token) {
          completedRef.current = true;
          setCustomer(res.customer, res.token, businessSlug);
          if (res.vouchers) {
            setVouchers(res.vouchers);
          }
          toast.success(res.message || `Halo, ${res.customer.name}`);
          onSuccess?.({
            customer: res.customer,
            vouchers: res.vouchers || [],
          });
          return;
        }
        if (res.status === "EXPIRED") {
          setChallenge(null);
          setStatusNote("Kode verifikasinya sudah habis. Buat kode baru ya.");
          return;
        }
        if (manual) {
          setStatusNote(
            res.message ||
              "Pesan WhatsApp belum masuk. Pastikan sudah kirim pesannya di WA lalu ketuk Cek Status."
          );
        }
      } catch (err: any) {
        if (manual) {
          toast.error(
            extractAuthError(err, "Belum bisa cek status masuk sekarang. Coba sebentar lagi ya.")
          );
        }
      } finally {
        if (manual) setChecking(false);
      }
    },
    [challenge, businessSlug, setCustomer, setVouchers, onSuccess]
  );

  const handleStart = async () => {
    try {
      setStarting(true);
      setStatusNote(null);
      completedRef.current = false;
      const res = await storeService.initWhatsAppLogin(businessSlug);
      const next: ActiveChallenge = {
        challenge_id: res.challenge_id,
        bot_phone: res.bot_phone,
        message_text: res.message_text,
        wa_url: res.wa_url,
        expires_at: Date.now() + (res.expires_in_seconds || 600) * 1000,
      };
      setChallenge(next);
      setRemainingSec(res.expires_in_seconds || 600);
      // Open WhatsApp immediately in a new tab/app so it feels effortless
      window.open(res.wa_url, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      toast.error(
        extractAuthError(err, "Belum bisa buka login WhatsApp. Coba sebentar lagi ya.")
      );
    } finally {
      setStarting(false);
    }
  };

  // Countdown + background auto-polling every 3s + instant check when returning from WhatsApp
  useEffect(() => {
    if (!challenge) return;

    const tick = window.setInterval(() => {
      const secs = Math.max(
        0,
        Math.ceil((challenge.expires_at - Date.now()) / 1000)
      );
      setRemainingSec(secs);
      if (secs <= 0) {
        setChallenge(null);
        setStatusNote("Kode verifikasinya sudah habis. Buat kode baru ya.");
      }
    }, 1000);

    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkStatus(false);
      }
    }, 3000);

    const onReturn = () => {
      if (document.visibilityState === "visible") {
        void checkStatus(false);
      }
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [challenge, checkStatus]);

  const formattedCountdown = `${String(Math.floor(remainingSec / 60)).padStart(
    2,
    "0"
  )}:${String(remainingSec % 60).padStart(2, "0")}`;

  if (!challenge) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 space-y-1.5">
          <div className="flex items-center gap-2.5 font-semibold">
            <img
              src="/images/icons/whatsapp.svg"
              alt="WhatsApp"
              className="h-6 w-6 rounded-md shrink-0"
            />
            <span>Masuk Cepat via WhatsApp</span>
          </div>
          <p className="text-[11px] leading-relaxed text-emerald-800">
            Tanpa password dan tanpa tunggu SMS OTP. Kirim 1 pesan verifikasi ke
            WhatsApp MITRA, lalu ketuk <strong>Cek Status</strong>.
          </p>
        </div>

        {statusNote && (
          <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {statusNote}
          </p>
        )}

        <Button
          type="button"
          onClick={handleStart}
          disabled={starting}
          className="w-full h-11 rounded-xl bg-[#15803d] hover:bg-[#166534] text-white font-semibold text-sm gap-2"
        >
          {starting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Lagi nyiapin pesan WA...</span>
            </>
          ) : (
            <>
              <img
                src="/images/icons/whatsapp-white.svg"
                alt=""
                aria-hidden="true"
                className="h-5 w-5 shrink-0"
              />
              <span>Lanjut dengan WhatsApp</span>
            </>
          )}
        </Button>

        <p className="text-[11px] text-center text-slate-500">
          Satu akun WhatsApp berlaku di semua kedai MITRA. Poin dan voucher
          tetap terpisah per kedai.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-700">
            1. Kirim pesan ini di WhatsApp
          </span>
          <span className="font-mono tabular-nums text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
            {formattedCountdown}
          </span>
        </div>
        <p className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-line">
          {challenge.message_text}
        </p>
      </div>

      <a
        href={challenge.wa_url}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full h-11 rounded-xl bg-[#15803d] hover:bg-[#166534] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
      >
        <img
          src="/images/icons/whatsapp-white.svg"
          alt=""
          aria-hidden="true"
          className="h-5 w-5 shrink-0"
        />
        <span>Buka WhatsApp &amp; Kirim</span>
        <ExternalLink className="h-3.5 w-3.5 opacity-80" />
      </a>

      <Button
        type="button"
        variant="outline"
        onClick={() => void checkStatus(true)}
        disabled={checking}
        style={{ borderColor: accentColor, color: accentColor }}
        className="w-full h-11 rounded-xl font-semibold text-sm gap-2 bg-white hover:bg-slate-50"
      >
        {checking ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Lagi ngecek verifikasi...</span>
          </>
        ) : (
          <>
            <RefreshCw className="h-4 w-4" />
            <span>Cek Status &amp; Masuk</span>
          </>
        )}
      </Button>

      {statusNote ? (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
          {statusNote}
        </p>
      ) : (
        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>Habis kirim pesan di WA, balik ke sini lalu ketuk Cek Status.</span>
        </div>
      )}

      <button
        type="button"
        onClick={handleStart}
        disabled={starting}
        className="w-full text-center text-[11px] font-semibold text-slate-500 hover:text-slate-800 py-1 transition-colors"
      >
        Minta kode baru
      </button>
    </div>
  );
}
