"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth.store";
import { posService } from "@/services/pos.service";
import { storeService } from "@/services/store.service";
import { subscriptionService } from "@/services/subscription.service";
import { whatsappService } from "@/services/whatsapp.service";
import { customerService, RealCustomer } from "@/services/customer.service";
import { POSProductItem, POSCheckoutResponse } from "@/types/api";
import { formatIDR, formatDate, getImageUrl } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PosRouteSkeleton } from "@/components/pos-route-skeleton";
import { ThermalPrinterControl } from "@/components/thermal-printer-control";
import {
  thermalPrinter,
  loadPrinterSettings,
  printViaBrowser58mm,
  ThermalPrinterStatus,
  ThermalReceiptPayload,
} from "@/lib/thermal-printer";
import { toast } from "sonner";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  CreditCard,
  Banknote,
  QrCode,
  Tag,
  CheckCircle2,
  X,
  Printer,
  Send,
  RefreshCw,
  UtensilsCrossed,
  User,
  UserCheck,
  Coffee,
  Clock,
} from "lucide-react";

interface CartItem {
  id: string; // product_id or temp custom id
  product_id?: string;
  name: string;
  price: number;
  quantity: number;
  notes?: string;
  is_custom?: boolean;
}

function PosContent() {
  const searchParams = useSearchParams();
  const tableParam = searchParams.get("table");
  const { activeTenant, activeBranch, user } = useAuthStore();

  // Products
  const [products, setProducts] = useState<POSProductItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState("Semua");
  const [searchQuery, setSearchQuery] = useState("");

  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [tableNumber, setTableNumber] = useState(tableParam || "");
  const [orderNotes, setOrderNotes] = useState("");

  // Member Account & Loyalty Points
  const [selectedMember, setSelectedMember] = useState<RealCustomer | null>(null);
  const [memberSearch, setMemberSearch] = useState<string>("");
  const [memberResults, setMemberResults] = useState<RealCustomer[]>([]);
  const [searchingMember, setSearchingMember] = useState<boolean>(false);
  const [memberDropdownOpen, setMemberDropdownOpen] = useState<boolean>(false);
  const [registeringMember, setRegisteringMember] = useState<boolean>(false);

  // Manual Custom Item Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [manualCategory, setManualCategory] = useState("Makanan");

  // Payment Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "qris">("cash");
  const [cashReceived, setCashReceived] = useState("");
  const [processingPayment, setProcessingPayment] = useState(false);

  // Receipt Modal & Thermal Printer (RPP02N)
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptData, setReceiptData] = useState<POSCheckoutResponse | null>(null);
  const [receiptTableSnapshot, setReceiptTableSnapshot] = useState("");
  const [waPhone, setWaPhone] = useState("");
  const [sendingWa, setSendingWa] = useState(false);
  const [printingReceipt, setPrintingReceipt] = useState(false);
  const [printerStatus, setPrinterStatus] = useState<ThermalPrinterStatus>(() =>
    thermalPrinter.getStatus()
  );

  useEffect(() => {
    return thermalPrinter.subscribe(setPrinterStatus);
  }, []);

  const buildThermalPayload = (
    data: POSCheckoutResponse,
    tableSnap: string
  ): ThermalReceiptPayload => ({
    storeName: activeBranch
      ? `${activeTenant?.business_name || "MITRA POS"} - ${activeBranch.name}`
      : activeTenant?.business_name || "MITRA POS",
    storeAddress: activeBranch?.address || undefined,
    storePhone: activeBranch?.phone_number || activeTenant?.store_whatsapp || undefined,
    receiptNumber:
      data.transaction_number || data.order_id || data.transaction_id || "-",
    createdAt: (data as any).transaction_date || data.created_at || new Date().toISOString(),
    cashierName: user?.full_name || user?.email || undefined,
    customerName: data.customer_name || "Pelanggan Walk-in",
    tableNumber: tableSnap || undefined,
    fulfillmentLabel: tableSnap ? `Dine In (Meja ${tableSnap})` : "Kasir POS",
    items: (data.items || []).map((it) => ({
      name: it.product_name,
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      subtotal: Number(it.subtotal),
    })),
    totalAmount: Number(data.total_amount),
    paymentMethod: data.payment_method,
    cashReceived:
      data.cash_received !== undefined && data.cash_received !== null && !isNaN(Number(data.cash_received))
        ? Number(data.cash_received)
        : undefined,
    changeAmount:
      data.change_amount !== undefined && data.change_amount !== null && !isNaN(Number(data.change_amount))
        ? Number(data.change_amount)
        : undefined,
    pointsEarned: data.points_earned ?? undefined,
    customerPoints: data.customer_points ?? undefined,
  });

  const handlePrintThermalReceipt = async (
    targetData?: POSCheckoutResponse,
    tableSnap?: string,
    forceBrowser = false
  ) => {
    const data = targetData || receiptData;
    if (!data) return;
    const payload = buildThermalPayload(
      data,
      tableSnap !== undefined ? tableSnap : receiptTableSnapshot
    );
    setPrintingReceipt(true);
    try {
      if (forceBrowser) {
        printViaBrowser58mm(payload);
        return;
      }
      const mode = await thermalPrinter.connectAndPrintReceipt(payload);
      if (mode === "thermal") {
        toast.success("Struk tercetak di printer RPP02N");
      } else {
        toast.info(
          "Browser belum mendukung printer Bluetooth, membuka cetak 58mm"
        );
      }
    } catch (err: any) {
      if (err?.name === "NotFoundError") {
        toast.info("Pilih printer dibatalkan");
      } else {
        toast.error(err?.message || "Gagal cetak struk ke RPP02N");
      }
    } finally {
      setPrintingReceipt(false);
    }
  };

  const maybeAutoPrintReceipt = (data: POSCheckoutResponse, tableSnap: string) => {
    if (loadPrinterSettings().autoPrint && thermalPrinter.getStatus().connected) {
      void handlePrintThermalReceipt(data, tableSnap, false);
    }
  };

  // In-App QRIS Modal (Midtrans Core API)
  const [qrisModalOpen, setQrisModalOpen] = useState(false);
  const [activeQrisCharge, setActiveQrisCharge] = useState<{
    payment_id: string;
    order_id: string;
    amount: number;
    qr_code_url?: string;
    qr_string?: string;
    customer_name?: string;
    payload: any;
  } | null>(null);
  const [qrisCountdown, setQrisCountdown] = useState<number>(900);
  const [checkingQris, setCheckingQris] = useState<boolean>(false);

  // Offline Fallback Mode State (scoped per tenant so shared tablets never leak across stores)
  const offlineScope = activeTenant?.id || user?.tenant_id || "default";
  const OFFLINE_CATALOG_KEY = `mitra_pos_catalog_cache__${offlineScope}`;
  const OFFLINE_QUEUE_KEY = `mitra_pos_offline_queue__${offlineScope}`;
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(0);
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);

  const readOfflineQueue = (): Array<{ local_id: string; created_at: string; payload: any }> => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeOfflineQueue = (queue: Array<{ local_id: string; created_at: string; payload: any }>) => {
    if (typeof window === "undefined") return;
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    setOfflineQueueCount(queue.length);
  };

  const syncOfflineQueue = async (silent = false) => {
    const queue = readOfflineQueue();
    if (queue.length === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (!silent) toast.warning("Masih offline. Transaksi bakal masuk laporan otomatis begitu internet nyala");
      return;
    }

    setSyncingOffline(true);
    const remaining: Array<{ local_id: string; created_at: string; payload: any }> = [];
    let synced = 0;

    for (const entry of queue) {
      try {
        await posService.checkout(entry.payload);
        synced += 1;
      } catch (err: any) {
        const statusCode = err?.response?.status;
        // Keep in queue for network errors, expired sessions (401), or server outages (5xx)
        if (!err?.response || statusCode === 401 || statusCode >= 500) {
          remaining.push(entry);
        } else {
          toast.error(`Transaksi offline ${entry.local_id} gagal masuk: ${err?.response?.data?.detail || "cek stok dulu"}`);
        }
      }
    }

    writeOfflineQueue(remaining);
    setSyncingOffline(false);

    if (synced > 0) {
      toast.success(`${synced} transaksi offline sudah masuk laporan`);
      fetchProducts();
    }
  };

  // Load products (with offline cache fallback)
  const fetchProducts = async () => {
    try {
      setLoadingProducts(true);
      const data = await posService.getProducts();
      setProducts(data);
      if (typeof window !== "undefined") {
        localStorage.setItem(OFFLINE_CATALOG_KEY, JSON.stringify(data));
      }
    } catch {
      if (typeof window !== "undefined") {
        try {
          const cached = localStorage.getItem(OFFLINE_CATALOG_KEY);
          if (cached) {
            setProducts(JSON.parse(cached));
            toast.warning("Lagi offline, pakai daftar menu tersimpan dan input manual");
            return;
          }
        } catch {}
      }
      toast.error("Gagal memuat daftar menu");
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [activeBranch?.id]);

  useEffect(() => {
    setOfflineQueueCount(readOfflineQueue().length);

    const handleOnline = () => {
      setIsOffline(false);
      syncOfflineQueue(true);
    };
    const handleOffline = () => {
      setIsOffline(true);
    };
    if (typeof navigator !== "undefined") {
      setIsOffline(!navigator.onLine);
      if (navigator.onLine && readOfflineQueue().length > 0) {
        syncOfflineQueue(true);
      }
    }
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Update table number if url param changes
  useEffect(() => {
    if (tableParam) {
      setTableNumber(tableParam);
    }
  }, [tableParam]);

  // Extract categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ["Semua", ...Array.from(set)];
  }, [products]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat =
        selectedCategory === "Semua" ||
        (p.category || "").toLowerCase() === selectedCategory.toLowerCase();
      const matchSearch =
        searchQuery === "" ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchCat && matchSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  // Cart operations
  const addToCart = (product: POSProductItem) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product_id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product_id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          product_id: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
        },
      ];
    });
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === id) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = parseFloat(manualPrice);
    if (!manualName.trim() || isNaN(priceNum) || priceNum <= 0) {
      return toast.error("Isi nama menu dan harga yang benar dulu");
    }

    const newItem: CartItem = {
      id: `manual_${Date.now()}`,
      name: manualName.trim(),
      price: priceNum,
      quantity: 1,
      is_custom: true,
    };

    setCart((prev) => [...prev, newItem]);
    setManualName("");
    setManualPrice("");
    setManualModalOpen(false);
    toast.success("Item manual masuk keranjang");
  };

  // Calculations (Promo Voucher + Member Points Redemption: 1 poin = Rp 100)
  const [redeemPointsInput, setRedeemPointsInput] = useState<number>(0);
  const [voucherInput, setVoucherInput] = useState<string>("");
  const [appliedVoucher, setAppliedVoucher] = useState<{
    code: string;
    discount: number;
    title?: string;
  } | null>(null);
  const [applyingVoucher, setApplyingVoucher] = useState<boolean>(false);

  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }, [cart]);

  // Clear applied voucher if cart becomes empty
  useEffect(() => {
    if (subtotal <= 0 && appliedVoucher) {
      setAppliedVoucher(null);
    }
  }, [subtotal, appliedVoucher]);

  const voucherDiscount = appliedVoucher
    ? Math.min(subtotal, appliedVoucher.discount)
    : 0;
  const subtotalAfterVoucher = Math.max(0, subtotal - voucherDiscount);

  const maxRedeemablePoints = useMemo(() => {
    if (!selectedMember || selectedMember.points <= 0 || subtotalAfterVoucher <= 0) return 0;
    const maxDiscountable =
      paymentMethod === "qris"
        ? Math.max(0, subtotalAfterVoucher - 1000)
        : subtotalAfterVoucher;
    return Math.min(selectedMember.points, Math.floor(maxDiscountable / 100));
  }, [selectedMember, subtotalAfterVoucher, paymentMethod]);

  const effectiveRedeemPoints = Math.max(
    0,
    Math.min(redeemPointsInput, maxRedeemablePoints)
  );
  const pointsDiscountAmount = effectiveRedeemPoints * 100;
  const discountAmount = voucherDiscount + pointsDiscountAmount;
  const grandTotal = Math.max(0, subtotal - discountAmount);

  const handleApplyPosVoucher = async () => {
    const code = voucherInput.trim().toUpperCase();
    if (!code) {
      toast.error("Ketik kode vouchernya dulu");
      return;
    }
    if (subtotal <= 0) {
      toast.error("Pilih menu dulu sebelum pakai voucher");
      return;
    }
    const storeIdentifier = activeTenant?.id || user?.tenant_id;
    if (!storeIdentifier) return;
    try {
      setApplyingVoucher(true);
      const res = await storeService.validateVoucher(storeIdentifier, {
        code,
        subtotal,
        customer_phone: selectedMember?.phone_number || undefined,
      });
      setAppliedVoucher({
        code: res.code,
        discount: Number(res.discount_amount || 0),
        title: res.title,
      });
      setVoucherInput("");
      toast.success(res.message || `Voucher ${res.code} terpasang`);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.error?.message ||
          err?.response?.data?.detail ||
          "Kode voucher tidak berlaku"
      );
    } finally {
      setApplyingVoucher(false);
    }
  };

  const cashReceivedNum = parseFloat(cashReceived) || 0;
  const changeAmount = Math.max(0, cashReceivedNum - grandTotal);
  const potentialPoints = Math.max(1, Math.floor(grandTotal / 1000));

  // Member search & select
  const handleSearchMember = async (query: string) => {
    setMemberSearch(query);
    if (!query.trim()) {
      setMemberResults([]);
      setMemberDropdownOpen(false);
      return;
    }
    try {
      setSearchingMember(true);
      const res = await customerService.listCustomers(query.trim());
      setMemberResults(res || []);
      setMemberDropdownOpen(true);
    } catch {
      // silent
    } finally {
      setSearchingMember(false);
    }
  };

  const handleSelectMember = (member: RealCustomer) => {
    setSelectedMember(member);
    setCustomerName(member.name);
    setWaPhone(member.phone_number);
    setMemberSearch("");
    setMemberDropdownOpen(false);
    toast.success(`Member ${member.name} aktif (${member.points} poin)`);
  };

  const handleRemoveMember = () => {
    setSelectedMember(null);
    setRedeemPointsInput(0);
    setCustomerName("");
    setWaPhone("");
    setMemberSearch("");
    setMemberDropdownOpen(false);
  };

  const handleQuickRegisterMember = async () => {
    const clean = memberSearch.trim();
    if (!clean || clean.length < 8) {
      return toast.error("Isi nomor HP minimal 8 angka");
    }
    try {
      setRegisteringMember(true);
      const newCust = await customerService.createCustomer({
        name: customerName.trim() || `Member ${clean.slice(-4)}`,
        phone_number: clean,
      });
      handleSelectMember(newCust);
      toast.success("Member baru terdaftar, dapat bonus 100 poin");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal daftar member baru");
    } finally {
      setRegisteringMember(false);
    }
  };

  // Checkout Handler
  const handleOpenPayment = () => {
    if (cart.length === 0) {
      return toast.error("Keranjang masih kosong");
    }
    setCashReceived(grandTotal.toString());
    setPaymentModalOpen(true);
  };

  const handleExecutePayment = async () => {
    if (paymentMethod === "cash" && cashReceivedNum < grandTotal) {
      return toast.error("Uang diterima masih kurang dari total tagihan");
    }

    try {
      setProcessingPayment(true);
      const fullNotes = [
        tableNumber ? `Meja: ${tableNumber}` : null,
        orderNotes ? `Catatan: ${orderNotes}` : null,
        selectedMember ? `Member: ${selectedMember.name} (${selectedMember.phone_number})` : null,
      ]
        .filter(Boolean)
        .join(" | ");

      const payload = {
        items: cart.map((c) => ({
          product_id: c.product_id || undefined,
          name: c.product_id ? undefined : c.name,
          quantity: c.quantity,
          unit_price: c.price,
          notes: c.notes,
        })),
        payment_method: paymentMethod,
        cash_received: paymentMethod === "cash" ? cashReceivedNum : grandTotal,
        customer_name: customerName || (selectedMember ? selectedMember.name : "Pelanggan Walk-in"),
        customer_phone: selectedMember?.phone_number || undefined,
        customer_id: selectedMember?.id || undefined,
        redeem_points: effectiveRedeemPoints > 0 ? effectiveRedeemPoints : undefined,
        voucher_code: appliedVoucher?.code || undefined,
        notes: fullNotes,
      };

      if (paymentMethod === "cash") {
        const saveCashOffline = () => {
          const localId = `OFFLINE-${Date.now().toString().slice(-6)}`;
          const queue = readOfflineQueue();
          queue.push({
            local_id: localId,
            created_at: new Date().toISOString(),
            payload: {
              ...payload,
              notes: `${payload.notes ? payload.notes + " | " : ""}Offline Ref: ${localId}`,
            },
          });
          writeOfflineQueue(queue);
          const offlineReceipt: POSCheckoutResponse = {
            transaction_number: localId,
            created_at: new Date().toISOString(),
            total_amount: grandTotal,
            cash_received: cashReceivedNum,
            change_amount: Math.max(0, cashReceivedNum - grandTotal),
            payment_method: "cash",
            customer_name: payload.customer_name,
            items: cart.map((c) => ({
              product_id: c.product_id || "manual",
              product_name: c.name,
              quantity: c.quantity,
              unit: "pcs",
              unit_price: c.price,
              subtotal: c.price * c.quantity,
            })),
            message: "Disimpan di perangkat (offline), otomatis masuk laporan saat internet nyala.",
          };
          setReceiptTableSnapshot(tableNumber);
          setReceiptData(offlineReceipt);
          setPaymentModalOpen(false);
          setReceiptModalOpen(true);
          setCart([]);
          setSelectedMember(null);
          setRedeemPointsInput(0);
          setAppliedVoucher(null);
          setCustomerName("");
          setTableNumber("");
          maybeAutoPrintReceipt(offlineReceipt, tableNumber);
          toast.warning(`Offline: transaksi ${localId} disimpan di perangkat`);
        };

        if (typeof navigator !== "undefined" && !navigator.onLine) {
          saveCashOffline();
        } else {
          try {
            const res = await posService.checkout(payload);
            setReceiptTableSnapshot(tableNumber);
            setReceiptData(res);
            setPaymentModalOpen(false);
            setReceiptModalOpen(true);
            setCart([]);
            setSelectedMember(null);
            setRedeemPointsInput(0);
            setCustomerName("");
            setTableNumber("");
            maybeAutoPrintReceipt(res, tableNumber);
            toast.success("Transaksi tunai tersimpan");
          } catch (checkoutErr: any) {
            if (!checkoutErr?.response) {
              setIsOffline(true);
              saveCashOffline();
            } else {
              throw checkoutErr;
            }
          }
        }
      } else {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          toast.error("QRIS butuh internet. Pakai Tunai dulu selama offline");
          return;
        }
        const chargeRes = await posService.createCoreQrisPayment(payload);
        setActiveQrisCharge({
          payment_id: chargeRes.payment_id,
          order_id: chargeRes.order_id,
          amount: Number(chargeRes.amount),
          qr_code_url: chargeRes.qr_code_url,
          qr_string: chargeRes.qr_string,
          customer_name: customerName || (selectedMember ? selectedMember.name : "Pelanggan Walk-in"),
          payload,
        });
        setQrisCountdown(900);
        setPaymentModalOpen(false);
        setQrisModalOpen(true);
        toast.info("Kode QRIS siap discan");
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        "Gagal memproses transaksi";
      toast.error(msg);
    } finally {
      setProcessingPayment(false);
    }
  };

  const formatCountdown = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  useEffect(() => {
    if (!qrisModalOpen || !activeQrisCharge) return;
    const timer = setInterval(() => {
      setQrisCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          toast.error("Waktu bayar QRIS sudah habis");
          setQrisModalOpen(false);
          setActiveQrisCharge(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [qrisModalOpen, activeQrisCharge]);

  useEffect(() => {
    if (!qrisModalOpen || !activeQrisCharge) return;

    let isMounted = true;
    const pollInterval = setInterval(async () => {
      try {
        const statusRes = await posService.checkPaymentStatus(activeQrisCharge.payment_id);
        if (!isMounted) return;

        if (statusRes.is_paid) {
          clearInterval(pollInterval);
          const verifyRes = await posService.verifyPayment({
            payment_id: activeQrisCharge.payment_id,
            ...activeQrisCharge.payload,
          });
          if (!isMounted) return;
          setReceiptTableSnapshot(tableNumber);
          setReceiptData(verifyRes);
          setQrisModalOpen(false);
          setActiveQrisCharge(null);
          setReceiptModalOpen(true);
          setCart([]);
          setSelectedMember(null);
          setRedeemPointsInput(0);
          setAppliedVoucher(null);
          setCustomerName("");
          setTableNumber("");
          maybeAutoPrintReceipt(verifyRes, tableNumber);
          toast.success("Pembayaran QRIS masuk");
        }
      } catch {
        // Silent during polling
      }
    }, 2000);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [qrisModalOpen, activeQrisCharge]);

  const handleManualCheckQris = async () => {
    if (!activeQrisCharge) return;
    try {
      setCheckingQris(true);
      const statusRes = await posService.checkPaymentStatus(activeQrisCharge.payment_id);
      if (statusRes.is_paid) {
        const verifyRes = await posService.verifyPayment({
          payment_id: activeQrisCharge.payment_id,
          ...activeQrisCharge.payload,
        });
        setReceiptTableSnapshot(tableNumber);
        setReceiptData(verifyRes);
        setQrisModalOpen(false);
        setActiveQrisCharge(null);
        setReceiptModalOpen(true);
        setCart([]);
        setSelectedMember(null);
        setRedeemPointsInput(0);
        setCustomerName("");
        setTableNumber("");
        maybeAutoPrintReceipt(verifyRes, tableNumber);
        toast.success("Pembayaran QRIS lunas");
      } else {
        toast.info("Pembayaran belum masuk, tunggu pelanggan selesai scan");
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        "Gagal cek status pembayaran";
      toast.error(msg);
    } finally {
      setCheckingQris(false);
    }
  };

  // Send WA receipt
  const handleSendWaReceipt = async () => {
    if (!waPhone.trim()) {
      return toast.error("Isi nomor WhatsApp pelanggan dulu");
    }
    if (!receiptData) return;

    try {
      setSendingWa(true);
      const itemsList = receiptData.items
        ?.map((i) => `- ${i.quantity}x ${i.product_name} (${formatIDR(i.subtotal)})`)
        .join("\n");

      const pointsInfo = receiptData.points_earned
        ? `\n*Poin Didapat: +${receiptData.points_earned} Poin*\nTotal Saldo Poin: ${receiptData.customer_points ?? 0} Poin\n`
        : "";

      const message = `*STRUK DIGITAL ${activeTenant?.business_name || "MITRA RESTO"}*
Nomor: ${receiptData.transaction_number || receiptData.order_id || receiptData.transaction_id || "-"}
Tanggal: ${formatDate(receiptData.created_at || new Date().toISOString())}
Pelanggan: ${receiptData.customer_name || "Pelanggan"}
${tableNumber ? `Meja: ${tableNumber}\n` : ""}${pointsInfo}
*Rincian Belanja:*
${itemsList}

*Total: ${formatIDR(receiptData.total_amount)}*
Metode: ${receiptData.payment_method?.toUpperCase()}
${receiptData.change_amount ? `Kembalian: ${formatIDR(receiptData.change_amount)}` : ""}

Terima kasih sudah mampir.`;

      await whatsappService.sendMessage({
        phone: waPhone.trim(),
        message,
      });
      toast.success("Struk terkirim ke WhatsApp");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Gagal kirim struk ke WhatsApp");
    } finally {
      setSendingWa(false);
    }
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const renderCartPanel = (showCloseButton = false) => (
    <>
      {/* Cart Header: Customer & Table */}
      <div className="p-3.5 sm:p-4 border-b border-slate-200 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="h-4 w-4 text-red-600 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 truncate">Pesanan Aktif</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Badge variant="secondary" className="rounded-full tabular-nums">
              {totalCartCount} item
            </Badge>
            {showCloseButton && (
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Tutup keranjang"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0">
            <Label htmlFor="pos-cust-name" className="text-[11px] text-slate-600 mb-1">
              Nama Pelanggan
            </Label>
            <Input
              id="pos-cust-name"
              type="text"
              placeholder="Walk-in"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="h-9 bg-slate-50 focus-visible:bg-white text-xs"
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor="pos-table-num" className="text-[11px] text-slate-600 mb-1">
              Nomor Meja
            </Label>
            <Input
              id="pos-table-num"
              type="text"
              placeholder="Meja 1 / Bar"
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              className="h-9 bg-slate-50 focus-visible:bg-white text-xs"
            />
          </div>
        </div>
      </div>

      {/* Cart Items List */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-2.5">
        {cart.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-1.5">
            <Coffee className="mx-auto h-9 w-9 text-slate-300" />
            <p className="text-xs font-semibold text-slate-700">
              Belum ada pesanan
            </p>
            <p className="text-[11px] text-slate-500">
              Pilih menu di sebelah kiri untuk mulai
            </p>
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h5 className="text-xs font-semibold text-slate-900 truncate">
                    {item.name}
                  </h5>
                  <span className="font-mono tabular-nums text-xs text-slate-600 font-medium">
                    {formatIDR(item.price)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeFromCart(item.id)}
                  className="p-1.5 -m-1 rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors shrink-0"
                  aria-label={`Hapus ${item.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {/* Quantity Controls (touch-friendly) */}
                <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.id, -1)}
                    className="h-8 w-8 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200 rounded-l-lg"
                    aria-label={`Kurangi ${item.name}`}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-8 text-center font-mono tabular-nums text-xs font-semibold text-slate-900">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.id, 1)}
                    className="h-8 w-8 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200 rounded-r-lg"
                    aria-label={`Tambah ${item.name}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 truncate">
                  {formatIDR(item.price * item.quantity)}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Member Account, Cost Summary & Checkout Button */}
      <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-white space-y-2.5 shrink-0">
        {/* Member Account / Loyalty Points Input */}
        {!selectedMember ? (
          <div className="relative space-y-1.5">
            <Label htmlFor="pos-member-search" className="text-[11px] mb-0">
              Member &amp; Poin
            </Label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <UserCheck className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                <Input
                  id="pos-member-search"
                  type="text"
                  placeholder="Cari no. HP atau nama"
                  value={memberSearch}
                  onChange={(e) => handleSearchMember(e.target.value)}
                  onFocus={() => {
                    if (memberSearch.trim()) setMemberDropdownOpen(true);
                  }}
                  className="h-9 pl-8 pr-2 text-xs"
                />
                {searchingMember && (
                  <RefreshCw className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-500 animate-spin" />
                )}
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => handleSearchMember(memberSearch)}
                disabled={searchingMember || !memberSearch.trim()}
                className="h-9 bg-slate-900 hover:bg-slate-800 text-white shrink-0"
              >
                Cek
              </Button>
            </div>

            {/* Member Search Dropdown */}
            {memberDropdownOpen && (
              <div className="absolute left-0 right-0 bottom-full mb-1 z-30 rounded-xl border border-slate-200 bg-white shadow-lg p-1.5 space-y-1 max-h-48 overflow-y-auto">
                {memberResults.length > 0 ? (
                  memberResults.map((cust) => (
                    <button
                      key={cust.id}
                      type="button"
                      onClick={() => handleSelectMember(cust)}
                      className="w-full flex items-center justify-between rounded-lg p-2 text-left hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{cust.name}</div>
                        <div className="text-[10px] text-slate-600 font-mono tabular-nums">{cust.phone_number}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-block rounded-md bg-emerald-50 text-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold font-mono tabular-nums">
                          {cust.points} Poin
                        </span>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="p-2 text-center space-y-1.5">
                    <p className="text-[11px] text-slate-600">Belum terdaftar sebagai member</p>
                    <button
                      type="button"
                      onClick={handleQuickRegisterMember}
                      disabled={registeringMember}
                      className="w-full rounded-lg bg-red-600 hover:bg-red-700 px-2 py-1.5 text-[11px] font-semibold text-white transition-colors"
                    >
                      {registeringMember ? "Mendaftarkan..." : `Daftar Member "${memberSearch.trim()}"`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white shrink-0">
                <UserCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {selectedMember.name}
                  </span>
                  <span className="rounded bg-emerald-200/60 text-emerald-800 px-1.5 py-0.5 text-[10px] font-semibold shrink-0">
                    Member
                  </span>
                </div>
                <div className="text-[10px] text-slate-600 font-mono tabular-nums truncate">
                  {selectedMember.phone_number} · <span className="font-semibold text-emerald-700">{selectedMember.points} Poin</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRemoveMember}
              className="text-slate-500 hover:text-red-600 p-1.5 rounded-md transition-colors shrink-0"
              title="Ganti member"
              aria-label="Hapus member terpilih"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Loyalty Points Redemption & Preview */}
        {selectedMember && (
          <div className="space-y-1.5">
            {selectedMember.points > 0 && subtotal >= 100 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-amber-900">
                    Tukar Poin (1 poin = Rp 100)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setRedeemPointsInput(
                        effectiveRedeemPoints > 0 ? 0 : maxRedeemablePoints
                      )
                    }
                    className="text-[11px] font-semibold text-amber-800 underline hover:text-amber-950"
                  >
                    {effectiveRedeemPoints > 0
                      ? "Batal Pakai"
                      : `Pakai ${maxRedeemablePoints} Poin`}
                  </button>
                </div>
                {effectiveRedeemPoints > 0 && (
                  <div className="flex items-center justify-between text-[11px] text-amber-900">
                    <span className="tabular-nums">Potongan {effectiveRedeemPoints} poin</span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      -{formatIDR(pointsDiscountAmount)}
                    </span>
                  </div>
                )}
              </div>
            )}
            <div className="flex justify-between items-center text-xs text-emerald-800 bg-emerald-50/70 px-2.5 py-1 rounded-lg border border-emerald-200/60">
              <span className="font-medium">Poin didapat</span>
              <span className="font-mono tabular-nums font-semibold">+{potentialPoints} Poin</span>
            </div>
          </div>
        )}

        {/* Promo Voucher Input */}
        {cart.length > 0 && (
          <div>
            {appliedVoucher ? (
              <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px]">
                <span className="font-semibold text-red-800 truncate tabular-nums">
                  Voucher {appliedVoucher.code} (-{formatIDR(voucherDiscount)})
                </span>
                <button
                  type="button"
                  onClick={() => setAppliedVoucher(null)}
                  className="text-red-700 font-semibold hover:underline ml-2 shrink-0"
                >
                  Hapus
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Input
                  type="text"
                  placeholder="Kode voucher"
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleApplyPosVoucher();
                    }
                  }}
                  className="h-8 text-xs font-mono uppercase"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={applyingVoucher || !voucherInput.trim()}
                  onClick={handleApplyPosVoucher}
                  className="h-8 text-xs shrink-0"
                >
                  {applyingVoucher ? "..." : "Pakai"}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Pricing Lines */}
        <div className="space-y-1 pt-1 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums font-semibold">{formatIDR(subtotal)}</span>
          </div>
          {voucherDiscount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Voucher ({appliedVoucher?.code})</span>
              <span className="font-mono tabular-nums font-semibold">-{formatIDR(voucherDiscount)}</span>
            </div>
          )}
          {pointsDiscountAmount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span className="tabular-nums">Potongan Poin ({effectiveRedeemPoints} poin)</span>
              <span className="font-mono tabular-nums font-semibold">-{formatIDR(pointsDiscountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline text-sm font-semibold text-slate-900 pt-1.5 border-t border-slate-100">
            <span>Total</span>
            <span className="font-mono tabular-nums text-base font-semibold text-red-600">
              {formatIDR(grandTotal)}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setCart([]);
              handleRemoveMember();
            }}
            disabled={cart.length === 0}
            className="h-11 rounded-xl text-slate-700 shrink-0 px-3"
            title="Kosongkan keranjang"
          >
            Reset
          </Button>
          <Button
            type="button"
            onClick={() => {
              setMobileCartOpen(false);
              handleOpenPayment();
            }}
            disabled={cart.length === 0}
            className="h-11 flex-1 min-w-0 rounded-xl font-semibold text-xs sm:text-sm"
          >
            <CreditCard className="h-4 w-4 shrink-0" />
            <span className="truncate tabular-nums">Bayar · {formatIDR(grandTotal)}</span>
          </Button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden h-full relative">
      {/* LEFT: PRODUCTS CATALOG */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-slate-50 md:border-r border-slate-200">
        {/* Top Controls: Search, Category Chips, Add Manual & Printer Buttons */}
        <div className="p-3 sm:p-4 bg-white border-b border-slate-200 space-y-2.5 shrink-0">
          {(isOffline || offlineQueueCount > 0) && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <div className="font-medium">
                {isOffline ? (
                  <span>
                    <strong>Lagi Offline:</strong> Kasir tetap jalan untuk bayar tunai &amp; item manual.
                  </span>
                ) : (
                  <span>
                    <strong className="tabular-nums">{offlineQueueCount} transaksi</strong> belum masuk ke laporan online.
                  </span>
                )}
                {isOffline && offlineQueueCount > 0 && (
                  <span className="ml-1.5 font-semibold tabular-nums">({offlineQueueCount} tersimpan di perangkat)</span>
                )}
              </div>
              {offlineQueueCount > 0 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={syncingOffline || isOffline}
                  onClick={() => syncOfflineQueue(false)}
                  className="h-7 bg-amber-800 hover:bg-amber-900 text-white text-xs"
                >
                  {syncingOffline ? "Menyimpan..." : "Simpan ke Laporan"}
                </Button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500 pointer-events-none" />
              <Input
                type="text"
                placeholder="Cari menu atau kode"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 bg-slate-50 focus-visible:bg-white text-xs sm:text-sm"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setManualModalOpen(true)}
                className="h-9 shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-red-600" />
                <span className="hidden xl:inline">Item Manual</span>
                <span className="xl:hidden">Manual</span>
              </Button>
              <ThermalPrinterControl storeName={activeTenant?.business_name} compact />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={fetchProducts}
                title="Muat ulang menu"
                aria-label="Muat ulang daftar menu"
                className="h-9 w-9 shrink-0"
              >
                <RefreshCw className={`h-4 w-4 ${loadingProducts ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          {/* Categories Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {categories.map((cat) => (
              <Button
                key={cat}
                type="button"
                size="sm"
                variant={selectedCategory === cat ? "default" : "secondary"}
                onClick={() => setSelectedCategory(cat)}
                className="h-8 whitespace-nowrap shrink-0"
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 pb-24 md:pb-4">
          {loadingProducts ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, idx) => (
                <Card key={idx}>
                  <CardContent className="p-2.5 space-y-2.5">
                    <Skeleton className="h-24 w-full rounded-lg" />
                    <Skeleton className="h-3.5 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <Card className="mx-auto max-w-md mt-8">
              <CardContent className="p-8 text-center space-y-2">
                <Coffee className="mx-auto h-8 w-8 text-slate-300" />
                <p className="text-sm font-semibold text-slate-900">
                  {searchQuery || selectedCategory !== "Semua"
                    ? "Menu tidak ketemu"
                    : "Daftar menu masih kosong"}
                </p>
                <p className="text-xs text-slate-600">
                  {searchQuery || selectedCategory !== "Semua"
                    ? "Coba kata kunci lain atau lihat semua kategori."
                    : "Tambahkan menu dulu di halaman Daftar Menu."}
                </p>
                {(searchQuery || selectedCategory !== "Semua") && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("Semua");
                    }}
                  >
                    Reset Filter
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
              {filteredProducts.map((p) => {
                const inCart = cart.find((i) => i.product_id === p.id);
                const isOutOfStock = p.in_stock === false;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => addToCart(p)}
                    className={`group relative flex flex-col justify-between rounded-xl border p-2.5 text-left shadow-xs transition-colors min-w-0 ${
                      isOutOfStock
                        ? "border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed"
                        : "border-slate-200 bg-white hover:border-red-500 hover:shadow-sm active:scale-[0.98]"
                    }`}
                  >
                    <div className="min-w-0 w-full">
                      {/* Product Image Thumbnail */}
                      <div className="relative h-24 sm:h-28 w-full mb-2 overflow-hidden rounded-lg bg-slate-100 border border-slate-100 flex items-center justify-center">
                        {p.image_url ? (
                          <img
                            src={getImageUrl(p.image_url)}
                            alt={p.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <Coffee className="h-7 w-7 text-slate-300" />
                        )}
                        {isOutOfStock && (
                          <span className="absolute inset-0 flex items-center justify-center bg-slate-900/55 text-xs font-semibold text-white">
                            Habis
                          </span>
                        )}
                        {inCart && !isOutOfStock && (
                          <span className="absolute top-1.5 right-1.5 flex h-6 min-w-6 px-1 items-center justify-center rounded-full bg-red-600 text-[11px] font-semibold tabular-nums text-white shadow-sm">
                            {inCart.quantity}
                          </span>
                        )}
                      </div>

                      {/* Category Badge */}
                      <div className="flex items-center justify-between mb-1">
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 truncate max-w-full">
                          {p.category || "Umum"}
                        </span>
                      </div>

                      <h4 className="text-xs sm:text-[13px] font-semibold text-slate-900 group-hover:text-red-600 line-clamp-2 leading-snug">
                        {p.name}
                      </h4>
                    </div>

                    <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 w-full">
                      <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 truncate">
                        {formatIDR(p.price)}
                      </span>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 group-hover:bg-red-600 group-hover:text-white transition-colors">
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT: CART SIDEBAR (md+ including Tablet 768x1024 and Desktop) */}
      <aside className="hidden md:flex md:w-[300px] lg:w-[320px] xl:w-[360px] shrink-0 flex-col bg-white border-l border-slate-200 min-h-0">
        {renderCartPanel(false)}
      </aside>

      {/* MOBILE STICKY BOTTOM CART BAR (< md) */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-xs px-3 py-2.5 shadow-lg">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="flex h-12 w-full items-center justify-between rounded-xl bg-red-600 px-4 text-white shadow-sm active:scale-[0.99] transition-transform"
        >
          <span className="flex items-center gap-2 text-xs font-semibold tabular-nums">
            <ShoppingBag className="h-4 w-4" />
            <span>Pesanan Aktif ({totalCartCount} item)</span>
          </span>
          <span className="font-mono tabular-nums text-sm font-semibold">
            {formatIDR(grandTotal)}
          </span>
        </button>
      </div>

      {/* MOBILE CART SLIDE-UP DRAWER (< md) */}
      {mobileCartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang Pesanan Aktif"
        >
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileCartOpen(false)}
          />
          <div className="relative z-10 flex h-[88dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl overflow-hidden">
            {renderCartPanel(true)}
          </div>
        </div>
      )}

      {/* MODAL 1: TAMBAH ITEM MANUAL */}
      <Dialog open={manualModalOpen} onOpenChange={setManualModalOpen}>
        <DialogContent onClose={() => setManualModalOpen(false)} className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-semibold">Tambah Item Manual</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddManualItem} className="space-y-3.5">
            <div>
              <Label htmlFor="pos-manual-name">Nama Item</Label>
              <Input
                id="pos-manual-name"
                type="text"
                required
                placeholder="Contoh: Es Kopi Custom"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="pos-manual-price">Harga Satuan (Rp)</Label>
              <Input
                id="pos-manual-price"
                type="number"
                required
                placeholder="25000"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                className="font-mono tabular-nums"
              />
            </div>

            <DialogFooter className="border-t border-slate-100 pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit">Tambahkan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: PEMBAYARAN KASIR (TUNAI & QRIS) */}
      <Dialog open={paymentModalOpen} onOpenChange={setPaymentModalOpen}>
        <DialogContent onClose={() => setPaymentModalOpen(false)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Pembayaran</DialogTitle>
            <DialogDescription>Pilih cara bayar</DialogDescription>
          </DialogHeader>

          <Card className="bg-slate-50 shadow-none">
            <CardContent className="p-4 text-center">
              <span className="text-xs font-medium text-slate-600">
                Total Tagihan
              </span>
              <div className="text-2xl font-semibold text-red-600 font-mono tabular-nums mt-1">
                {formatIDR(grandTotal)}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPaymentMethod("cash")}
              className={`h-11 rounded-xl ${
                paymentMethod === "cash"
                  ? "border-red-600 bg-red-50 text-red-700 hover:bg-red-50 hover:text-red-700"
                  : "text-slate-700"
              }`}
            >
              <Banknote className="h-4 w-4" />
              <span>Tunai</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPaymentMethod("qris")}
              className={`h-11 rounded-xl ${
                paymentMethod === "qris"
                  ? "border-red-600 bg-red-50 text-red-700 hover:bg-red-50 hover:text-red-700"
                  : "text-slate-700"
              }`}
            >
              <img src="/images/payments/qris.jpg" alt="QRIS" className="h-4 w-4 object-contain rounded shrink-0" />
              <span>QRIS</span>
            </Button>
          </div>

          {paymentMethod === "cash" && (
            <div className="space-y-3 pt-1">
              <div>
                <Label htmlFor="pos-cash-received">Uang Diterima (Rp)</Label>
                <Input
                  id="pos-cash-received"
                  type="number"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  className="h-10 text-sm font-mono tabular-nums font-semibold"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([grandTotal, 10000, 20000, 50000, 100000])).map((denom) => (
                  <Button
                    key={denom}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCashReceived(denom.toString())}
                    className="h-7 bg-slate-50 text-[11px] tabular-nums"
                  >
                    {denom === grandTotal ? "Uang Pas" : formatIDR(denom)}
                  </Button>
                ))}
              </div>

              <div className="rounded-xl bg-slate-100 p-3 flex justify-between items-center text-xs">
                <span className="font-semibold text-slate-700">Kembalian</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                  {formatIDR(changeAmount)}
                </span>
              </div>
            </div>
          )}

          {paymentMethod === "qris" && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
              <div className="flex items-center gap-2 font-semibold text-slate-900 mb-1">
                <img src="/images/payments/qris.jpg" alt="QRIS" className="h-4 w-4 object-contain rounded" />
                <span>QRIS</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Kode QRIS langsung muncul di layar. Pembayaran terdeteksi otomatis begitu pelanggan selesai bayar.
              </p>
            </div>
          )}

          <DialogFooter className="border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPaymentModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={handleExecutePayment}
              disabled={processingPayment}
              className="font-semibold"
            >
              {processingPayment ? "Memproses..." : paymentMethod === "cash" ? "Bayar & Simpan" : "Tampilkan QRIS"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2.5: QRIS MIDTRANS CORE API IN-APP */}
      <Dialog open={qrisModalOpen && Boolean(activeQrisCharge)} onOpenChange={setQrisModalOpen}>
        {activeQrisCharge && (
          <DialogContent className="max-w-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <img
                  src="/images/payments/qris.jpg"
                  alt="QRIS Logo"
                  className="h-6 w-auto object-contain rounded"
                />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 leading-tight">
                    Pembayaran QRIS
                  </h3>
                  <p className="text-[10px] text-slate-600 font-mono tabular-nums">
                    {activeQrisCharge.order_id}
                  </p>
                </div>
              </div>
              <Badge variant="warning" className="gap-1 rounded-full px-2.5 py-1 font-mono tabular-nums">
                <Clock className="h-3.5 w-3.5 text-amber-700" />
                <span>{formatCountdown(qrisCountdown)}</span>
              </Badge>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-center">
              <div className="text-[11px] font-medium text-slate-600">
                Total Tagihan
              </div>
              <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {formatIDR(activeQrisCharge.amount)}
              </div>
              {activeQrisCharge.customer_name && (
                <div className="text-[11px] text-slate-600 mt-1">
                  Pelanggan: <span className="font-semibold text-slate-800">{activeQrisCharge.customer_name}</span>
                  {tableNumber ? ` · Meja ${tableNumber}` : ""}
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center p-3 rounded-2xl bg-white border border-slate-200 shadow-inner">
              {activeQrisCharge.qr_code_url ? (
                <img
                  src={activeQrisCharge.qr_code_url}
                  alt="Kode QRIS"
                  className="h-56 w-56 object-contain rounded-lg"
                />
              ) : (
                <div className="h-56 w-56 flex flex-col items-center justify-center text-slate-500 gap-2 border border-dashed rounded-lg">
                  <QrCode className="h-12 w-12 text-slate-400" />
                  <span className="text-xs">Memuat QRIS...</span>
                </div>
              )}
              <div className="text-center mt-2.5 px-2 space-y-2">
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Scan kode QR lewat m-banking atau e-wallet
                </p>
                <div className="flex items-center justify-center gap-1.5 pt-0.5">
                  <div className="h-6 w-9 rounded border border-slate-200 bg-white p-0.5 flex items-center justify-center shadow-2xs" title="Bank Central Asia">
                    <img src="/images/payments/bca.png" alt="BCA" className="h-full w-full object-contain" />
                  </div>
                  <div className="h-6 w-9 rounded border border-slate-200 bg-white p-0.5 flex items-center justify-center shadow-2xs" title="Bank Mandiri">
                    <img src="/images/payments/mandiri.png" alt="Mandiri" className="h-full w-full object-contain" />
                  </div>
                  <div className="h-6 w-9 rounded border border-slate-200 bg-white p-0.5 flex items-center justify-center shadow-2xs" title="Bank Rakyat Indonesia">
                    <img src="/images/payments/bri.png" alt="BRI" className="h-full w-full object-contain" />
                  </div>
                  <div className="h-6 w-9 rounded border border-slate-200 bg-white p-0.5 flex items-center justify-center shadow-2xs" title="Bank Negara Indonesia">
                    <img src="/images/payments/bni.jpg" alt="BNI" className="h-full w-full object-contain" />
                  </div>
                  <div className="h-6 w-9 rounded border border-slate-200 bg-white p-0.5 flex items-center justify-center shadow-2xs" title="QRIS Standard">
                    <img src="/images/payments/qris.jpg" alt="QRIS" className="h-full w-full object-contain" />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-emerald-800 bg-emerald-50 rounded-xl border border-emerald-200/70">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              <span className="text-[11px]">Menunggu pembayaran masuk...</span>
            </div>

            <div className="space-y-2 pt-1">
              <Button
                type="button"
                onClick={handleManualCheckQris}
                disabled={checkingQris}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-10"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checkingQris ? "animate-spin" : ""}`} />
                <span>{checkingQris ? "Mengecek..." : "Cek Status"}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setQrisModalOpen(false);
                  setActiveQrisCharge(null);
                  setPaymentModalOpen(true);
                }}
                className="w-full rounded-xl"
              >
                Ganti Cara Bayar
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>

      {/* MODAL 3: STRUK TRANSAKSI & CETAK / WA */}
      <Dialog open={receiptModalOpen && Boolean(receiptData)} onOpenChange={setReceiptModalOpen}>
        {receiptData && (
          <DialogContent className="max-w-sm">
            <div className="text-center border-b border-dashed border-slate-200 pb-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mb-2">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                Pembayaran Berhasil
              </h3>
              <p className="font-mono tabular-nums text-xs text-slate-600 mt-0.5">
                {receiptData.transaction_number || receiptData.order_id || receiptData.transaction_id || "-"}
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Pelanggan</span>
                <span className="font-semibold text-slate-800">
                  {receiptData.customer_name || "Pelanggan Walk-in"}
                </span>
              </div>
              {tableNumber && (
                <div className="flex justify-between text-slate-600">
                  <span>Nomor Meja</span>
                  <span className="font-semibold text-slate-800">{tableNumber}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Cara Bayar</span>
                <span className="font-semibold uppercase text-slate-800">
                  {receiptData.payment_method === "cash" ? "Tunai" : receiptData.payment_method}
                </span>
              </div>
              <div className="flex justify-between text-slate-900 font-semibold text-sm pt-2 border-t border-slate-100">
                <span>Total Bayar</span>
                <span className="font-mono tabular-nums font-semibold text-red-600">
                  {formatIDR(receiptData.total_amount)}
                </span>
              </div>
            </div>

            {receiptData.points_earned ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3 space-y-1 text-center">
                <div className="text-xs font-semibold text-emerald-800 flex items-center justify-center gap-1.5 tabular-nums">
                  <UserCheck className="h-4 w-4 text-emerald-600" />
                  <span>+{receiptData.points_earned} poin didapat</span>
                </div>
                {receiptData.customer_points !== undefined && (
                  <div className="text-[11px] text-emerald-700">
                    Total poin member:{" "}
                    <span className="font-semibold font-mono tabular-nums">
                      {receiptData.customer_points}
                    </span>{" "}
                    poin
                  </div>
                )}
              </div>
            ) : null}

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <Label htmlFor="pos-wa-receipt" className="text-[11px] mb-0">
                Kirim struk ke WhatsApp
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="pos-wa-receipt"
                  type="text"
                  placeholder="081234567890"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  className="h-8 flex-1 font-mono tabular-nums"
                />
                <Button
                  type="button"
                  variant="success"
                  size="sm"
                  onClick={handleSendWaReceipt}
                  disabled={sendingWa}
                >
                  <Send className="h-3 w-3" />
                  <span>Kirim</span>
                </Button>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  disabled={printingReceipt}
                  onClick={() => handlePrintThermalReceipt(receiptData, receiptTableSnapshot, false)}
                  className={`flex-1 rounded-xl ${
                    printerStatus.connected
                      ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                      : "bg-slate-900 hover:bg-slate-800 text-white"
                  }`}
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>
                    {printingReceipt ? "Mencetak..." : "Cetak RPP02N"}
                  </span>
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setReceiptModalOpen(false);
                    setReceiptData(null);
                  }}
                  className="flex-1 rounded-xl font-semibold"
                >
                  Transaksi Baru
                </Button>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 px-1">
                <span>
                  {printerStatus.connected
                    ? `Terhubung: ${printerStatus.deviceName}`
                    : "Klik Cetak RPP02N lalu pilih port Bluetooth"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handlePrintThermalReceipt(receiptData, receiptTableSnapshot, true)
                  }
                  className="font-semibold text-slate-800 hover:underline"
                >
                  Cetak via Browser
                </button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

export default function PosPage() {
  return (
    <Suspense fallback={<PosRouteSkeleton pathname="/pos" />}>
      <PosContent />
    </Suspense>
  );
}
