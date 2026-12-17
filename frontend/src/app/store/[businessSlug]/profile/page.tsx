"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { storeService, StorefrontResponse } from "@/services/store.service";
import { useCustomerStore } from "@/stores/customer.store";
import { CustomerHistoryOrder, StoreVoucher } from "@/types/api";
import { formatIDR } from "@/lib/utils";
import { StoreNotFound } from "@/components/store-not-found";
import { StoreWhatsAppLogin } from "@/components/store-wa-login";
import { LocationPinPicker, PickedLocation } from "@/components/location-pin-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  User,
  Phone,
  Lock,
  Eye,
  EyeOff,
  ShoppingBag,
  Coins,
  Tag,
  History,
  Clock,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ArrowLeft,
  RefreshCw,
  ChevronRight,
  Store,
  Package,
  ExternalLink,
  Receipt,
  CreditCard,
  Copy,
  Check,
  X,
  MapPin,
  Users,
  Truck,
} from "lucide-react";

export default function CustomerProfilePage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const resolvedParams = use(params);
  const businessSlug = resolvedParams.businessSlug;
  const router = useRouter();

  const { customer, setCustomer, logoutCustomer, hydrateCustomer } =
    useCustomerStore();

  const [storeInfo, setStoreInfo] = useState<StorefrontResponse | null>(null);
  const [loadingStore, setLoadingStore] = useState(true);
  const [storeNotFound, setStoreNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState<"orders" | "address" | "vouchers" | "account">("orders");

  // Saved Delivery Address & Map Pin State
  const [savedAddress, setSavedAddress] = useState("");
  const [savedPostalCode, setSavedPostalCode] = useState("");
  const [savedDeliveryNote, setSavedDeliveryNote] = useState("");
  const [savedLat, setSavedLat] = useState<number | null>(null);
  const [savedLng, setSavedLng] = useState<number | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);

  // Orders State
  const [activeOrders, setActiveOrders] = useState<CustomerHistoryOrder[]>([]);
  const [pastOrders, setPastOrders] = useState<CustomerHistoryOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [checkingPaymentId, setCheckingPaymentId] = useState<string | null>(null);
  const [vouchers, setVouchers] = useState<StoreVoucher[]>([]);

  // Payment Modal & Core API States
  type PaymentMethodKey = "qris" | "bca_va" | "bni_va" | "bri_va" | "mandiri";
  const [payingOrder, setPayingOrder] = useState<CustomerHistoryOrder | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethodKey>("qris");
  const [paymentDrawerOpen, setPaymentDrawerOpen] = useState(false);
  const [chargingPayment, setChargingPayment] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [paymentCountdown, setPaymentCountdown] = useState<number>(1800);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [activeCorePayment, setActiveCorePayment] = useState<{
    orderId: string;
    orderNumber: string;
    total: number;
    phone: string;
    table: string;
    method: PaymentMethodKey;
    chargeData: any;
  } | null>(null);

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    hydrateCustomer(businessSlug);
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get("tab");
      if (tabParam === "address" || tabParam === "vouchers" || tabParam === "account" || tabParam === "orders") {
        setActiveTab(tabParam);
      }
    }
  }, [hydrateCustomer, businessSlug]);

  useEffect(() => {
    if (!customer) return;
    setSavedAddress(customer.saved_address || "");
    setSavedPostalCode(customer.saved_postal_code || "");
    setSavedDeliveryNote(customer.saved_delivery_note || "");
    setSavedLat(customer.saved_latitude ?? null);
    setSavedLng(customer.saved_longitude ?? null);
  }, [customer]);

  const handleSaveDeliveryAddress = async (override?: Partial<PickedLocation>) => {
    const addr = (override?.address ?? savedAddress).trim();
    const postal = (override?.postal_code ?? savedPostalCode).trim();
    const latVal = override?.latitude ?? savedLat;
    const lngVal = override?.longitude ?? savedLng;

    if (!addr || addr.length < 8) {
      toast.error("Isi alamat minimal 8 huruf ya. Kamu bisa pilih di peta atau ketik langsung.");
      return;
    }
    try {
      setSavingAddress(true);
      const res = await storeService.updateCustomerProfile(businessSlug, {
        saved_address: addr,
        saved_postal_code: postal || "",
        saved_latitude: latVal ?? undefined,
        saved_longitude: lngVal ?? undefined,
        saved_delivery_note: savedDeliveryNote.trim(),
      });
      if (res.customer) {
        setCustomer(res.customer, undefined, businessSlug);
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(
          `mitra_saved_delivery_${businessSlug}`,
          JSON.stringify({
            address: addr,
            postal_code: postal,
            latitude: latVal,
            longitude: lngVal,
            delivery_note: savedDeliveryNote.trim(),
          })
        );
      }
      toast.success("Alamat dan titik lokasi sudah disimpan.");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Belum bisa simpan alamat sekarang.");
    } finally {
      setSavingAddress(false);
    }
  };

  // Load store info
  const deliveryEnabled = Boolean(storeInfo?.delivery_enabled);

  useEffect(() => {
    setLoadingStore(true);
    setStoreNotFound(false);
    storeService
      .getStorefront(businessSlug)
      .then((data) => {
        setStoreInfo(data);
        setStoreNotFound(false);
        if (!data?.delivery_enabled) {
          setActiveTab((prev) => (prev === "address" ? "orders" : prev));
        }
      })
      .catch(() => {
        setStoreInfo(null);
        setStoreNotFound(true);
      })
      .finally(() => setLoadingStore(false));
  }, [businessSlug]);

  // Load customer orders & vouchers when customer is available
  const fetchCustomerData = async (silent = false) => {
    if (!customer?.phone && !customer?.id) return;
    try {
      if (!silent) setLoadingOrders(true);
      const [orderRes, profileRes] = await Promise.all([
        storeService.getCustomerOrders(businessSlug, {
          phone: customer.phone,
          customer_id: customer.id,
        }),
        storeService.getCustomerProfile(businessSlug, {
          phone: customer.phone,
          customer_id: customer.id,
        }),
      ]);

      setActiveOrders(orderRes.active_orders || []);
      setPastOrders(orderRes.past_orders || []);
      if (profileRes.customer) {
        setCustomer(profileRes.customer, undefined, businessSlug);
      }
      if (profileRes.vouchers) {
        setVouchers(profileRes.vouchers);
      }
    } catch (err: any) {
      if (!silent) console.error("Failed to load customer orders:", err);
    } finally {
      if (!silent) setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (customer && storeInfo) {
      fetchCustomerData();
    }
  }, [customer?.phone, customer?.id, storeInfo]);

  // Auto-refresh active orders every 12s so live delivery tracking updates without manual reload
  useEffect(() => {
    if (!customer || !storeInfo || activeTab !== "orders" || activeOrders.length === 0) {
      return;
    }
    const interval = setInterval(() => {
      fetchCustomerData(true);
    }, 12000);
    return () => clearInterval(interval);
  }, [customer?.phone, customer?.id, storeInfo, activeTab, activeOrders.length]);

  const handleCheckPayment = async (orderId: string) => {
    try {
      setCheckingPaymentId(orderId);
      const res = await storeService.syncOrderPayment(orderId);
      if (res.status === "CONFIRMED" || res.payment_status === "SUCCESS") {
        toast.success(`Pembayaran ${res.order_number} sudah dikonfirmasi.`);
      } else {
        toast.info(`Status terbaru: ${res.payment_status || res.status}`);
      }
      await fetchCustomerData();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Belum bisa cek status pembayaran sekarang.");
    } finally {
      setCheckingPaymentId(null);
    }
  };

  // Auto-polling for activeCorePayment in profile
  useEffect(() => {
    if (!activeCorePayment) return;

    const timer = setInterval(() => {
      setPaymentCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    const poller = setInterval(async () => {
      try {
        const res = await storeService.syncOrderPayment(activeCorePayment.orderId);
        if (res.status === "CONFIRMED" || res.payment_status === "SUCCESS") {
          clearInterval(poller);
          clearInterval(timer);
          setActiveCorePayment(null);
          toast.success("Pembayaran sudah diterima.");
          await fetchCustomerData();
        }
      } catch {
        // Silently catch polling errors
      }
    }, 2500);

    return () => {
      clearInterval(timer);
      clearInterval(poller);
    };
  }, [activeCorePayment]);

  const handleManualCheckPayment = async () => {
    if (!activeCorePayment) return;
    setCheckingStatus(true);
    try {
      const res = await storeService.syncOrderPayment(activeCorePayment.orderId);
      if (res.status === "CONFIRMED" || res.payment_status === "SUCCESS") {
        setActiveCorePayment(null);
        toast.success("Pembayaran sudah diterima.");
        await fetchCustomerData();
      } else {
        toast.info("Pembayaran belum masuk. Selesaikan bayar lewat m-banking atau e-wallet ya.");
      }
    } catch {
      toast.error("Belum bisa cek status pembayaran sekarang.");
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleInitiatePayment = (order: CustomerHistoryOrder) => {
    setPayingOrder(order);
    setSelectedPaymentMethod("qris");
    setPaymentDrawerOpen(true);
  };

  const handleExecutePayment = async () => {
    if (!payingOrder) return;
    setChargingPayment(true);
    try {
      const chargeRes = await storeService.chargeCoreApiPayment(payingOrder.id, {
        payment_method: selectedPaymentMethod,
      });

      setActiveCorePayment({
        orderId: payingOrder.id,
        orderNumber: payingOrder.order_number,
        total: payingOrder.total_amount,
        phone: customer?.phone || "",
        table: payingOrder.table_number || "-",
        method: selectedPaymentMethod,
        chargeData: chargeRes,
      });
      setPaymentCountdown(1800);
      setPaymentDrawerOpen(false);
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Belum bisa proses pembayaran. Coba lagi sebentar ya.";
      toast.error(msg);
    } finally {
      setChargingPayment(false);
    }
  };

  const handleCopyText = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    toast.success(`${fieldName} tersalin.`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const formatCountdown = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const storeDisplayName =
    storeInfo?.business_name ||
    storeInfo?.business?.name ||
    businessSlug.replace(/-/g, " ").toUpperCase();

  const accentColor =
    storeInfo?.business?.store_accent_color ||
    storeInfo?.store_accent_color ||
    storeInfo?.accent_color ||
    "#dc2626";

  const getStatusBadge = (
    status: string,
    label: string,
    fulfillmentMethod?: string
  ) => {
    const isDelivery = (fulfillmentMethod || "").toUpperCase() === "DELIVERY";
    switch (status) {
      case "READY":
        return (
          <Badge variant="success" className="gap-1 rounded-full">
            <CheckCircle2 className="h-3 w-3" />
            <span>{label}</span>
          </Badge>
        );
      case "PREPARING":
        return (
          <Badge variant="warning" className="gap-1 rounded-full">
            {isDelivery ? (
              <Truck className="h-3 w-3" />
            ) : (
              <Package className="h-3 w-3" />
            )}
            <span>{label}</span>
          </Badge>
        );
      case "CONFIRMED":
        return (
          <Badge variant="secondary" className="gap-1 rounded-full bg-blue-100 text-blue-800">
            <CheckCircle2 className="h-3 w-3" />
            <span>{label}</span>
          </Badge>
        );
      case "PENDING_PAYMENT":
        return (
          <Badge variant="destructive" className="gap-1 rounded-full">
            <Clock className="h-3 w-3" />
            <span>{label}</span>
          </Badge>
        );
      case "COMPLETED":
        return (
          <Badge variant="secondary" className="gap-1 rounded-full">
            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
            <span>{label}</span>
          </Badge>
        );
      case "CANCELLED":
        return (
          <Badge variant="secondary" className="gap-1 rounded-full line-through text-slate-500">
            <span>{label}</span>
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="gap-1 rounded-full">
            <span>{label}</span>
          </Badge>
        );
    }
  };

  if (!loadingStore && (storeNotFound || !storeInfo)) {
    return <StoreNotFound slug={businessSlug} />;
  }

  return (
    <div className="min-h-screen bg-[#E5E5EA] font-sans text-slate-900 flex justify-center">
      <div className="w-full max-w-[430px] min-h-screen bg-[#F2F2F7] shadow-sm flex flex-col relative pb-20">
        {/* iOS TOP BAR */}
        <header className="sticky top-0 z-40 h-12 bg-[#F2F2F7]/92 backdrop-blur-md border-b border-black/[0.06] px-4 flex items-center justify-between">
          <Link
            href={`/store/${businessSlug}`}
            style={{ color: accentColor }}
            className="flex items-center gap-1 text-[13px] font-semibold hover:opacity-80 transition-opacity"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Menu</span>
          </Link>
          <div className="text-center">
            <h1 className="text-[14px] font-semibold text-slate-900 leading-tight">
              Profil &amp; Pesanan
            </h1>
            <span className="text-[10px] text-slate-500 font-medium block leading-none">
              {storeDisplayName}
            </span>
          </div>
          {customer && (
            <button
              onClick={() => fetchCustomerData(false)}
              disabled={loadingOrders}
              className="p-1.5 rounded-full hover:bg-black/[0.05] text-slate-700"
              title="Refresh Data"
            >
              <RefreshCw
                style={loadingOrders ? { color: accentColor } : {}}
                className={`h-4 w-4 ${loadingOrders ? "animate-spin" : ""}`}
              />
            </button>
          )}
          {!customer && <div className="w-6" />}
        </header>

        {/* NOT LOGGED IN STATE */}
        {!mounted || loadingStore ? (
          <div className="p-4 space-y-3">
            <Skeleton className="h-20 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </div>
        ) : !customer ? (
          <div className="p-4 space-y-4">
            <div className="text-center py-4 space-y-2">
              <img
                src="/images/icons/whatsapp.svg"
                alt="WhatsApp"
                className="h-16 w-16 mx-auto rounded-2xl shadow-sm"
              />
              <h2 className="text-base font-semibold text-slate-900">
                Masuk Akun Member
              </h2>
              <p className="text-xs text-slate-600 font-medium max-w-xs mx-auto leading-relaxed">
                Masuk lewat WhatsApp buat lihat riwayat pesanan, poin, dan voucher kamu.
              </p>
            </div>

            <Card className="rounded-2xl border-slate-200 shadow-2xs">
              <CardContent className="p-4">
                <StoreWhatsAppLogin
                  businessSlug={businessSlug}
                  accentColor={accentColor}
                  onSuccess={(res) => {
                    setVouchers(res.vouchers || []);
                  }}
                />
              </CardContent>
            </Card>
          </div>
        ) : (
          /* LOGGED IN VIEW */
          <div className="flex-1 flex flex-col">
            {/* 1. PROFILE HEADER CARD */}
            <div className="p-4 pb-2">
              <div className="rounded-2xl bg-slate-900 p-5 text-white border border-white/10">
                <div className="border-b border-white/10 pb-3">
                  <span className="text-xs font-semibold text-slate-200">
                    Akun Member {storeDisplayName}
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <div
                    style={{ backgroundColor: accentColor }}
                    className="h-12 w-12 rounded-xl text-white font-semibold text-lg flex items-center justify-center border border-white/15"
                  >
                    {customer.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="space-y-0.5 flex-1 min-w-0">
                    <h2 className="text-base font-semibold truncate text-white">{customer.name}</h2>
                    <p className="font-mono tabular-nums text-xs text-slate-200">{customer.phone}</p>
                    {customer.email && (
                      <p className="text-[11px] text-slate-300 truncate">{customer.email}</p>
                    )}
                  </div>
                </div>

                {/* STATS */}
                <div className="mt-4 pt-3 border-t border-white/10 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl bg-white/10 p-2.5 border border-white/10">
                    <span className="text-[11px] text-slate-300 font-medium block">
                      Saldo poin
                    </span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-amber-300 flex items-center justify-center gap-1 mt-0.5">
                      <Coins className="h-4 w-4 text-amber-400" />
                      {customer.points} Poin
                    </span>
                  </div>
                  <div className="rounded-xl bg-white/10 p-2.5 border border-white/10">
                    <span className="text-[11px] text-slate-300 font-medium block">
                      Total pesanan
                    </span>
                    <span className="text-sm font-semibold text-white font-mono tabular-nums flex items-center justify-center gap-1 mt-0.5">
                      <ShoppingBag className="h-4 w-4 text-slate-200" />
                      {activeOrders.length + pastOrders.length} Pesanan
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. TABS */}
            <div className="px-4 pt-1">
              <div
                className={`grid ${
                  deliveryEnabled ? "grid-cols-4" : "grid-cols-3"
                } p-1 rounded-2xl bg-slate-100 border border-slate-200 text-[11px] font-bold`}
              >
                <button
                  onClick={() => setActiveTab("orders")}
                  style={activeTab === "orders" ? { color: accentColor } : {}}
                  className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1 ${
                    activeTab === "orders"
                      ? "bg-white shadow-2xs font-semibold"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span>Pesanan</span>
                </button>
                {deliveryEnabled && (
                  <button
                    onClick={() => setActiveTab("address")}
                    style={activeTab === "address" ? { color: accentColor } : {}}
                    className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1 ${
                      activeTab === "address"
                        ? "bg-white shadow-2xs font-semibold"
                        : "text-slate-700 hover:text-slate-900"
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>Alamat</span>
                  </button>
                )}
                <button
                  onClick={() => setActiveTab("vouchers")}
                  style={activeTab === "vouchers" ? { color: accentColor } : {}}
                  className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1 ${
                    activeTab === "vouchers"
                      ? "bg-white shadow-2xs font-semibold"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  <Tag className="h-3.5 w-3.5 shrink-0" />
                  <span>Voucher</span>
                  {vouchers.length > 0 && (
                    <span className="ml-0.5 rounded-full bg-slate-200 text-slate-800 text-[9px] px-1 py-0.2 font-mono tabular-nums font-semibold">
                      {vouchers.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab("account")}
                  style={activeTab === "account" ? { color: accentColor } : {}}
                  className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1 ${
                    activeTab === "account"
                      ? "bg-white shadow-2xs font-semibold"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  <span>Akun</span>
                </button>
              </div>
            </div>

            {/* TAB CONTENT */}
            <div className="flex-1 px-4 pt-3 pb-6">
              {/* TAB 1: HISTORI PESANAN & BAG */}
              {activeTab === "orders" && (
                <div className="space-y-4">
                  {/* ACTIVE ORDERS / CURRENT BAG */}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800 mb-2 flex items-center gap-1.5 tabular-nums">
                      <ShoppingBag style={{ color: accentColor }} className="h-3.5 w-3.5" />
                      <span>Pesanan Berjalan ({activeOrders.length})</span>
                    </h3>

                    {activeOrders.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center space-y-1.5 bg-white">
                        <ShoppingBag className="h-8 w-8 text-slate-400 mx-auto" />
                        <p className="text-xs font-semibold text-slate-900">
                          Belum ada pesanan yang jalan
                        </p>
                        <p className="text-[11px] text-slate-600 font-medium">
                          Pesanan yang kamu buat bakal langsung muncul di sini.
                        </p>
                        <Link
                          href={`/store/${businessSlug}`}
                          style={{ backgroundColor: accentColor }}
                          className="mt-2 inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:opacity-95 transition-opacity"
                        >
                          <span>Pesan Sekarang</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {activeOrders.map((order) => {
                          const isPendingPayment = order.status === "PENDING_PAYMENT";
                          return (
                          <div
                            key={order.id}
                            className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5"
                          >
                            <div
                              onClick={isPendingPayment ? () => handleInitiatePayment(order) : undefined}
                              role={isPendingPayment ? "button" : undefined}
                              tabIndex={isPendingPayment ? 0 : undefined}
                              onKeyDown={
                                isPendingPayment
                                  ? (e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        handleInitiatePayment(order);
                                      }
                                    }
                                  : undefined
                              }
                              className={`flex items-center justify-between border-b border-slate-100 pb-2 ${
                                isPendingPayment ? "cursor-pointer hover:opacity-85 transition-opacity" : ""
                              }`}
                            >
                              <div>
                                <span className="font-mono text-xs font-semibold text-slate-900 block">
                                  {order.order_number}
                                </span>
                                <span className="text-[10px] text-slate-600 font-medium">
                                  {order.created_at}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                {getStatusBadge(order.status, order.status_label, order.fulfillment_method)}
                                {isPendingPayment && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                              </div>
                            </div>

                            {/* Items */}
                            <div className="space-y-1 text-xs">
                              {order.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="flex items-center justify-between text-slate-700 font-medium"
                                >
                                  <span>
                                    {it.quantity}x {it.product_name}
                                  </span>
                                  <span className="font-mono tabular-nums font-bold text-slate-900">
                                    {formatIDR(it.subtotal)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            {/* Delivery info & tracking */}
                            {(order.fulfillment_method || "").toUpperCase() === "DELIVERY" && (
                              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 space-y-1.5 text-[11px]">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                                    <Truck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                    <span>
                                      {order.courier_service_name || "Delivery"}
                                    </span>
                                  </span>
                                  {order.tracking_url && (
                                    <a
                                      href={order.tracking_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline shrink-0"
                                    >
                                      <span>Lacak Driver</span>
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </div>
                                {order.driver_name && (
                                  <p className="text-slate-700 font-medium">
                                    Driver: <strong className="text-slate-900">{order.driver_name}</strong>
                                    {order.driver_phone ? ` (${order.driver_phone})` : ""}
                                  </p>
                                )}
                                {order.biteship_waybill_id && (
                                  <p className="text-[10px] text-slate-600 font-mono">
                                    Resi: {order.biteship_waybill_id}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Table / Fulfillment & Total */}
                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                              <span className="text-[11px] text-slate-700 font-bold">
                                {(order.fulfillment_method || "").toUpperCase() === "DELIVERY"
                                  ? "Delivery"
                                  : order.table_number
                                  ? `Dine In · Meja ${order.table_number}`
                                  : "Dine In"}
                              </span>
                              <div className="text-right">
                                <span className="text-[10px] text-slate-600 font-medium block">
                                  Total Bayar
                                </span>
                                <span
                                  style={{ color: accentColor }}
                                  className="text-sm font-bold font-mono tabular-nums"
                                >
                                  {formatIDR(order.total_amount)}
                                </span>
                              </div>
                            </div>

                            {order.status === "PENDING_PAYMENT" && (
                              <div className="pt-2 border-t border-dashed border-slate-200 flex flex-col gap-2 bg-amber-50/70 -mx-3.5 -mb-3.5 p-3 rounded-b-2xl">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] text-amber-900 font-bold flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                                    <span>Menunggu Pembayaran</span>
                                  </span>
                                  <span className="text-[10px] font-medium text-amber-800">
                                    Selesaikan bayar di sini
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {order.split_code ? (
                                    <Link
                                      href={`/store/${businessSlug}/split/${order.split_code}`}
                                      style={{ backgroundColor: accentColor }}
                                      className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 shadow-sm hover:opacity-95 transition-opacity"
                                    >
                                      <Users className="h-3.5 w-3.5" />
                                      <span>Ruang Split Bill ({order.split_code})</span>
                                    </Link>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleInitiatePayment(order)}
                                      style={{ backgroundColor: accentColor }}
                                      className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 shadow-sm hover:opacity-95 transition-opacity"
                                    >
                                      <CreditCard className="h-3.5 w-3.5" />
                                      <span>Bayar Sekarang</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleCheckPayment(order.id)}
                                    disabled={checkingPaymentId === order.id}
                                    style={{ color: accentColor, borderColor: `${accentColor}40`, backgroundColor: "white" }}
                                    className="py-2 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs hover:bg-slate-50 transition-colors disabled:opacity-50"
                                  >
                                    <RefreshCw className={`h-3.5 w-3.5 ${checkingPaymentId === order.id ? "animate-spin" : ""}`} />
                                    <span>{checkingPaymentId === order.id ? "Lagi ngecek..." : "Cek Status"}</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* PAST ORDERS */}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800 mb-2 flex items-center gap-1.5 tabular-nums">
                      <Receipt className="h-3.5 w-3.5 text-slate-700" />
                      <span>Pesanan Selesai ({pastOrders.length})</span>
                    </h3>

                    {pastOrders.length === 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-white p-4 text-center">
                        <p className="text-xs text-slate-600 font-medium">
                          Belum ada pesanan yang selesai.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {pastOrders.map((order) => (
                          <div
                            key={order.id}
                            className="rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2"
                          >
                            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                              <div>
                                <span className="font-mono text-xs font-bold text-slate-900 block">
                                  {order.order_number}
                                </span>
                                <span className="text-[10px] text-slate-600 font-medium">
                                  {order.created_at}
                                </span>
                              </div>
                              {getStatusBadge(order.status, order.status_label, order.fulfillment_method)}
                            </div>

                            <div className="space-y-0.5 text-[11px] text-slate-700 font-medium">
                              {order.items.slice(0, 3).map((it) => (
                                <div key={it.id} className="flex justify-between">
                                  <span className="truncate max-w-[220px]">
                                    {it.quantity}x {it.product_name}
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-900 font-bold">{formatIDR(it.subtotal)}</span>
                                </div>
                              ))}
                              {order.items.length > 3 && (
                                <p className="text-[10px] text-slate-600">
                                  +{order.items.length - 3} item lainnya
                                </p>
                              )}
                            </div>

                            <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-xs">
                              <span className="text-[10px] text-slate-600 font-medium">
                                Pembayaran: {order.payment_status}
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-slate-900">
                                {formatIDR(order.total_amount)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: VOUCHERS */}
              {activeTab === "vouchers" && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-800 mb-2 flex items-center gap-1.5">
                    <Tag style={{ color: accentColor }} className="h-3.5 w-3.5" />
                    <span>Voucher Buat Kamu</span>
                  </h3>

                  {vouchers.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1 bg-white">
                      <Tag className="h-8 w-8 text-slate-400 mx-auto" />
                      <p className="text-xs font-semibold text-slate-900">
                        Belum ada voucher aktif
                      </p>
                      <p className="text-[11px] text-slate-600 font-medium">
                        Voucher promo toko bakal muncul di sini pas ada penawaran baru.
                      </p>
                    </div>
                  ) : (
                    vouchers.map((v) => (
                      <div
                        key={v.code}
                        style={{ borderColor: `${accentColor}25`, backgroundColor: `${accentColor}06` }}
                        className="rounded-2xl border p-3.5 shadow-2xs flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              style={{ color: accentColor, backgroundColor: `${accentColor}15`, borderColor: `${accentColor}30` }}
                              className="font-mono text-xs font-semibold px-2 py-0.5 rounded-lg border"
                            >
                              {v.code}
                            </span>
                            <span className="text-xs font-semibold text-slate-900">
                              {v.discount_type === "PERCENT"
                                ? `Diskon ${v.discount_value}%`
                                : `Potongan ${formatIDR(v.discount_value)}`}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-slate-900">
                            {v.title}
                          </p>
                          <p className="text-[10px] text-slate-600 font-medium tabular-nums">
                            Min. order {formatIDR(v.min_order)}
                          </p>
                        </div>
                        <Link
                          href={`/store/${businessSlug}`}
                          style={{ backgroundColor: accentColor }}
                          className="shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:opacity-95 transition-opacity"
                        >
                          Pakai
                        </Link>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 2: SAVED DELIVERY ADDRESS & MAP PIN */}
              {deliveryEnabled && activeTab === "address" && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-red-600" />
                          <span>Alamat &amp; Pin Pengantaran</span>
                        </h3>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                          Tersimpan di akun kamu buat pesan antar GoSend &amp; GrabExpress biar nggak perlu isi ulang.
                        </p>
                      </div>
                    </div>

                    {/* Map Pin Card */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">
                          {savedLat !== null && savedLng !== null
                            ? "Titik Lokasi Tersimpan"
                            : "Belum ada titik lokasi"}
                        </p>
                        <p className="text-[11px] text-slate-600 font-mono tabular-nums truncate mt-0.5">
                          {savedLat !== null && savedLng !== null
                            ? `${savedLat.toFixed(5)}, ${savedLng.toFixed(5)}`
                            : "Geser pin di peta biar driver nggak salah alamat"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setMapPickerOpen(true)}
                        className="bg-slate-900 hover:bg-slate-800 text-white h-8 text-xs shrink-0"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        <span>{savedLat !== null ? "Ubah Pin" : "Pilih di Peta"}</span>
                      </Button>
                    </div>

                    <div className="space-y-2.5">
                      <div className="space-y-1">
                        <Label htmlFor="prof-saved-addr" className="text-xs font-bold text-slate-800">
                          Alamat Lengkap *
                        </Label>
                        <Input
                          id="prof-saved-addr"
                          placeholder="Nama jalan, nomor rumah/gedung, kelurahan..."
                          value={savedAddress}
                          onChange={(e) => setSavedAddress(e.target.value)}
                          className="text-xs"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label htmlFor="prof-saved-postal" className="text-xs font-bold text-slate-800">
                            Kode Pos
                          </Label>
                          <Input
                            id="prof-saved-postal"
                            placeholder="16424"
                            value={savedPostalCode}
                            onChange={(e) => setSavedPostalCode(e.target.value)}
                            className="text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="prof-saved-note" className="text-xs font-bold text-slate-800">
                            Patokan Driver
                          </Label>
                          <Input
                            id="prof-saved-note"
                            placeholder="Pagar hitam, dekat masjid..."
                            value={savedDeliveryNote}
                            onChange={(e) => setSavedDeliveryNote(e.target.value)}
                            className="text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 pt-1">
                      <Button
                        type="button"
                        disabled={savingAddress}
                        onClick={() => handleSaveDeliveryAddress()}
                        style={{ backgroundColor: accentColor }}
                        className="w-full text-white text-xs font-semibold h-10 rounded-xl"
                      >
                        {savingAddress ? "Lagi nyimpen..." : "Simpan Alamat"}
                      </Button>

                      <Link
                        href={`/store/${businessSlug}?mode=delivery`}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        <span>Pesan Delivery ke Sini</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: ACCOUNT & SECURITY */}
              {activeTab === "account" && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
                    <h3 className="text-xs font-semibold text-slate-800">
                      Informasi Member
                    </h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between py-1 border-b border-slate-100">
                        <span className="text-slate-600 font-medium">Nama Lengkap</span>
                        <span className="font-semibold text-slate-900">{customer.name}</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-100">
                        <span className="text-slate-600 font-medium">Nomor WhatsApp</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">{customer.phone}</span>
                      </div>
                      {customer.email && (
                        <div className="flex justify-between py-1 border-b border-slate-100">
                          <span className="text-slate-600 font-medium">Email</span>
                          <span className="text-slate-900 font-semibold">{customer.email}</span>
                        </div>
                      )}
                      <div className="flex justify-between py-1 border-b border-slate-100">
                        <span className="text-slate-600 font-medium">Level Member</span>
                        <span style={{ color: accentColor }} className="font-semibold">{customer.membership_tier}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-600 font-medium">Bergabung Sejak</span>
                        <span className="text-slate-900 font-semibold tabular-nums">{customer.joined_at || "-"}</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2">
                    <h3 className="text-xs font-semibold text-slate-800">
                      Info Login
                    </h3>
                    <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                      Akun member kamu terhubung langsung dengan nomor WhatsApp. Kalau mau ganti nomor, cukup masuk pakai nomor WA yang baru.
                    </p>
                  </div>

                  <button
                    onClick={() => {
                      logoutCustomer(businessSlug);
                      toast.info("Kamu sudah keluar dari akun.");
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 py-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Keluar Akun</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {/* MODAL: PILIH METODE PEMBAYARAN */}
        {paymentDrawerOpen && payingOrder && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Pilih Metode Pembayaran
                  </h3>
                  <span className="font-mono text-[10px] text-slate-500 font-bold block">
                    {payingOrder.order_number}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentDrawerOpen(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Tagihan Summary */}
              <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-600 font-medium block">
                    Total Tagihan
                  </span>
                  <span
                    style={{ color: accentColor }}
                    className="font-mono tabular-nums text-lg font-bold block"
                  >
                    {formatIDR(payingOrder.total_amount)}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                  {payingOrder.table_number ? `Meja: ${payingOrder.table_number}` : "Takeaway"}
                </span>
              </div>

              {/* List of Methods */}
              <div className="space-y-2">
                {/* 1. QRIS */}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("qris")}
                  style={selectedPaymentMethod === "qris" ? { borderColor: accentColor, backgroundColor: `${accentColor}08` } : {}}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-colors ${
                    selectedPaymentMethod === "qris"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
                      <img
                        src="/images/payments/qris.jpg"
                        alt="QRIS"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        QRIS (Semua E-Wallet & M-Banking)
                      </h4>
                      <p className="text-[10px] text-slate-600 font-medium">
                        BCA Mobile, Livin', GoPay, OVO, DANA, ShopeePay
                      </p>
                    </div>
                  </div>
                  <div
                    style={selectedPaymentMethod === "qris" ? { borderColor: accentColor, backgroundColor: accentColor } : {}}
                    className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                      selectedPaymentMethod === "qris"
                        ? "text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {selectedPaymentMethod === "qris" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </button>

                {/* 2. BCA Virtual Account */}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("bca_va")}
                  style={selectedPaymentMethod === "bca_va" ? { borderColor: accentColor, backgroundColor: `${accentColor}08` } : {}}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-colors ${
                    selectedPaymentMethod === "bca_va"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
                      <img
                        src="/images/payments/bca.png"
                        alt="BCA"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        BCA Virtual Account
                      </h4>
                      <p className="text-[10px] text-slate-600 font-medium">
                        BCA Mobile, myBCA, KlikBCA, ATM BCA
                      </p>
                    </div>
                  </div>
                  <div
                    style={selectedPaymentMethod === "bca_va" ? { borderColor: accentColor, backgroundColor: accentColor } : {}}
                    className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                      selectedPaymentMethod === "bca_va"
                        ? "text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {selectedPaymentMethod === "bca_va" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </button>

                {/* 3. BNI Virtual Account */}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("bni_va")}
                  style={selectedPaymentMethod === "bni_va" ? { borderColor: accentColor, backgroundColor: `${accentColor}08` } : {}}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-colors ${
                    selectedPaymentMethod === "bni_va"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
                      <img
                        src="/images/payments/bni.jpg"
                        alt="BNI"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        BNI Virtual Account
                      </h4>
                      <p className="text-[10px] text-slate-600 font-medium">
                        BNI Mobile Banking, ATM BNI
                      </p>
                    </div>
                  </div>
                  <div
                    style={selectedPaymentMethod === "bni_va" ? { borderColor: accentColor, backgroundColor: accentColor } : {}}
                    className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                      selectedPaymentMethod === "bni_va"
                        ? "text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {selectedPaymentMethod === "bni_va" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </button>

                {/* 4. BRI Virtual Account */}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("bri_va")}
                  style={selectedPaymentMethod === "bri_va" ? { borderColor: accentColor, backgroundColor: `${accentColor}08` } : {}}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-colors ${
                    selectedPaymentMethod === "bri_va"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
                      <img
                        src="/images/payments/bri.png"
                        alt="BRI"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        BRI Virtual Account (BRIVA)
                      </h4>
                      <p className="text-[10px] text-slate-600 font-medium">
                        BRImo, Internet Banking BRI, ATM BRI
                      </p>
                    </div>
                  </div>
                  <div
                    style={selectedPaymentMethod === "bri_va" ? { borderColor: accentColor, backgroundColor: accentColor } : {}}
                    className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                      selectedPaymentMethod === "bri_va"
                        ? "text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {selectedPaymentMethod === "bri_va" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </button>

                {/* 5. Mandiri Bill Payment */}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("mandiri")}
                  style={selectedPaymentMethod === "mandiri" ? { borderColor: accentColor, backgroundColor: `${accentColor}08` } : {}}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3 text-left transition-colors ${
                    selectedPaymentMethod === "mandiri"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
                      <img
                        src="/images/payments/mandiri.png"
                        alt="Mandiri"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        Mandiri Bill Payment
                      </h4>
                      <p className="text-[10px] text-slate-600 font-medium">
                        Livin' by Mandiri, ATM Mandiri
                      </p>
                    </div>
                  </div>
                  <div
                    style={selectedPaymentMethod === "mandiri" ? { borderColor: accentColor, backgroundColor: accentColor } : {}}
                    className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                      selectedPaymentMethod === "mandiri"
                        ? "text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {selectedPaymentMethod === "mandiri" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </button>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentDrawerOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleExecutePayment}
                  disabled={chargingPayment}
                  style={{ backgroundColor: accentColor }}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-95 transition-opacity inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {chargingPayment ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Lagi diproses ya...</span>
                    </>
                  ) : (
                    <span>Lanjut Bayar</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: MIDTRANS CORE API IN-APP PAYMENT (QRIS / VA) */}
        {activeCorePayment && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
                    {activeCorePayment.method === "qris" ? (
                      <img src="/images/payments/qris.jpg" alt="QRIS" className="h-full w-full object-contain" />
                    ) : activeCorePayment.method === "bca_va" ? (
                      <img src="/images/payments/bca.png" alt="BCA" className="h-full w-full object-contain" />
                    ) : activeCorePayment.method === "bni_va" ? (
                      <img src="/images/payments/bni.jpg" alt="BNI" className="h-full w-full object-contain" />
                    ) : activeCorePayment.method === "bri_va" ? (
                      <img src="/images/payments/bri.png" alt="BRI" className="h-full w-full object-contain" />
                    ) : activeCorePayment.method === "mandiri" ? (
                      <img src="/images/payments/mandiri.png" alt="Mandiri" className="h-full w-full object-contain" />
                    ) : (
                      <CreditCard className="h-5 w-5 text-slate-700" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 leading-tight">
                      Pembayaran {activeCorePayment.table ? `Meja ${activeCorePayment.table}` : "Pesanan"}
                    </h3>
                    <span className="font-mono text-[10px] text-slate-500 font-bold block">
                      {activeCorePayment.orderNumber}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full text-[11px] font-bold text-amber-800">
                  <Clock className="h-3 w-3 text-amber-600" />
                  <span className="font-mono tabular-nums">{formatCountdown(paymentCountdown)}</span>
                </div>
              </div>

              {/* Total Tagihan Card */}
              <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-200 text-center space-y-1">
                <span className="text-[11px] text-slate-600 font-medium block">
                  Total Tagihan
                </span>
                <span
                  style={{ color: accentColor }}
                  className="font-mono tabular-nums text-2xl font-bold block"
                >
                  {formatIDR(activeCorePayment.total)}
                </span>
              </div>

              {/* CONTENT BY PAYMENT METHOD */}
              {activeCorePayment.method === "qris" ? (
                /* QRIS VIEW */
                <div className="space-y-3">
                  <div className="rounded-2xl border-2 border-slate-200 bg-white p-3 text-center shadow-xs space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-1.5">
                        <img src="/images/payments/qris.jpg" alt="QRIS Logo" className="h-5 w-5 object-contain" />
                        <span className="font-semibold text-xs text-slate-900">QRIS</span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500">Standar Pembayaran Nasional</span>
                    </div>

                    {activeCorePayment.chargeData?.qr_code_url ? (
                      <div className="mx-auto flex justify-center p-2 bg-white rounded-xl">
                        <img
                          src={activeCorePayment.chargeData.qr_code_url}
                          alt="Kode QRIS"
                          className="h-52 w-52 object-contain rounded-lg"
                        />
                      </div>
                    ) : (
                      <div className="h-52 w-52 mx-auto flex items-center justify-center bg-slate-50 rounded-xl border border-dashed border-slate-300 text-slate-400 text-xs">
                        Memuat QRIS...
                      </div>
                    )}

                    <p className="text-[11px] text-slate-700 font-medium leading-relaxed px-2">
                      Scan kode QR di atas pakai <strong>GoPay, OVO, DANA, ShopeePay, BCA Mobile, Livin&apos;</strong>, atau m-banking lainnya.
                    </p>
                  </div>

                  {activeCorePayment.chargeData?.qr_string && (
                    <div className="flex items-center justify-between bg-slate-50 rounded-xl border border-slate-200 p-2 text-xs">
                      <span className="text-[10px] text-slate-500 font-bold">QRIS String / Simulator Code</span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(activeCorePayment.chargeData.qr_string || "", "Kode QRIS String")}
                        className="text-[11px] font-bold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        {copiedField === "Kode QRIS String" ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedField === "Kode QRIS String" ? "Tersalin" : "Salin Kode"}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : activeCorePayment.method === "mandiri" ? (
                /* MANDIRI BILL PAYMENT VIEW */
                <div className="space-y-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <img src="/images/payments/mandiri.png" alt="Bank Mandiri" className="h-5 w-auto object-contain" />
                        <span className="text-xs font-bold text-slate-900">Mandiri Bill Payment</span>
                      </div>
                      <span className="text-[11px] font-medium rounded-md bg-blue-50 text-blue-700 px-2 py-0.5 border border-blue-200">
                        Bank Mandiri
                      </span>
                    </div>

                    {/* Biller Code */}
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-600 block">Kode Perusahaan (Biller)</span>
                      <div className="flex items-center justify-between bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                        <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                          {activeCorePayment.chargeData?.biller_code || "70012"}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(activeCorePayment.chargeData?.biller_code || "70012", "Kode Perusahaan")}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition-colors"
                        >
                          {copiedField === "Kode Perusahaan" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Bill Key */}
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-600 block">Kode Pembayaran (Bill Key)</span>
                      <div className="flex items-center justify-between bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                        <span className="font-mono tabular-nums text-base font-semibold text-slate-900">
                          {activeCorePayment.chargeData?.bill_key || "-"}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(activeCorePayment.chargeData?.bill_key || "", "Kode Pembayaran")}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition-colors"
                        >
                          {copiedField === "Kode Pembayaran" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* VIRTUAL ACCOUNT VIEW (BCA, BNI, BRI) */
                <div className="space-y-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <img
                          src={
                            activeCorePayment.method === "bca_va"
                              ? "/images/payments/bca.png"
                              : activeCorePayment.method === "bni_va"
                              ? "/images/payments/bni.jpg"
                              : "/images/payments/bri.png"
                          }
                          alt="Bank Logo"
                          className="h-5 w-auto object-contain"
                        />
                        <span className="text-xs font-bold text-slate-900">
                          {activeCorePayment.method === "bca_va"
                            ? "BCA Virtual Account"
                            : activeCorePayment.method === "bni_va"
                            ? "BNI Virtual Account"
                            : "BRI Virtual Account (BRIVA)"}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium rounded-md bg-slate-100 text-slate-700 px-2 py-0.5 border border-slate-200">
                        Virtual Account
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-600 block">Nomor Virtual Account</span>
                      <div className="flex items-center justify-between bg-slate-50 rounded-xl border border-slate-200 p-2.5">
                        <span className="font-mono tabular-nums text-base font-semibold text-slate-900 select-all">
                          {activeCorePayment.chargeData?.va_numbers?.[0]?.va_number || "-"}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              activeCorePayment.chargeData?.va_numbers?.[0]?.va_number || "",
                              "Nomor Virtual Account"
                            )
                          }
                          className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 transition-colors inline-flex items-center gap-1 text-xs font-bold"
                          title="Salin Nomor VA"
                        >
                          {copiedField === "Nomor Virtual Account" ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="text-emerald-700 text-[11px]">Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span className="text-[11px]">Salin</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-700 font-medium leading-relaxed">
                      Transfer sesuai total tagihan lewat m-banking atau ATM ya. Pembayaran bakal langsung terkonfirmasi otomatis.
                    </p>
                  </div>
                </div>
              )}

              {/* STEP-BY-STEP PAYMENT GUIDE */}
              <details className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-xs group" open>
                <summary className="cursor-pointer font-semibold text-slate-800 list-none flex items-center justify-between">
                  <span>Cara Bayar</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-500 transition-transform group-open:rotate-90" />
                </summary>
                <ol className="mt-2.5 space-y-1.5 text-[11px] text-slate-600 list-decimal pl-4 leading-relaxed">
                  {activeCorePayment.method === "qris" ? (
                    <>
                      <li>Buka e-wallet (GoPay, OVO, DANA, ShopeePay) atau m-banking kamu.</li>
                      <li>Pilih <strong>Scan QRIS</strong> lalu arahkan kamera ke kode QR di atas (atau upload screenshot).</li>
                      <li>Cek nama toko dan nominalnya, lalu selesaikan pembayaran.</li>
                    </>
                  ) : activeCorePayment.method === "mandiri" ? (
                    <>
                      <li>Buka <strong>Livin&apos; by Mandiri</strong> lalu pilih <strong>Bayar → Multipayment</strong>.</li>
                      <li>Masukkan <strong>Kode Perusahaan</strong> dan <strong>Kode Pembayaran</strong> di atas.</li>
                      <li>Cek nominal tagihan lalu selesaikan pakai PIN Mandiri kamu.</li>
                    </>
                  ) : (
                    <>
                      <li>Salin <strong>Nomor Virtual Account</strong> di atas.</li>
                      <li>Buka m-banking atau ATM, lalu pilih <strong>Transfer Virtual Account</strong>.</li>
                      <li>Tempel nomor VA, cek nominalnya, lalu selesaikan pembayaran.</li>
                    </>
                  )}
                </ol>
              </details>

              {/* REAL-TIME AUTO-POLLING STATUS BAR */}
              <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200 p-3 space-y-2">
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-emerald-800">
                  <span className="inline-flex h-2 w-2 rounded-full bg-emerald-600" />
                  <span>Status bayar dicek otomatis</span>
                </div>
                <button
                  type="button"
                  onClick={handleManualCheckPayment}
                  disabled={checkingStatus}
                  style={{ color: accentColor, borderColor: `${accentColor}30`, backgroundColor: "white" }}
                  className="w-full py-2 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-2xs hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingStatus ? "animate-spin" : ""}`} />
                  <span>{checkingStatus ? "Lagi ngecek..." : "Sudah Bayar? Cek Status"}</span>
                </button>
              </div>

              {/* Close Button */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Mau tutup tampilan ini?</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCorePayment(null);
                    fetchCustomerData();
                  }}
                  className="text-slate-700 hover:text-slate-900 font-semibold underline transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
        {deliveryEnabled && (
          <LocationPinPicker
            open={mapPickerOpen}
            title="Pilih Alamat Pengantaran"
            subtitle="Geser pin atau tap GPS buat simpan alamat utama kamu"
            initialLat={savedLat}
            initialLng={savedLng}
            initialAddress={savedAddress}
            onClose={() => setMapPickerOpen(false)}
            onConfirm={(loc) => {
              setSavedLat(loc.latitude);
              setSavedLng(loc.longitude);
              setSavedAddress(loc.address);
              if (loc.postal_code) setSavedPostalCode(loc.postal_code);
              handleSaveDeliveryAddress(loc);
            }}
          />
        )}
      </div>
    </div>
  );
}
