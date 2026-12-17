"use client";

import { useState, useEffect } from "react";
import { useAuthStore } from "@/stores/auth.store";
import { storeService } from "@/services/store.service";
import { deliveryService } from "@/services/delivery.service";
import { formatIDR } from "@/lib/utils";
import { extractAuthError } from "@/lib/password-validation";
import { ThermalPrinterControl } from "@/components/thermal-printer-control";
import { thermalPrinter, ThermalReceiptPayload } from "@/lib/thermal-printer";
import { toast } from "sonner";
import { ShoppingBag, RefreshCw, CheckCircle2, Truck, MapPin, ExternalLink, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const getCourierLogo = (code?: string | null): string | null => {
  const c = (code || "").toLowerCase();
  if (c.includes("gojek") || c.includes("gosend")) return "/couriers/gojek.png";
  if (c.includes("grab")) return "/couriers/grab.png";
  return null;
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  CONFIRMED: "Masuk",
  PREPARING: "Disiapkan",
  READY: "Siap",
  DELIVERING: "Diantar",
  PAID: "Lunas",
};

const formatOrderStatus = (status?: string | null) => {
  const key = (status || "CONFIRMED").toUpperCase();
  return ORDER_STATUS_LABELS[key] || status || "Masuk";
};

export default function PosOrdersPage() {
  const { activeTenant, user } = useAuthStore();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [dispatchingOrderId, setDispatchingOrderId] = useState<string | null>(null);
  const [printingOrderId, setPrintingOrderId] = useState<string | null>(null);

  const loadOrders = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await storeService.listOrders({ limit: 100 });
      const rawList: any[] = res?.items ?? [];
      const active = rawList.filter((o) => {
        const st = (o.status || o.order_status || "").toUpperCase();
        return st !== "COMPLETED" && st !== "CANCELLED" && st !== "PENDING_PAYMENT";
      });
      setOrders(active);
    } catch {
      if (!silent) setOrders([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    const interval = setInterval(() => loadOrders(true), 5000);
    return () => clearInterval(interval);
  }, []);

  const handleFinishOrder = async (orderId: string, custName: string) => {
    setUpdatingOrderId(orderId);
    try {
      await storeService.updateOrderStatus(orderId, "COMPLETED");
      toast.success(`Pesanan ${custName} selesai`);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menyelesaikan pesanan"));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleRejectOrder = async (orderId: string, custName: string) => {
    try {
      await storeService.updateOrderStatus(orderId, "CANCELLED");
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      toast.error(`Pesanan ${custName} ditolak`);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menolak pesanan"));
    }
  };

  const handleDispatchDriver = async (order: any) => {
    try {
      setDispatchingOrderId(order.id);
      const updated = await deliveryService.dispatchOrder(order.id);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...updated } : o)));
      toast.success(
        `Driver dipanggil untuk pesanan #${order.order_number || order.id.slice(0, 8)}`
      );
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal panggil driver"));
    } finally {
      setDispatchingOrderId(null);
    }
  };

  const handleSyncTracking = async (order: any) => {
    try {
      setDispatchingOrderId(order.id);
      const updated = await deliveryService.syncOrderTracking(order.id);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...updated } : o)));
      toast.info(`Status kurir: ${updated.delivery_status || "diproses"}`);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal cek status driver"));
    } finally {
      setDispatchingOrderId(null);
    }
  };

  const handlePrintOrder = async (order: any) => {
    const isDelivery = (order.fulfillment_method || "").toUpperCase() === "DELIVERY";
    const items = order.items || order.order_items || [];
    const tableLabel =
      !isDelivery && order.notes?.includes("Meja")
        ? order.notes.split("|")[0].trim()
        : undefined;

    const payload: ThermalReceiptPayload = {
      storeName: activeTenant?.business_name || "MITRA POS",
      storePhone: activeTenant?.store_whatsapp || undefined,
      receiptNumber: order.order_number || order.id.slice(0, 8),
      createdAt: order.created_at || new Date().toISOString(),
      cashierName: user?.full_name || user?.email || undefined,
      customerName: order.customer_name || "Pelanggan Online",
      fulfillmentLabel: isDelivery
        ? "Delivery"
        : tableLabel
        ? `Dine In (${tableLabel})`
        : "Dine In",
      courierName: isDelivery
        ? order.courier_service_name || order.courier_company || undefined
        : undefined,
      waybillId: isDelivery ? order.biteship_waybill_id || undefined : undefined,
      deliveryAddress: isDelivery ? order.delivery_address || undefined : undefined,
      items: items.map((it: any) => {
        const qty = Number(it.quantity || 1);
        const unitPrice = Number(it.unit_price || 0);
        const subtotal = Number(it.subtotal ?? unitPrice * qty);
        return {
          name: it.product_name || it.name || "Item",
          quantity: qty,
          unitPrice,
          subtotal,
        };
      }),
      shippingFee: Number(order.shipping_fee || 0) || undefined,
      discountAmount: Number(order.points_discount || 0) || undefined,
      totalAmount: Number(order.total_amount || 0),
      paymentMethod: order.payment_status === "SUCCESS" ? "LUNAS (ONLINE)" : order.payment_status || "ONLINE",
    };

    setPrintingOrderId(order.id);
    try {
      const mode = await thermalPrinter.connectAndPrintReceipt(payload);
      if (mode === "thermal") {
        toast.success(`Struk ${payload.receiptNumber} tercetak`);
      } else {
        toast.info("Browser belum mendukung printer Bluetooth, membuka cetak 58mm");
      }
    } catch (err: any) {
      if (err?.name === "NotFoundError") {
        toast.info("Pilih printer dibatalkan");
      } else {
        toast.error(err?.message || "Gagal cetak struk pesanan");
      }
    } finally {
      setPrintingOrderId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-center justify-between border-b border-slate-200 pb-4 gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-red-600" />
            <span>Pesanan Online (QR Meja &amp; Delivery)</span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Pesanan online yang perlu disiapkan
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ThermalPrinterControl storeName={activeTenant?.business_name} compact />
          <Button
            variant="outline"
            size="icon"
            onClick={() => loadOrders(false)}
            title="Muat ulang daftar pesanan"
            aria-label="Muat ulang daftar pesanan"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-red-600" : ""}`} />
          </Button>
        </div>
      </div>

      {loading && orders.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx}>
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-5 w-16 rounded-md" />
                      <Skeleton className="h-4 w-28" />
                    </div>
                    <Skeleton className="h-3.5 w-40" />
                  </div>
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <Skeleton className="h-3.5 w-36" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <div className="flex justify-between">
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <Skeleton className="h-9 flex-1 rounded-lg" />
                  <Skeleton className="h-9 flex-1 rounded-lg" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : orders.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Belum ada pesanan masuk
            </h3>
            <p className="text-xs text-slate-600 max-w-sm mx-auto">
              Semua pesanan sudah beres. Pesanan baru dari QR meja atau delivery bakal muncul otomatis di sini.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orders.map((order) => {
            const items = order.items || order.order_items || [];
            const isDelivery = (order.fulfillment_method || "").toUpperCase() === "DELIVERY";
            const isBusyDriver = dispatchingOrderId === order.id;

            return (
              <Card key={order.id} className="flex flex-col justify-between">
                <CardContent className="p-5 flex flex-col justify-between flex-1 space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          {isDelivery ? (
                            <Badge className="bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1">
                              <Truck className="h-3 w-3" />
                              Pesan Antar
                            </Badge>
                          ) : (
                            <Badge className="text-xs font-semibold">
                              {order.notes?.includes("Meja") ? order.notes.split("|")[0].trim() : "Pesanan"}
                            </Badge>
                          )}
                          <span className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                            #{order.order_number || order.id.slice(0, 8)}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-800 mt-1">
                          {order.customer_name}{" "}
                          {order.customer_phone ? (
                            <span className="font-normal text-slate-600 tabular-nums">
                              ({order.customer_phone})
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <Badge variant="warning" className="rounded-full text-[11px] font-medium">
                        {formatOrderStatus(order.status)}
                      </Badge>
                    </div>

                    {isDelivery && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                        <div className="flex items-start gap-1.5 text-slate-800">
                          <MapPin className="h-3.5 w-3.5 text-slate-600 shrink-0 mt-0.5" />
                          <span className="font-medium leading-snug">
                            {order.delivery_address || "Alamat belum tersedia"}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700 pt-1.5 border-t border-slate-200">
                          <span className="inline-flex items-center gap-1.5">
                            {getCourierLogo(order.courier_company || order.courier_service_name) && (
                              <span className="h-6 w-12 rounded bg-white border border-slate-200 inline-flex items-center justify-center px-1 py-0.5 overflow-hidden">
                                <img
                                  src={getCourierLogo(order.courier_company || order.courier_service_name)!}
                                  alt={order.courier_company || "Kurir"}
                                  className="h-full w-full object-contain"
                                />
                              </span>
                            )}
                            <span>
                              Kurir{" "}
                              <strong className="font-semibold text-slate-900">
                                {order.courier_service_name || order.courier_company || "Kurir"}
                              </strong>
                            </span>
                          </span>
                          {Number(order.shipping_fee || 0) > 0 && (
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              Ongkir {formatIDR(Number(order.shipping_fee))}
                            </span>
                          )}
                        </div>
                        {order.biteship_order_id && (
                          <div className="pt-1.5 border-t border-slate-200 space-y-0.5 text-[11px] text-slate-800">
                            <p>
                              Status kurir:{" "}
                              <strong className="capitalize font-semibold text-emerald-800">
                                {order.delivery_status || "confirmed"}
                              </strong>
                            </p>
                            {order.biteship_waybill_id && (
                              <p className="font-mono tabular-nums">Resi: {order.biteship_waybill_id}</p>
                            )}
                            {order.driver_name && (
                              <p>
                                Driver: <strong className="font-semibold">{order.driver_name}</strong>{" "}
                                {order.driver_phone ? (
                                  <span className="tabular-nums">({order.driver_phone})</span>
                                ) : null}
                              </p>
                            )}
                            {order.tracking_url && (
                              <a
                                href={order.tracking_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-slate-900 underline pt-0.5"
                              >
                                <span>Lacak Driver</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-1.5 text-xs">
                      {items.map((it: any, idx: number) => (
                        <div key={idx} className="flex justify-between gap-2 text-slate-700">
                          <span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {Number(it.quantity)}x
                            </span>{" "}
                            {it.product_name || it.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 shrink-0">
                            {formatIDR(parseFloat(it.subtotal || it.unit_price * it.quantity || 0))}
                          </span>
                        </div>
                      ))}
                    </div>

                    {order.notes && (
                      <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-700 border border-slate-200">
                        <span className="font-semibold text-slate-800">Catatan:</span> {order.notes}
                      </div>
                    )}

                    <div className="flex justify-between items-center pt-2 border-t border-slate-100 text-xs font-semibold">
                      <span className="text-slate-600">Total</span>
                      <span className="font-mono tabular-nums text-sm text-red-600 font-semibold">
                        {formatIDR(order.total_amount)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    {isDelivery && (
                      <div className="flex items-center gap-2">
                        {!order.biteship_order_id ? (
                          <Button
                            type="button"
                            disabled={isBusyDriver}
                            onClick={() => handleDispatchDriver(order)}
                            className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs"
                          >
                            <Truck className="h-3.5 w-3.5" />
                            <span>{isBusyDriver ? "Memanggil..." : "Panggil Driver"}</span>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isBusyDriver}
                            onClick={() => handleSyncTracking(order)}
                            className="w-full text-xs"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isBusyDriver ? "animate-spin" : ""}`} />
                            <span>{isBusyDriver ? "Mengecek..." : "Cek Status Driver"}</span>
                          </Button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={printingOrderId === order.id}
                        onClick={() => handlePrintOrder(order)}
                        title="Cetak struk ke printer RPP02N (58mm)"
                        className="px-3"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>{printingOrderId === order.id ? "Cetak..." : "Struk"}</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRejectOrder(order.id, order.customer_name)}
                        className="flex-1 hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                      >
                        Tolak
                      </Button>
                      <Button
                        variant="success"
                        size="sm"
                        onClick={() => handleFinishOrder(order.id, order.customer_name)}
                        disabled={updatingOrderId === order.id}
                        className="flex-1"
                      >
                        Selesai
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
