"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface TableQrCardProps {
  url: string;
  tableName: string;
  storeName: string;
}

export function TableQrCard({ url, tableName, storeName }: TableQrCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  useEffect(() => {
    if (!url) return;
    let active = true;
    QRCode.toDataURL(url, {
      width: 360,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [url]);

  const buildStandeePng = async (): Promise<string | null> => {
    if (!qrDataUrl) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 820;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // White card background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top accent bar
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(0, 0, canvas.width, 16);

    // Store name
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(storeName.slice(0, 32), canvas.width / 2, 82);

    // Table badge pill
    ctx.fillStyle = "#fef2f2";
    ctx.fillRect(170, 108, 300, 56);
    ctx.strokeStyle = "#fecaca";
    ctx.lineWidth = 2;
    ctx.strokeRect(170, 108, 300, 56);
    ctx.fillStyle = "#b91c1c";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText(tableName.toUpperCase(), canvas.width / 2, 146);

    // Draw QR image
    const img = new Image();
    img.src = qrDataUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("QR load failed"));
    });
    const qrSize = 420;
    ctx.drawImage(img, (canvas.width - qrSize) / 2, 196, qrSize, qrSize);

    // Bottom instructions
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("Scan untuk Lihat Menu & Pesan", canvas.width / 2, 672);

    ctx.fillStyle = "#475569";
    ctx.font = "18px sans-serif";
    ctx.fillText("Arahkan kamera HP ke kode QR di atas", canvas.width / 2, 712);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "14px monospace";
    ctx.fillText(url.slice(0, 58), canvas.width / 2, 772);

    return canvas.toDataURL("image/png");
  };

  const handleDownloadPng = async () => {
    try {
      const png = await buildStandeePng();
      if (!png) return;
      const a = document.createElement("a");
      const safeName = tableName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      a.href = png;
      a.download = `QR-${safeName}.png`;
      a.click();
      toast.success(`Gambar QR ${tableName} diunduh`);
    } catch {
      toast.error("Gagal bikin gambar QR");
    }
  };

  const handlePrintQr = () => {
    if (!qrDataUrl) return;
    const win = window.open("", "_blank", "width=480,height=640");
    if (!win) {
      toast.error("Izinkan pop-up di browser biar bisa cetak QR");
      return;
    }
    const safeStore = storeName.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const safeTable = tableName.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const safeUrl = url.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    win.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>QR ${safeTable} | ${safeStore}</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; background: #fff; color: #0f172a; }
    .card { width: 320px; border: 2px solid #e2e8f0; border-top: 8px solid #dc2626; border-radius: 16px; padding: 24px; text-align: center; }
    .store { font-size: 18px; font-weight: 600; margin: 0 0 10px; }
    .table { display: inline-block; background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; border-radius: 8px; padding: 6px 18px; font-size: 16px; font-weight: 700; margin-bottom: 16px; }
    .qr { width: 220px; height: 220px; display: block; margin: 0 auto 14px; }
    .cta { font-size: 14px; font-weight: 600; margin: 0 0 4px; }
    .sub { font-size: 11px; color: #475569; margin: 0 0 12px; }
    .url { font-size: 9px; color: #94a3b8; word-break: break-all; font-family: monospace; }
    @media print { body { min-height: auto; padding: 12px; } }
  </style>
</head>
<body>
  <div class="card">
    <p class="store">${safeStore}</p>
    <div class="table">${safeTable}</div>
    <img class="qr" src="${qrDataUrl}" alt="QR ${safeTable}" />
    <p class="cta">Scan untuk Lihat Menu &amp; Pesan</p>
    <p class="sub">Arahkan kamera HP ke kode QR di atas</p>
    <div class="url">${safeUrl}</div>
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="h-32 w-32 shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 flex items-center justify-center">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`Kode QR ${tableName}`}
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="text-[10px] text-slate-400">Memuat QR...</div>
        )}
      </div>
      <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
        <div>
          <p className="text-xs font-semibold text-slate-900">
            Kartu QR {tableName}
          </p>
          <p className="text-[11px] text-slate-600">
            Cetak atau unduh buat ditempel di meja pelanggan
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!qrDataUrl}
            onClick={handleDownloadPng}
            className="h-8 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh PNG</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!qrDataUrl}
            onClick={handlePrintQr}
            className="h-8 text-xs"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak QR</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
