"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Smartphone, X } from "lucide-react";

interface IosAppHandoffBannerProps {
  businessSlug: string;
  businessName?: string;
  tableNumber?: string;
  isTableOrder?: boolean;
  branchId?: string | null;
  accentColor?: string;
}

export function IosAppHandoffBanner({
  businessSlug,
  businessName,
  tableNumber,
  isTableOrder,
  branchId,
  accentColor = "#dc2626",
}: IosAppHandoffBannerProps) {
  const [visible, setVisible] = useState(false);
  const [urlBranchId, setUrlBranchId] = useState<string | null>(null);
  const autoPromptFiredRef = useRef(false);

  const effectiveBranchId = branchId || urlBranchId;

  const appUrl = useMemo(() => {
    const cleanTable =
      isTableOrder && tableNumber
        ? encodeURIComponent(tableNumber.trim())
        : null;
    const path = cleanTable
      ? `${encodeURIComponent(businessSlug)}/${cleanTable}`
      : encodeURIComponent(businessSlug);
    const query = effectiveBranchId
      ? `?branch=${encodeURIComponent(effectiveBranchId)}`
      : "";
    return `mitrastore://store/${path}${query}`;
  }, [businessSlug, tableNumber, isTableOrder, effectiveBranchId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = navigator.userAgent || "";
    const isIOS =
      /iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;

    if (!isIOS || isStandalone) return;

    const sp = new URLSearchParams(window.location.search);
    const qsBranch = (sp.get("branch") || sp.get("branch_id") || "").trim();
    if (qsBranch) {
      setUrlBranchId(qsBranch);
    }

    setVisible(true);

    // Auto-prompt once per tab/QR visit so scanning from iPhone Camera
    // immediately shows the native "Open in TestApp?" dialog.
    if (autoPromptFiredRef.current) return;
    autoPromptFiredRef.current = true;

    const cleanTable =
      isTableOrder && tableNumber
        ? encodeURIComponent(tableNumber.trim())
        : null;
    const path = cleanTable
      ? `${encodeURIComponent(businessSlug)}/${cleanTable}`
      : encodeURIComponent(businessSlug);
    const resolvedBranch = branchId || qsBranch || "";
    const query = resolvedBranch
      ? `?branch=${encodeURIComponent(resolvedBranch)}`
      : "";
    const targetUrl = `mitrastore://store/${path}${query}`;

    const sessionKey = `mitra_ios_autoprompt_${targetUrl}`;
    try {
      if (sessionStorage.getItem(sessionKey) === "1") {
        return;
      }
      sessionStorage.setItem(sessionKey, "1");
    } catch {
      // Ignore private browsing storage errors
    }

    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") {
        window.location.href = targetUrl;
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [businessSlug, tableNumber, isTableOrder, branchId]);

  if (!visible) return null;

  return (
    <div className="bg-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between gap-2.5 border-b border-slate-800">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Tutup banner aplikasi"
          className="text-slate-400 hover:text-white shrink-0 p-0.5"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <div
          style={{ backgroundColor: accentColor }}
          className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0"
        >
          <Smartphone className="h-4 w-4 text-white" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-bold leading-tight truncate">
            Buka {businessName || "Toko"} di Aplikasi iOS
          </p>
          <p className="text-[10px] text-slate-300 leading-tight truncate">
            {isTableOrder && tableNumber
              ? `Langsung terhubung ke Meja ${tableNumber}`
              : "Pengalaman pesan lebih cepat di iPhone"}
          </p>
        </div>
      </div>

      <a
        href={appUrl}
        style={{ backgroundColor: accentColor }}
        className="shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-95 active:scale-95 transition-[transform,opacity]"
      >
        Buka App
      </a>
    </div>
  );
}
