"use client";

export type ThermalTransport = "bluetooth" | "serial" | "usb" | null;

export interface ThermalReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  notes?: string;
}

export interface ThermalReceiptPayload {
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  receiptNumber: string;
  createdAt?: string;
  cashierName?: string;
  customerName?: string;
  tableNumber?: string;
  fulfillmentLabel?: string;
  deliveryAddress?: string;
  courierName?: string;
  waybillId?: string;
  items: ThermalReceiptItem[];
  shippingFee?: number;
  discountAmount?: number;
  totalAmount: number;
  paymentMethod?: string;
  cashReceived?: number;
  changeAmount?: number;
  pointsEarned?: number;
  customerPoints?: number;
  footerNote?: string;
}

export interface ThermalPrinterSettings {
  autoPrint: boolean;
  baudRate: number;
  paperChars: 32 | 48;
  footerNote: string;
}

export interface SavedThermalDevice {
  transport: "bluetooth" | "serial" | "usb";
  deviceName: string;
  bleDeviceId?: string;
  bleDeviceName?: string;
}

export interface ThermalPrinterStatus {
  connected: boolean;
  reconnecting: boolean;
  transport: ThermalTransport;
  deviceName: string;
  savedDevice: SavedThermalDevice | null;
}

const SETTINGS_STORAGE_KEY = "mitra_rpp02n_printer_settings";
const SAVED_DEVICE_STORAGE_KEY = "mitra_rpp02n_saved_device";

export function loadSavedPrinterDevice(): SavedThermalDevice | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SAVED_DEVICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      (parsed.transport === "bluetooth" ||
        parsed.transport === "serial" ||
        parsed.transport === "usb") &&
      typeof parsed.deviceName === "string"
    ) {
      return parsed as SavedThermalDevice;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLastPrinterDevice(device: SavedThermalDevice): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SAVED_DEVICE_STORAGE_KEY, JSON.stringify(device));
  } catch {
    // ignore storage quota errors
  }
}

export function clearLastPrinterDevice(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(SAVED_DEVICE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

const DEFAULT_SETTINGS: ThermalPrinterSettings = {
  autoPrint: false,
  baudRate: 9600,
  paperChars: 32,
  footerNote: "Terima kasih atas kunjungan Anda!",
};

// Known BLE GATT service UUIDs used by RPP02N / Rongta / VSC / Eppos 58mm thermal printers
const THERMAL_BLE_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "00001101-0000-1000-8000-00805f9b34fb",
];

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

export function loadPrinterSettings(): ThermalPrinterSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      autoPrint: Boolean(parsed.autoPrint),
      baudRate: Number(parsed.baudRate) || 9600,
      paperChars: parsed.paperChars === 48 ? 48 : 32,
      footerNote:
        typeof parsed.footerNote === "string" && parsed.footerNote.trim()
          ? parsed.footerNote.trim()
          : DEFAULT_SETTINGS.footerNote,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function savePrinterSettings(partial: Partial<ThermalPrinterSettings>): ThermalPrinterSettings {
  const next: ThermalPrinterSettings = { ...loadPrinterSettings(), ...partial };
  if (typeof window !== "undefined") {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

function sanitizeAscii(input: string): string {
  return (input || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatRupiahPlain(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return n < 0 ? `-Rp${abs}` : `Rp${abs}`;
}

function formatDateWib(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) return "-";
  const formatted = dt.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${sanitizeAscii(formatted)} WIB`;
}

function wrapText(text: string, width: number): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      if (word.length <= width) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += width) {
          lines.push(word.slice(i, i + width));
        }
      }
    } else if (current.length + 1 + word.length <= width) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= width) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += width) {
          const chunk = word.slice(i, i + width);
          if (i + width < word.length) lines.push(chunk);
          else current = chunk;
        }
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function padColumns(left: string, right: string, width: number): string {
  const l = sanitizeAscii(left);
  const r = sanitizeAscii(right);
  const minGap = 1;
  const maxLeft = Math.max(4, width - r.length - minGap);
  const clippedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
  const spaces = Math.max(minGap, width - clippedLeft.length - r.length);
  return `${clippedLeft}${" ".repeat(spaces)}${r}`;
}

class EscPosBuilder {
  private bytes: number[] = [];

  raw(...values: number[]): this {
    this.bytes.push(...values);
    return this;
  }

  init(): this {
    // ESC @ (initialize) + ESC t 0 (PC437)
    return this.raw(ESC, 0x40, ESC, 0x74, 0x00);
  }

  align(mode: "left" | "center" | "right"): this {
    const code = mode === "center" ? 1 : mode === "right" ? 2 : 0;
    return this.raw(ESC, 0x61, code);
  }

  bold(on: boolean): this {
    return this.raw(ESC, 0x45, on ? 1 : 0);
  }

  doubleHeight(on: boolean): this {
    return this.raw(GS, 0x21, on ? 0x01 : 0x00);
  }

  line(text = ""): this {
    const clean = sanitizeAscii(text);
    for (let i = 0; i < clean.length; i++) {
      this.bytes.push(clean.charCodeAt(i) & 0x7f);
    }
    this.bytes.push(LF);
    return this;
  }

  divider(width: number, char = "-"): this {
    return this.line(char.repeat(width));
  }

  feed(lines = 3): this {
    return this.raw(ESC, 0x64, Math.max(1, Math.min(10, lines)));
  }

  cut(): this {
    // GS V 66 0: partial cut (ignored safely on RPP02N without auto-cutter)
    return this.raw(GS, 0x56, 0x42, 0x00);
  }

  build(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

export function buildEscPosReceipt(
  receipt: ThermalReceiptPayload,
  paperChars: 32 | 48 = 32
): Uint8Array {
  const b = new EscPosBuilder();
  const w = paperChars;

  b.init();

  // Header
  b.align("center").bold(true).doubleHeight(true);
  for (const ln of wrapText(receipt.storeName || "MITRA POS", w)) {
    b.line(ln);
  }
  b.doubleHeight(false).bold(false);
  if (receipt.storeAddress) {
    for (const ln of wrapText(receipt.storeAddress, w)) b.line(ln);
  }
  if (receipt.storePhone) {
    b.line(`WA: ${sanitizeAscii(receipt.storePhone)}`);
  }

  b.align("left").divider(w);

  // Metadata
  b.line(padColumns("No", receipt.receiptNumber || "-", w));
  b.line(padColumns("Tgl", formatDateWib(receipt.createdAt), w));
  if (receipt.cashierName) {
    b.line(padColumns("Kasir", receipt.cashierName, w));
  }
  if (receipt.customerName) {
    b.line(padColumns("Pelanggan", receipt.customerName, w));
  }
  if (receipt.fulfillmentLabel) {
    b.line(padColumns("Tipe", receipt.fulfillmentLabel, w));
  } else if (receipt.tableNumber) {
    b.line(padColumns("Meja", receipt.tableNumber, w));
  }
  if (receipt.courierName) {
    b.line(padColumns("Kurir", receipt.courierName, w));
  }
  if (receipt.waybillId) {
    b.line(padColumns("Resi", receipt.waybillId, w));
  }
  if (receipt.deliveryAddress) {
    for (const ln of wrapText(`Alamat: ${receipt.deliveryAddress}`, w)) {
      b.line(ln);
    }
  }

  b.divider(w);

  // Items
  for (const item of receipt.items) {
    for (const ln of wrapText(item.name, w)) {
      b.line(ln);
    }
    const qtyStr = Number.isInteger(item.quantity)
      ? String(item.quantity)
      : item.quantity.toFixed(2).replace(/\.?0+$/, "");
    const leftDetail = `  ${qtyStr} x ${formatRupiahPlain(item.unitPrice)}`;
    const rightSub = formatRupiahPlain(item.subtotal);
    b.line(padColumns(leftDetail, rightSub, w));
    if (item.notes) {
      for (const ln of wrapText(`  Catatan: ${item.notes}`, w)) {
        b.line(ln);
      }
    }
  }

  b.divider(w);

  // Totals
  if (receipt.shippingFee && receipt.shippingFee > 0) {
    b.line(padColumns("Ongkir", formatRupiahPlain(receipt.shippingFee), w));
  }
  if (receipt.discountAmount && receipt.discountAmount > 0) {
    b.line(padColumns("Diskon", formatRupiahPlain(-receipt.discountAmount), w));
  }

  b.bold(true).doubleHeight(true);
  b.line(padColumns("TOTAL", formatRupiahPlain(receipt.totalAmount), w));
  b.doubleHeight(false).bold(false);

  if (receipt.paymentMethod) {
    b.line(padColumns("Bayar", receipt.paymentMethod.toUpperCase(), w));
  }
  if (
    receipt.paymentMethod?.toLowerCase() === "cash" &&
    typeof receipt.cashReceived === "number" &&
    receipt.cashReceived > 0
  ) {
    b.line(padColumns("Tunai", formatRupiahPlain(receipt.cashReceived), w));
    b.line(
      padColumns("Kembali", formatRupiahPlain(receipt.changeAmount || 0), w)
    );
  }

  if (receipt.pointsEarned && receipt.pointsEarned > 0) {
    b.divider(w);
    b.line(padColumns("Poin Didapat", `+${receipt.pointsEarned} pts`, w));
    if (typeof receipt.customerPoints === "number") {
      b.line(padColumns("Saldo Poin", `${receipt.customerPoints} pts`, w));
    }
  }

  b.divider(w);

  // Footer
  b.align("center");
  const footer = receipt.footerNote || loadPrinterSettings().footerNote;
  for (const ln of wrapText(footer, w)) {
    b.line(ln);
  }
  b.line("Powered by MITRA POS");
  b.feed(4).cut();

  return b.build();
}

export function buildEscPosTestPrint(
  storeName: string,
  paperChars: 32 | 48 = 32
): Uint8Array {
  return buildEscPosReceipt(
    {
      storeName: storeName || "MITRA POS",
      receiptNumber: "TEST-RPP02N",
      createdAt: new Date().toISOString(),
      customerName: "Tes Printer Termal 58mm",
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
      footerNote: "Koneksi Printer RPP02N Siap!",
    },
    paperChars
  );
}

function escapeHtml(input: string): string {
  return (input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function printViaBrowser58mm(receipt: ThermalReceiptPayload): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const itemsHtml = receipt.items
    .map((it) => {
      const qty = Number.isInteger(it.quantity)
        ? String(it.quantity)
        : it.quantity.toFixed(2).replace(/\.?0+$/, "");
      return `
        <div class="item">
          <div class="item-name">${escapeHtml(it.name)}</div>
          <div class="row">
            <span>${qty} x ${formatRupiahPlain(it.unitPrice)}</span>
            <span>${formatRupiahPlain(it.subtotal)}</span>
          </div>
          ${it.notes ? `<div class="note">Catatan: ${escapeHtml(it.notes)}</div>` : ""}
        </div>
      `;
    })
    .join("");

  const footer = receipt.footerNote || loadPrinterSettings().footerNote;

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Struk ${escapeHtml(receipt.receiptNumber)}</title>
  <style>
    @page { size: 58mm auto; margin: 0; }
    * { box-sizing: border-box; }
    body {
      width: 54mm;
      margin: 0 auto;
      padding: 4mm 2mm 8mm;
      font-family: "Courier New", Courier, monospace;
      font-size: 11px;
      line-height: 1.35;
      color: #000;
      background: #fff;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .store { font-size: 14px; font-weight: 700; text-transform: uppercase; }
    .div { border-top: 1px dashed #000; margin: 5px 0; }
    .row { display: flex; justify-content: space-between; gap: 6px; }
    .row span:last-child { text-align: right; white-space: nowrap; }
    .item { margin-bottom: 4px; }
    .item-name { font-weight: 600; word-break: break-word; }
    .note { font-size: 10px; padding-left: 6px; }
    .total { font-size: 13px; font-weight: 700; }
    .small { font-size: 10px; }
  </style>
</head>
<body>
  <div class="center">
    <div class="store">${escapeHtml(receipt.storeName || "MITRA POS")}</div>
    ${receipt.storeAddress ? `<div class="small">${escapeHtml(receipt.storeAddress)}</div>` : ""}
    ${receipt.storePhone ? `<div class="small">WA: ${escapeHtml(receipt.storePhone)}</div>` : ""}
  </div>
  <div class="div"></div>
  <div class="row"><span>No</span><span>${escapeHtml(receipt.receiptNumber || "-")}</span></div>
  <div class="row"><span>Tgl</span><span>${escapeHtml(formatDateWib(receipt.createdAt))}</span></div>
  ${receipt.cashierName ? `<div class="row"><span>Kasir</span><span>${escapeHtml(receipt.cashierName)}</span></div>` : ""}
  ${receipt.customerName ? `<div class="row"><span>Pelanggan</span><span>${escapeHtml(receipt.customerName)}</span></div>` : ""}
  ${
    receipt.fulfillmentLabel
      ? `<div class="row"><span>Tipe</span><span>${escapeHtml(receipt.fulfillmentLabel)}</span></div>`
      : receipt.tableNumber
      ? `<div class="row"><span>Meja</span><span>${escapeHtml(receipt.tableNumber)}</span></div>`
      : ""
  }
  ${receipt.courierName ? `<div class="row"><span>Kurir</span><span>${escapeHtml(receipt.courierName)}</span></div>` : ""}
  ${receipt.waybillId ? `<div class="row"><span>Resi</span><span>${escapeHtml(receipt.waybillId)}</span></div>` : ""}
  ${receipt.deliveryAddress ? `<div class="small">Alamat: ${escapeHtml(receipt.deliveryAddress)}</div>` : ""}
  <div class="div"></div>
  ${itemsHtml}
  <div class="div"></div>
  ${receipt.shippingFee && receipt.shippingFee > 0 ? `<div class="row"><span>Ongkir</span><span>${formatRupiahPlain(receipt.shippingFee)}</span></div>` : ""}
  ${receipt.discountAmount && receipt.discountAmount > 0 ? `<div class="row"><span>Diskon</span><span>${formatRupiahPlain(-receipt.discountAmount)}</span></div>` : ""}
  <div class="row total"><span>TOTAL</span><span>${formatRupiahPlain(receipt.totalAmount)}</span></div>
  ${receipt.paymentMethod ? `<div class="row"><span>Bayar</span><span>${escapeHtml(receipt.paymentMethod.toUpperCase())}</span></div>` : ""}
  ${
    receipt.paymentMethod?.toLowerCase() === "cash" &&
    typeof receipt.cashReceived === "number" &&
    receipt.cashReceived > 0
      ? `<div class="row"><span>Tunai</span><span>${formatRupiahPlain(receipt.cashReceived)}</span></div>
         <div class="row"><span>Kembali</span><span>${formatRupiahPlain(receipt.changeAmount || 0)}</span></div>`
      : ""
  }
  ${
    receipt.pointsEarned && receipt.pointsEarned > 0
      ? `<div class="div"></div>
         <div class="row"><span>Poin Didapat</span><span>+${receipt.pointsEarned} pts</span></div>
         ${typeof receipt.customerPoints === "number" ? `<div class="row"><span>Saldo Poin</span><span>${receipt.customerPoints} pts</span></div>` : ""}`
      : ""
  }
  <div class="div"></div>
  <div class="center small">
    <div>${escapeHtml(footer)}</div>
    <div>Powered by MITRA POS</div>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  };

  setTimeout(triggerPrint, 250);
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type StatusListener = (status: ThermalPrinterStatus) => void;

class ThermalPrinterManager {
  private transport: ThermalTransport = null;
  private deviceName = "";
  private reconnecting = false;
  private autoReconnectPromise: Promise<boolean> | null = null;

  // Web Bluetooth
  private bleDevice: any = null;
  private bleCharacteristic: any = null;

  // Web Serial (Windows Bluetooth SPP COM / USB Serial)
  private serialPort: any = null;

  // WebUSB
  private usbDevice: any = null;
  private usbEndpointOut: number | null = null;
  private usbInterfaceNumber = 0;

  private listeners = new Set<StatusListener>();

  constructor() {
    if (typeof window !== "undefined") {
      const releaseHardwareOnUnload = () => {
        // Release COM/GATT handle cleanly before reload so the next page can immediately reconnect
        try {
          if (this.bleDevice?.gatt?.connected) {
            this.bleDevice.gatt.disconnect();
          }
        } catch {
          // ignore
        }
        try {
          if (this.serialPort) {
            void this.serialPort.close();
          }
        } catch {
          // ignore
        }
      };
      window.addEventListener("pagehide", releaseHardwareOnUnload);
      window.addEventListener("beforeunload", releaseHardwareOnUnload);
    }
  }

  getStatus(): ThermalPrinterStatus {
    return {
      connected: Boolean(this.transport),
      reconnecting: this.reconnecting,
      transport: this.transport,
      deviceName: this.deviceName,
      savedDevice: loadSavedPrinterDevice(),
    };
  }

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getStatus();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  getCapabilities() {
    if (typeof navigator === "undefined") {
      return { bluetooth: false, serial: false, usb: false };
    }
    const nav = navigator as any;
    return {
      bluetooth: Boolean(nav.bluetooth),
      serial: Boolean(nav.serial),
      usb: Boolean(nav.usb),
    };
  }

  async disconnect(options?: { forget?: boolean }): Promise<void> {
    try {
      if (this.bleDevice?.gatt?.connected) {
        this.bleDevice.gatt.disconnect();
      }
    } catch {
      // ignore
    }
    try {
      if (this.serialPort) {
        await this.serialPort.close();
      }
    } catch {
      // ignore
    }
    try {
      if (this.usbDevice?.opened) {
        await this.usbDevice.close();
      }
    } catch {
      // ignore
    }

    if (options?.forget) {
      clearLastPrinterDevice();
    }

    this.bleDevice = null;
    this.bleCharacteristic = null;
    this.serialPort = null;
    this.usbDevice = null;
    this.usbEndpointOut = null;
    this.transport = null;
    this.deviceName = "";
    this.emit();
  }

  private async attachBleDevice(device: any): Promise<ThermalPrinterStatus> {
    const server = await device.gatt.connect();
    let writableChar: any = null;

    // 1. Try known thermal printer services first
    for (const uuid of THERMAL_BLE_SERVICES) {
      try {
        const service = await server.getPrimaryService(uuid);
        const chars = await service.getCharacteristics();
        const found = chars.find(
          (c: any) => c.properties?.writeWithoutResponse || c.properties?.write
        );
        if (found) {
          writableChar = found;
          break;
        }
      } catch {
        // Service not present on this device
      }
    }

    // 2. Fallback: scan all exposed primary services
    if (!writableChar) {
      try {
        const services = await server.getPrimaryServices();
        for (const service of services) {
          const chars = await service.getCharacteristics();
          const found = chars.find(
            (c: any) => c.properties?.writeWithoutResponse || c.properties?.write
          );
          if (found) {
            writableChar = found;
            break;
          }
        }
      } catch {
        // ignore
      }
    }

    if (!writableChar) {
      try {
        device.gatt.disconnect();
      } catch {
        // ignore
      }
      throw new Error(
        "Characteristic tulis ESC/POS tidak ditemukan pada perangkat Bluetooth ini. Jika RPP02N memakai Bluetooth Classic, pairing di Windows Settings (PIN 0000) lalu hubungkan lewat Serial COM."
      );
    }

    device.addEventListener("gattserverdisconnected", () => {
      if (this.bleDevice === device) {
        this.bleDevice = null;
        this.bleCharacteristic = null;
        this.transport = null;
        this.deviceName = "";
        this.emit();
      }
    });

    const displayName = device.name || "RPP02N Bluetooth";
    this.bleDevice = device;
    this.bleCharacteristic = writableChar;
    this.transport = "bluetooth";
    this.deviceName = displayName;
    saveLastPrinterDevice({
      transport: "bluetooth",
      deviceName: displayName,
      bleDeviceId: device.id || undefined,
      bleDeviceName: device.name || undefined,
    });
    this.emit();
    return this.getStatus();
  }

  async connectBluetooth(preferredName?: string): Promise<ThermalPrinterStatus> {
    const nav = navigator as any;
    if (!nav?.bluetooth) {
      throw new Error(
        "Browser ini belum mendukung Web Bluetooth. Gunakan Chrome/Edge atau pilih koneksi Serial COM / Browser 58mm."
      );
    }

    await this.disconnect();

    let device: any;
    const prefix = (preferredName || "").trim();
    if (prefix) {
      try {
        device = await nav.bluetooth.requestDevice({
          filters: [{ namePrefix: prefix }],
          optionalServices: THERMAL_BLE_SERVICES,
        });
      } catch (err: any) {
        if (err?.name === "NotFoundError") {
          throw err;
        }
        device = await nav.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: THERMAL_BLE_SERVICES,
        });
      }
    } else {
      device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: THERMAL_BLE_SERVICES,
      });
    }

    return await this.attachBleDevice(device);
  }

  async connectSerial(baudRate?: number): Promise<ThermalPrinterStatus> {
    const nav = navigator as any;
    if (!nav?.serial) {
      throw new Error(
        "Browser ini belum mendukung Web Serial API. Gunakan Google Chrome atau Microsoft Edge versi desktop."
      );
    }

    await this.disconnect();

    const rate = baudRate || loadPrinterSettings().baudRate || 9600;
    const port = await nav.serial.requestPort();
    return await this.openSerialPort(port, rate);
  }

  private async openSerialPort(port: any, rate: number): Promise<ThermalPrinterStatus> {
    if (!port.readable && !port.writable) {
      await port.open({
        baudRate: rate,
        dataBits: 8,
        stopBits: 1,
        parity: "none",
        flowControl: "none",
      });
    }

    port.addEventListener?.("disconnect", () => {
      if (this.serialPort === port) {
        this.serialPort = null;
        this.transport = null;
        this.deviceName = "";
        this.emit();
      }
    });

    const displayName = `RPP02N Bluetooth (${rate} bps)`;
    this.serialPort = port;
    this.transport = "serial";
    this.deviceName = displayName;
    saveLastPrinterDevice({
      transport: "serial",
      deviceName: displayName,
    });
    this.emit();
    return this.getStatus();
  }

  async tryAutoReconnectBluetooth(saved?: SavedThermalDevice | null): Promise<boolean> {
    if (this.transport) return true;
    if (typeof navigator === "undefined") return false;
    const nav = navigator as any;
    if (!nav?.bluetooth?.getDevices) return false;
    try {
      const devices: any[] = await nav.bluetooth.getDevices();
      if (!devices || devices.length === 0) return false;

      const sorted = [...devices].sort((a, b) => {
        const aMatch =
          (saved?.bleDeviceId && a.id === saved.bleDeviceId) ||
          (saved?.bleDeviceName && a.name === saved.bleDeviceName)
            ? 0
            : 1;
        const bMatch =
          (saved?.bleDeviceId && b.id === saved.bleDeviceId) ||
          (saved?.bleDeviceName && b.name === saved.bleDeviceName)
            ? 0
            : 1;
        return aMatch - bMatch;
      });

      for (const device of sorted) {
        try {
          if (typeof device.watchAdvertisements === "function") {
            try {
              const ac = new AbortController();
              const timer = setTimeout(() => ac.abort(), 1500);
              await device.watchAdvertisements({ signal: ac.signal });
              clearTimeout(timer);
            } catch {
              // continue to direct gatt.connect()
            }
          }
          await this.attachBleDevice(device);
          return true;
        } catch {
          // Try next paired device
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  async tryAutoReconnectSerial(): Promise<boolean> {
    if (this.transport) return true;
    if (typeof navigator === "undefined") return false;
    const nav = navigator as any;
    if (!nav?.serial?.getPorts) return false;
    try {
      const ports: any[] = await nav.serial.getPorts();
      if (!ports || ports.length === 0) return false;
      const rate = loadPrinterSettings().baudRate || 9600;
      // Retry up to 3 times because Windows Bluetooth SPP COM ports can take ~500-1200ms to release after page reload
      const retryDelays = [0, 700, 1500];
      for (const waitMs of retryDelays) {
        if (this.transport) return true;
        if (waitMs > 0) await delay(waitMs);
        for (const port of ports) {
          try {
            await this.openSerialPort(port, rate);
            return true;
          } catch {
            // Port may still be releasing from previous page instance
          }
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  async tryAutoReconnect(): Promise<boolean> {
    if (this.transport) return true;
    if (this.autoReconnectPromise) return this.autoReconnectPromise;

    const saved = loadSavedPrinterDevice();
    this.autoReconnectPromise = (async () => {
      this.reconnecting = true;
      this.emit();
      try {
        if (saved?.transport === "bluetooth") {
          if (await this.tryAutoReconnectBluetooth(saved)) return true;
          if (await this.tryAutoReconnectSerial()) return true;
          return false;
        }
        if (saved?.transport === "serial") {
          if (await this.tryAutoReconnectSerial()) return true;
          if (await this.tryAutoReconnectBluetooth(saved)) return true;
          return false;
        }
        // No saved device preference: still reconnect previously granted Serial/BLE ports if any
        if (await this.tryAutoReconnectSerial()) return true;
        if (await this.tryAutoReconnectBluetooth(null)) return true;
        return false;
      } finally {
        this.reconnecting = false;
        this.autoReconnectPromise = null;
        this.emit();
      }
    })();

    return this.autoReconnectPromise;
  }

  async reconnectSaved(): Promise<ThermalPrinterStatus> {
    if (this.transport) return this.getStatus();
    const ok = await this.tryAutoReconnect();
    if (ok) return this.getStatus();

    const saved = loadSavedPrinterDevice();
    const caps = this.getCapabilities();
    if (saved?.transport === "bluetooth" && caps.bluetooth) {
      return await this.connectBluetooth(saved.bleDeviceName);
    }
    if (saved?.transport === "serial" && caps.serial) {
      return await this.connectSerial();
    }
    if (caps.serial) return await this.connectSerial();
    if (caps.bluetooth) return await this.connectBluetooth();
    throw new Error("Browser ini belum mendukung koneksi Bluetooth/Serial printer.");
  }

  async connectUsb(): Promise<ThermalPrinterStatus> {
    const nav = navigator as any;
    if (!nav?.usb) {
      throw new Error(
        "Browser ini belum mendukung WebUSB. Gunakan Chrome/Edge atau pilih Serial COM / Browser 58mm."
      );
    }

    await this.disconnect();

    let device: any;
    try {
      device = await nav.usb.requestDevice({
        filters: [{ classCode: 7 }], // USB Printer Class
      });
    } catch {
      device = await nav.usb.requestDevice({ filters: [] });
    }

    await device.open();
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    let ifaceNum = 0;
    let outEp: number | null = null;
    for (const iface of device.configuration.interfaces || []) {
      for (const alt of iface.alternates || []) {
        const ep = (alt.endpoints || []).find((e: any) => e.direction === "out");
        if (ep) {
          ifaceNum = iface.interfaceNumber;
          outEp = ep.endpointNumber;
          break;
        }
      }
      if (outEp !== null) break;
    }

    if (outEp === null) {
      await device.close();
      throw new Error("Endpoint output USB printer tidak ditemukan.");
    }

    await device.claimInterface(ifaceNum);

    this.usbDevice = device;
    this.usbInterfaceNumber = ifaceNum;
    this.usbEndpointOut = outEp;
    this.transport = "usb";
    this.deviceName = device.productName || "RPP02N USB";
    this.emit();
    return this.getStatus();
  }

  async writeBytes(data: Uint8Array): Promise<void> {
    if (!this.transport) {
      throw new Error("Printer RPP02N belum terhubung.");
    }

    if (this.transport === "bluetooth") {
      if (!this.bleDevice?.gatt?.connected) {
        if (this.bleDevice?.gatt) {
          await this.bleDevice.gatt.connect();
        } else {
          throw new Error("Koneksi Bluetooth RPP02N terputus.");
        }
      }
      const char = this.bleCharacteristic;
      // RPP02N BLE buffer is small: 20 bytes per write + 25ms pause prevents garbled lines
      const chunkSize = 20;
      for (let offset = 0; offset < data.length; offset += chunkSize) {
        const chunk = data.slice(offset, offset + chunkSize);
        if (char.properties?.writeWithoutResponse && typeof char.writeValueWithoutResponse === "function") {
          await char.writeValueWithoutResponse(chunk);
        } else {
          await char.writeValue(chunk);
        }
        await delay(25);
      }
      return;
    }

    if (this.transport === "serial") {
      if (!this.serialPort?.writable) {
        throw new Error("Port Serial RPP02N tidak aktif. Hubungkan ulang.");
      }
      const writer = this.serialPort.writable.getWriter();
      try {
        const chunkSize = 64;
        for (let offset = 0; offset < data.length; offset += chunkSize) {
          await writer.write(data.slice(offset, offset + chunkSize));
          await delay(15);
        }
      } finally {
        writer.releaseLock();
      }
      return;
    }

    if (this.transport === "usb") {
      if (!this.usbDevice?.opened || this.usbEndpointOut === null) {
        throw new Error("Koneksi USB RPP02N terputus.");
      }
      const chunkSize = 64;
      for (let offset = 0; offset < data.length; offset += chunkSize) {
        await this.usbDevice.transferOut(
          this.usbEndpointOut,
          data.slice(offset, offset + chunkSize)
        );
        await delay(10);
      }
    }
  }

  async printReceipt(
    receipt: ThermalReceiptPayload,
    options?: { fallbackBrowser?: boolean }
  ): Promise<"thermal" | "browser"> {
    const settings = loadPrinterSettings();
    if (this.transport) {
      const payload = buildEscPosReceipt(receipt, settings.paperChars);
      await this.writeBytes(payload);
      return "thermal";
    }
    if (options?.fallbackBrowser) {
      printViaBrowser58mm(receipt);
      return "browser";
    }
    throw new Error("Printer RPP02N belum terhubung.");
  }

  async connectAndPrintReceipt(
    receipt: ThermalReceiptPayload
  ): Promise<"thermal" | "browser"> {
    const settings = loadPrinterSettings();
    if (!this.transport) {
      // 1. Try silent auto-reconnect to saved Serial COM or paired BLE device
      const reconnected = await this.tryAutoReconnect();
      if (!reconnected) {
        const saved = loadSavedPrinterDevice();
        const caps = this.getCapabilities();
        if (saved?.transport === "bluetooth" && caps.bluetooth) {
          await this.connectBluetooth(saved.bleDeviceName);
        } else if (saved?.transport === "serial" && caps.serial) {
          await this.connectSerial(settings.baudRate);
        } else if (caps.serial) {
          await this.connectSerial(settings.baudRate);
        } else if (caps.bluetooth) {
          await this.connectBluetooth();
        } else {
          printViaBrowser58mm(receipt);
          return "browser";
        }
      }
    }
    const payload = buildEscPosReceipt(receipt, settings.paperChars);
    await this.writeBytes(payload);
    return "thermal";
  }

  async printTest(storeName: string): Promise<void> {
    const settings = loadPrinterSettings();
    const bytes = buildEscPosTestPrint(storeName, settings.paperChars);
    await this.writeBytes(bytes);
  }
}

export const thermalPrinter = new ThermalPrinterManager();
