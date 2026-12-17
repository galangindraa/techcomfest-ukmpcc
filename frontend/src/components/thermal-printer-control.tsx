"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Bluetooth,
  CheckCircle2,
  Printer,
  Unplug,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  thermalPrinter,
  ThermalPrinterSettings,
  ThermalPrinterStatus,
  loadPrinterSettings,
  savePrinterSettings,
  printViaBrowser58mm,
} from "@/lib/thermal-printer";

interface ThermalPrinterControlProps {
  storeName?: string;
  compact?: boolean;
}

export function ThermalPrinterControl({
  storeName = "MITRA POS",
  compact = false,
}: ThermalPrinterControlProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ThermalPrinterStatus>(() =>
    thermalPrinter.getStatus()
  );
  const [settings, setSettings] = useState<ThermalPrinterSettings>(() =>
    loadPrinterSettings()
  );
  const [connecting, setConnecting] = useState<"bluetooth" | "serial" | null>(
    null
  );
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const unsub = thermalPrinter.subscribe(setStatus);
    void thermalPrinter.tryAutoReconnect();
    return unsub;
  }, []);

  const capabilities = thermalPrinter.getCapabilities();
  const preferSerial = capabilities.serial;

  const updateSetting = <K extends keyof ThermalPrinterSettings>(
    key: K,
    value: ThermalPrinterSettings[K]
  ) => {
    const next = savePrinterSettings({ [key]: value });
    setSettings(next);
  };

  const handleConnect = async (mode: "bluetooth" | "serial") => {
    setConnecting(mode);
    try {
      const res =
        mode === "serial"
          ? await thermalPrinter.connectSerial(settings.baudRate)
          : await thermalPrinter.connectBluetooth();
      toast.success(`Printer ${res.deviceName} terhubung`);
    } catch (err: any) {
      if (err?.name === "NotFoundError") {
        toast.info("Pilih printer dibatalkan");
      } else {
        toast.error(err?.message || "Gagal menyambungkan printer RPP02N");
      }
    } finally {
      setConnecting(null);
    }
  };

  const handleReconnectSaved = async () => {
    setConnecting(status.savedDevice?.transport === "bluetooth" ? "bluetooth" : "serial");
    try {
      const res = await thermalPrinter.reconnectSaved();
      toast.success(`Tersambung lagi ke ${res.deviceName}`);
    } catch (err: any) {
      if (err?.name === "NotFoundError") {
        toast.info("Pilih printer dibatalkan");
      } else {
        toast.error(err?.message || "Gagal menyambung ulang ke RPP02N");
      }
    } finally {
      setConnecting(null);
    }
  };

  const handleDisconnect = async () => {
    await thermalPrinter.disconnect({ forget: true });
    toast.info("Sambungan printer RPP02N dihapus");
  };

  const handleTestPrint = async () => {
    setTesting(true);
    try {
      if (!status.connected) {
        if (status.savedDevice) {
          await thermalPrinter.reconnectSaved();
        } else if (preferSerial) {
          await thermalPrinter.connectSerial(settings.baudRate);
        } else if (capabilities.bluetooth) {
          await thermalPrinter.connectBluetooth();
        } else {
          printViaBrowser58mm({
            storeName,
            receiptNumber: "TEST-RPP02N",
            createdAt: new Date().toISOString(),
            customerName: "Tes Cetak 58mm",
            items: [
              {
                name: "Uji Cetak RPP02N",
                quantity: 1,
                unitPrice: 0,
                subtotal: 0,
              },
            ],
            totalAmount: 0,
            paymentMethod: "TEST",
            footerNote: settings.footerNote,
          });
          return;
        }
      }
      await thermalPrinter.printTest(storeName);
      toast.success("Struk tes dikirim ke printer RPP02N");
    } catch (err: any) {
      if (err?.name === "NotFoundError") {
        toast.info("Pilih printer dibatalkan");
      } else {
        toast.error(err?.message || "Gagal tes cetak ke RPP02N");
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant={status.connected ? "default" : "outline"}
        size={compact ? "sm" : "default"}
        onClick={() => setOpen(true)}
        className={`shrink-0 ${
          status.connected
            ? "bg-emerald-700 hover:bg-emerald-800 text-white"
            : status.savedDevice
            ? "border-blue-300 bg-blue-50/70 text-blue-900 hover:bg-blue-100"
            : ""
        }`}
        title="Printer Bluetooth RPP02N (58mm)"
      >
        <Printer className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">
          {status.connected
            ? "RPP02N Aktif"
            : status.reconnecting
            ? "Menyambung..."
            : status.savedDevice
            ? "Sambung RPP02N"
            : "Printer RPP02N"}
        </span>
        {status.connected && (
          <span className="h-2 w-2 rounded-full bg-emerald-300" aria-hidden="true" />
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onClose={() => setOpen(false)}
          className="max-w-sm p-4 sm:p-5 space-y-4"
        >
          <DialogHeader className="pb-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Bluetooth className="h-4 w-4 text-blue-600 shrink-0" />
              <span>Printer Bluetooth RPP02N</span>
            </DialogTitle>
            <DialogDescription className="text-[11px] text-slate-600">
              Kertas struk 58mm · Otomatis tersimpan di browser ini
            </DialogDescription>
          </DialogHeader>

          {/* Compact Status Bar */}
          <div
            className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 text-xs ${
              status.connected
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : status.savedDevice
                ? "border-blue-200 bg-blue-50 text-blue-950"
                : "border-slate-200 bg-slate-50 text-slate-700"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {status.connected ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <Bluetooth className="h-4 w-4 text-blue-600 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="font-semibold truncate">
                  {status.connected
                    ? status.deviceName
                    : status.reconnecting
                    ? "Menyambung ulang..."
                    : status.savedDevice
                    ? `Tersimpan: ${status.savedDevice.deviceName}`
                    : "Belum Terhubung"}
                </p>
                {!status.connected && status.savedDevice && !status.reconnecting && (
                  <p className="text-[10px] opacity-80 truncate">
                    Tinggal klik sekali buat sambung ulang
                  </p>
                )}
              </div>
            </div>
            {(status.connected || status.savedDevice) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleDisconnect}
                className="h-7 px-2.5 shrink-0 text-[11px] border-slate-300 bg-white text-slate-800 hover:bg-red-50 hover:text-red-700"
              >
                <Unplug className="h-3 w-3" />
                <span>{status.connected ? "Putus" : "Hapus"}</span>
              </Button>
            )}
          </div>

          {/* Primary Bluetooth Connect Action */}
          <div className="space-y-2">
            {!status.connected && status.savedDevice ? (
              <Button
                type="button"
                disabled={connecting !== null}
                onClick={handleReconnectSaved}
                className="h-11 w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl"
              >
                <Bluetooth className="h-4 w-4 text-blue-400 shrink-0" />
                <span>
                  {connecting
                    ? "Menyambung ulang..."
                    : `Sambung Ulang ${status.savedDevice.deviceName}`}
                </span>
              </Button>
            ) : (
              <Button
                type="button"
                disabled={connecting !== null || (!capabilities.serial && !capabilities.bluetooth)}
                onClick={() => handleConnect(preferSerial ? "serial" : "bluetooth")}
                className="h-11 w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl"
              >
                <Bluetooth className="h-4 w-4 text-blue-400 shrink-0" />
                <span>
                  {connecting
                    ? "Menyambungkan Bluetooth..."
                    : preferSerial
                    ? "Sambungkan RPP02N (COM)"
                    : "Sambungkan Bluetooth RPP02N"}
                </span>
              </Button>
            )}

            {capabilities.serial && capabilities.bluetooth && (
              <button
                type="button"
                disabled={connecting !== null}
                onClick={() =>
                  handleConnect(
                    status.savedDevice?.transport === "bluetooth" ? "serial" : "bluetooth"
                  )
                }
                className="w-full text-center text-[11px] font-medium text-slate-600 hover:text-slate-900 py-1"
              >
                {status.savedDevice?.transport === "bluetooth"
                  ? "Atau pakai mode Bluetooth Serial (COM)"
                  : "Atau sambung lewat Bluetooth BLE"}
              </button>
            )}

            {!capabilities.serial && !capabilities.bluetooth && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Pakai Google Chrome atau Microsoft Edge buat menyambungkan Bluetooth RPP02N
              </p>
            )}
          </div>

          {/* Minimal Receipt Settings */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <Label htmlFor="rpp-footer" className="text-[11px] font-semibold text-slate-700">
                Catatan Bawah Struk
              </Label>
              <Input
                id="rpp-footer"
                type="text"
                value={settings.footerNote}
                onChange={(e) => updateSetting("footerNote", e.target.value)}
                placeholder="Terima kasih sudah berkunjung"
                className="h-9 text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer select-none py-0.5">
              <input
                type="checkbox"
                checked={settings.autoPrint}
                onChange={(e) => updateSetting("autoPrint", e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-slate-900"
              />
              <span className="font-medium">
                Cetak otomatis pas transaksi lunas
              </span>
            </label>
          </div>

          {/* Always-visible Footer Actions */}
          <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={handleTestPrint}
              disabled={testing}
              className="h-10 flex-1 rounded-xl text-xs font-semibold"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{testing ? "Mencetak..." : "Tes Cetak"}</span>
            </Button>
            <Button
              type="button"
              onClick={() => setOpen(false)}
              className="h-10 flex-1 rounded-xl text-xs font-semibold"
            >
              Selesai
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
