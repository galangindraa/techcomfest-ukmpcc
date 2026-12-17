"use client";

import { useState, useEffect, useMemo, use } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { storeService } from "@/services/store.service";
import {
  deliveryService,
  DeliveryAreaOption,
  DeliveryRateOption,
} from "@/services/delivery.service";
import { useCustomerStore } from "@/stores/customer.store";
import { useCartStore } from "@/stores/cart.store";
import { POSProductItem, StoreVoucher } from "@/types/api";
import { formatIDR, getImageUrl } from "@/lib/utils";
import { StoreNotFound } from "@/components/store-not-found";
import { LocationPinPicker, PickedLocation } from "@/components/location-pin-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  Search,
  Plus,
  Minus,
  ShoppingBag,
  Trash2,
  CheckCircle2,
  Tag,
  User,
  Phone,
  ArrowRight,
  X,
  CreditCard,
  Banknote,
  QrCode,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  Share2,
  Flame,
  Snowflake,
  Coffee,
  Lock,
  Eye,
  EyeOff,
  History,
  Receipt,
  LayoutGrid,
  List,
  Copy,
  Check,
  Clock,
  RefreshCw,
  Building2,
  AlertCircle,
  Truck,
  MapPin,
  Users,
} from "lucide-react";

const isDrinkProduct = (category?: string) => {
  if (!category) return false;
  const c = category.toLowerCase();
  return (
    c.includes("minum") ||
    c.includes("kopi") ||
    c.includes("coffee") ||
    c.includes("beverage") ||
    c.includes("tea") ||
    c.includes("drink")
  );
};

const getCourierLogo = (code?: string | null): string | null => {
  const c = (code || "").toLowerCase();
  if (c.includes("gojek") || c.includes("gosend")) return "/couriers/gojek.png";
  if (c.includes("grab")) return "/couriers/grab.png";
  return null;
};

const formatCategoryName = (cat: string) => {
  if (cat === "ALL") return "Semua Menu";
  return cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase();
};

export default function StoreTableOrderingPage({
  params,
}: {
  params:
    | Promise<{ businessSlug: string; table?: string }>
    | { businessSlug: string; table?: string };
}) {
  const resolvedParams =
    params && typeof (params as any).then === "function"
      ? use(params as Promise<{ businessSlug: string; table?: string }>)
      : (params as { businessSlug: string; table?: string });
  const businessSlug = resolvedParams.businessSlug;
  const isTableOrder = Boolean(resolvedParams.table);
  const tableParam = resolvedParams.table || "";
  const router = useRouter();
  const pathname = usePathname();
  const loginHref =
    pathname && pathname.startsWith(`/store/${businessSlug}`)
      ? `/store/${businessSlug}/login?redirect=${encodeURIComponent(pathname)}`
      : `/store/${businessSlug}/login`;
  const registerHref =
    pathname && pathname.startsWith(`/store/${businessSlug}`)
      ? `/store/${businessSlug}/register?redirect=${encodeURIComponent(pathname)}`
      : `/store/${businessSlug}/register`;

  // Customer Store
  const { customer, setCustomer, vouchers, setVouchers, hydrateCustomer } = useCustomerStore();

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    hydrateCustomer(businessSlug);
    useCartStore.getState().syncStoreScope(businessSlug);
    const activeToken = useCustomerStore.getState().customerToken;
    if (activeToken) {
      // Sync store-specific loyalty points, tier, and vouchers for this store using the global SSO token
      storeService
        .getCustomerProfile(businessSlug, {})
        .then((res) => {
          if (res?.customer) {
            setCustomer(res.customer, undefined, businessSlug);
            setVouchers(res.vouchers || []);
          }
        })
        .catch((err) => {
          if (err?.response?.status === 401) {
            useCustomerStore.getState().logoutCustomer(businessSlug);
          }
        });
    }
    if (typeof window !== "undefined") {
      const qsBranch = new URLSearchParams(window.location.search).get("branch") || "";
      if (qsBranch) {
        setUrlLockedBranchId(qsBranch);
        setSelectedBranchId(qsBranch);
        setBranchConfirmed(true);
      } else {
        const savedBranch = window.sessionStorage.getItem(`mitra_store_branch_${businessSlug}`) || "";
        if (savedBranch) {
          setSelectedBranchId(savedBranch);
          setBranchConfirmed(true);
        }
      }
    }
  }, [hydrateCustomer, businessSlug]);

  // Cart Store
  const {
    items,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
    tableNumber,
    setTableNumber,
    customerName,
    customerPhone,
    setCustomerInfo,
    voucherCode,
    discountAmount,
    applyVoucher,
    removeVoucher,
    subtotal,
    grandTotal,
    totalItems,
  } = useCartStore();

  const [storeInfo, setStoreInfo] = useState<any>(null);
  const [storeNotFound, setStoreNotFound] = useState(false);
  const [products, setProducts] = useState<POSProductItem[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [urlLockedBranchId, setUrlLockedBranchId] = useState<string>("");
  const [branchConfirmed, setBranchConfirmed] = useState<boolean>(false);
  const [branchPickerOpen, setBranchPickerOpen] = useState<boolean>(false);
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeLayout, setActiveLayout] = useState<"grid" | "list">("list");

  const accentColor =
    storeInfo?.business?.store_accent_color ||
    storeInfo?.store_accent_color ||
    storeInfo?.accent_color ||
    "#dc2626";

  useEffect(() => {
    setActiveLayout("list");
  }, [storeInfo]);

  // Drawers & Modals
  const [selectedProduct, setSelectedProduct] = useState<POSProductItem | null>(null);
  const [productCustomizationOpen, setProductCustomizationOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  const [activeStoreTab, setActiveStoreTab] = useState<"menu" | "vouchers">("menu");
  const [applyingVoucherCode, setApplyingVoucherCode] = useState<string | null>(null);
  const [manualVoucherInput, setManualVoucherInput] = useState("");
  const [paymentDrawerOpen, setPaymentDrawerOpen] = useState(false);
  const [orderSuccessOpen, setOrderSuccessOpen] = useState(false);
  const [lastOrderDetails, setLastOrderDetails] = useState<any>(null);

  // Customization Options for Figma "User Menu"
  const [tempOption, setTempOption] = useState<"Dingin" | "Panas">("Dingin");
  const [sugarOption, setSugarOption] = useState("Normal (100%)");
  const [iceOption, setIceOption] = useState("Normal Ice");
  const [customNotes, setCustomNotes] = useState("");
  const [customQty, setCustomQty] = useState(1);

  const [customVoucherInput, setCustomVoucherInput] = useState("");

  // Fulfillment mode:
  // /store/[slug]/[table] -> Dine In (table order)
  // /store/[slug]         -> Takeaway by default, with Delivery toggle when Biteship is enabled
  const isDeliveryAvailable = !isTableOrder && Boolean(storeInfo?.delivery_enabled);
  const [selectedOrderMode, setSelectedOrderMode] = useState<"COUNTER_PICKUP" | "DELIVERY">("COUNTER_PICKUP");
  const fulfillmentMode: "COUNTER_PICKUP" | "DELIVERY" =
    isDeliveryAvailable && selectedOrderMode === "DELIVERY" ? "DELIVERY" : "COUNTER_PICKUP";
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [deliveryPostalCode, setDeliveryPostalCode] = useState("");
  const [deliveryLatitude, setDeliveryLatitude] = useState<number | null>(null);
  const [deliveryLongitude, setDeliveryLongitude] = useState<number | null>(null);
  const [deliveryPinLabel, setDeliveryPinLabel] = useState("");
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [deliveryAreaSearch, setDeliveryAreaSearch] = useState("");
  const [deliveryAreaResults, setDeliveryAreaResults] = useState<DeliveryAreaOption[]>([]);
  const [searchingDeliveryArea, setSearchingDeliveryArea] = useState(false);
  const [selectedDeliveryArea, setSelectedDeliveryArea] = useState<DeliveryAreaOption | null>(null);
  const [deliveryRates, setDeliveryRates] = useState<DeliveryRateOption[]>([]);
  const [loadingRates, setLoadingRates] = useState(false);
  const [selectedRate, setSelectedRate] = useState<DeliveryRateOption | null>(null);

  const shippingFee = fulfillmentMode === "DELIVERY" && selectedRate ? selectedRate.price : 0;
  const finalPayableTotal = grandTotal() + shippingFee;

  // Split Bill (Patungan) state
  const [checkoutSplitEnabled, setCheckoutSplitEnabled] = useState(false);
  const [splitMode, setSplitMode] = useState<"EQUAL" | "BY_ITEM">("EQUAL");
  const [splitCount, setSplitCount] = useState(2);
  const [itemSplitAssign, setItemSplitAssign] = useState<Record<string, number>>({});
  const [joinSplitOpen, setJoinSplitOpen] = useState(false);
  const [joinSplitCode, setJoinSplitCode] = useState("");

  const hasDeliveryPin = deliveryLatitude !== null && deliveryLongitude !== null;

  const fetchDeliveryRates = async (opts: {
    area?: DeliveryAreaOption | null;
    lat?: number | null;
    lng?: number | null;
    postalCode?: string;
  }) => {
    if (!storeInfo?.delivery_enabled) return;
    try {
      setLoadingRates(true);
      setSelectedRate(null);
      const rates = await deliveryService.getPublicRates(businessSlug, {
        branch_id: selectedBranchId || storeInfo?.selected_branch_id || undefined,
        destination_area_id: opts.area?.id || undefined,
        destination_postal_code: opts.area?.postal_code || opts.postalCode || undefined,
        destination_latitude: opts.lat ?? undefined,
        destination_longitude: opts.lng ?? undefined,
        items:
          items.length > 0
            ? items.map((i) => ({
                name: i.name,
                value: Math.max(1000, Math.round(i.price)),
                quantity: i.quantity,
                weight: 350,
              }))
            : [{ name: "Estimasi Pesanan", value: 25000, quantity: 1, weight: 350 }],
      });
      setDeliveryRates(rates);
      if (rates.length > 0) {
        setSelectedRate(rates[0]);
      } else {
        toast.warning("Belum ada kurir yang melayani titik lokasi ini.");
      }
    } catch (err: any) {
      setDeliveryRates([]);
      toast.error(err?.response?.data?.detail || "Belum bisa hitung ongkir sekarang.");
    } finally {
      setLoadingRates(false);
    }
  };

  const handleConfirmMapPin = async (loc: PickedLocation) => {
    setDeliveryLatitude(loc.latitude);
    setDeliveryLongitude(loc.longitude);
    setDeliveryAddress(loc.address);
    if (loc.postal_code) setDeliveryPostalCode(loc.postal_code);
    setDeliveryPinLabel(loc.area_label || loc.address);

    if (typeof window !== "undefined") {
      localStorage.setItem(
        `mitra_saved_delivery_${businessSlug}`,
        JSON.stringify({
          address: loc.address,
          postal_code: loc.postal_code || deliveryPostalCode,
          latitude: loc.latitude,
          longitude: loc.longitude,
          delivery_note: deliveryNote,
          area_label: loc.area_label || "",
        })
      );
    }

    if (customer) {
      storeService
        .updateCustomerProfile(businessSlug, {
          saved_address: loc.address,
          saved_postal_code: loc.postal_code || deliveryPostalCode || "",
          saved_latitude: loc.latitude,
          saved_longitude: loc.longitude,
          saved_delivery_note: deliveryNote || "",
        })
        .then((res) => {
          if (res?.customer) setCustomer(res.customer, undefined, businessSlug);
        })
        .catch(() => {});
    }

    toast.success("Titik lokasi pengantaran sudah disimpan.");
    if (storeInfo?.delivery_enabled) {
      await fetchDeliveryRates({
        area: selectedDeliveryArea,
        lat: loc.latitude,
        lng: loc.longitude,
        postalCode: loc.postal_code || deliveryPostalCode,
      });
    }
  };

  // Auto-load saved delivery address & pin from customer profile (or localStorage fallback)
  useEffect(() => {
    if (!mounted) return;
    if (customer && (customer.saved_address || customer.saved_latitude != null)) {
      if (customer.saved_address && !deliveryAddress) {
        setDeliveryAddress(customer.saved_address);
        setDeliveryPinLabel(customer.saved_address);
      }
      if (customer.saved_postal_code && !deliveryPostalCode) {
        setDeliveryPostalCode(customer.saved_postal_code);
      }
      if (customer.saved_delivery_note && !deliveryNote) {
        setDeliveryNote(customer.saved_delivery_note);
      }
      if (customer.saved_latitude != null && customer.saved_longitude != null && deliveryLatitude === null) {
        setDeliveryLatitude(customer.saved_latitude);
        setDeliveryLongitude(customer.saved_longitude);
      }
      return;
    }
    if (typeof window !== "undefined" && deliveryLatitude === null && !deliveryAddress) {
      try {
        const raw = localStorage.getItem(`mitra_saved_delivery_${businessSlug}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.address) {
            setDeliveryAddress(parsed.address);
            setDeliveryPinLabel(parsed.area_label || parsed.address);
          }
          if (parsed.postal_code) setDeliveryPostalCode(parsed.postal_code);
          if (parsed.delivery_note) setDeliveryNote(parsed.delivery_note);
          if (parsed.latitude != null && parsed.longitude != null) {
            setDeliveryLatitude(Number(parsed.latitude));
            setDeliveryLongitude(Number(parsed.longitude));
          }
        }
      } catch {}
    }
  }, [mounted, customer, businessSlug]);

  // Auto-calculate Biteship rates when switching to DELIVERY with a saved pin
  useEffect(() => {
    if (
      fulfillmentMode === "DELIVERY" &&
      storeInfo?.delivery_enabled &&
      hasDeliveryPin &&
      deliveryRates.length === 0 &&
      !loadingRates
    ) {
      fetchDeliveryRates({
        area: selectedDeliveryArea,
        lat: deliveryLatitude,
        lng: deliveryLongitude,
        postalCode: deliveryPostalCode,
      });
    }
  }, [fulfillmentMode, storeInfo?.delivery_enabled, hasDeliveryPin]);

  const handleSearchDeliveryArea = async () => {
    if (deliveryAreaSearch.trim().length < 2) {
      toast.info("Ketik minimal 2 huruf nama kecamatan atau kelurahan ya.");
      return;
    }
    try {
      setSearchingDeliveryArea(true);
      const list = await deliveryService.searchPublicAreas(businessSlug, deliveryAreaSearch.trim());
      setDeliveryAreaResults(list);
      if (list.length === 0) {
        toast.info("Areanya nggak ketemu. Coba nama kecamatan lain atau pilih langsung di peta.");
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Belum bisa cari area pengiriman.");
    } finally {
      setSearchingDeliveryArea(false);
    }
  };

  const fetchDeliveryRatesForArea = async (area: DeliveryAreaOption) => {
    await fetchDeliveryRates({
      area,
      lat: deliveryLatitude,
      lng: deliveryLongitude,
      postalCode: area.postal_code || deliveryPostalCode,
    });
  };

  const handleSelectDeliveryArea = async (area: DeliveryAreaOption) => {
    setSelectedDeliveryArea(area);
    setDeliveryAreaSearch(area.name);
    if (area.postal_code) setDeliveryPostalCode(area.postal_code);
    setDeliveryAreaResults([]);
    await fetchDeliveryRatesForArea(area);
  };

  // Payment Selection (Midtrans Core API Digital Payment Only)
  type PaymentMethodKey = "qris" | "bca_va" | "bni_va" | "bri_va" | "mandiri";
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethodKey>("qris");
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Native In-App Payment State
  const [activeCorePayment, setActiveCorePayment] = useState<{
    orderId: string;
    orderNumber: string;
    accessToken: string;
    total: number;
    phone: string;
    table: string;
    method: PaymentMethodKey;
    chargeData: {
      qr_code_url?: string;
      qr_string?: string;
      va_numbers?: Array<{ bank: string; va_number: string }>;
      bill_key?: string;
      biller_code?: string;
      expiry_time?: string;
    };
  } | null>(null);
  const [paymentCountdown, setPaymentCountdown] = useState<number>(1800);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    setTableNumber(tableParam);
    if (customer) {
      setCustomerInfo(customer.name, customer.phone);
    }
  }, [tableParam, customer, setTableNumber, setCustomerInfo]);

  // Load Storefront (re-loads live branch stock when selectedBranchId changes)
  useEffect(() => {
    setLoading(true);
    setStoreNotFound(false);
    const requestedBranch = selectedBranchId || urlLockedBranchId || undefined;
    storeService
      .getStorefront(businessSlug, requestedBranch)
      .then((data) => {
        setStoreInfo(data);
        setStoreNotFound(false);
        const branchList: any[] = Array.isArray(data.branches) ? data.branches : [];
        if (branchList.length > 1) {
          const validUrlBranch =
            urlLockedBranchId && branchList.some((b) => b.id === urlLockedBranchId);
          const savedBranch =
            typeof window !== "undefined"
              ? window.sessionStorage.getItem(`mitra_store_branch_${businessSlug}`) || ""
              : "";
          const validSavedBranch =
            savedBranch && branchList.some((b) => b.id === savedBranch);

          if (validUrlBranch) {
            if (selectedBranchId !== urlLockedBranchId) {
              setSelectedBranchId(urlLockedBranchId);
            }
            setBranchConfirmed(true);
            setBranchPickerOpen(false);
          } else if (selectedBranchId && branchList.some((b) => b.id === selectedBranchId) && branchConfirmed) {
            setBranchPickerOpen(false);
          } else if (validSavedBranch) {
            setSelectedBranchId(savedBranch);
            setBranchConfirmed(true);
            setBranchPickerOpen(false);
          } else {
            // Multiple active branches & user opened general store link -> force explicit selection
            setBranchConfirmed(false);
            setBranchPickerOpen(true);
          }
        } else {
          if (!selectedBranchId && data.selected_branch_id) {
            setSelectedBranchId(data.selected_branch_id);
          }
          setBranchConfirmed(true);
          setBranchPickerOpen(false);
        }
        if (data.products && Array.isArray(data.products)) {
          setProducts(
            data.products.map((p: any) => ({
              id: p.id,
              name: p.name,
              category: p.category || "Makanan",
              price: Number(p.price || p.selling_price || 0),
              unit: p.unit || "porsi",
              description: p.description,
              image_url: p.image_url,
              in_stock: p.available ?? p.is_available ?? true,
              is_delivery_available:
                p.is_delivery_available !== undefined ? Boolean(p.is_delivery_available) : true,
            }))
          );
        } else {
          setProducts([]);
        }
      })
      .catch(() => {
        setStoreInfo(null);
        setStoreNotFound(true);
        setProducts([]);
      })
      .finally(() => setLoading(false));
  }, [businessSlug, selectedBranchId, urlLockedBranchId]);

  const branchList: Array<{
    id: string;
    name: string;
    code?: string | null;
    address?: string | null;
    phone_number?: string | null;
    is_main?: boolean;
  }> = Array.isArray(storeInfo?.branches) ? storeInfo.branches : [];
  const hasMultipleBranches = branchList.length > 1;
  const isQrBranchLocked = Boolean(isTableOrder && urlLockedBranchId);
  const activeBranchObj =
    branchList.find((b) => b.id === (selectedBranchId || storeInfo?.selected_branch_id)) ||
    branchList[0] ||
    null;

  const handleSelectBranch = (branch: { id: string; name: string }) => {
    const switchingDifferent =
      Boolean(selectedBranchId) && selectedBranchId !== branch.id && items.length > 0;
    if (switchingDifferent) {
      clearCart();
      toast.info(`Pindah ke cabang "${branch.name}". Keranjang direset ya biar stoknya sesuai cabang ini.`);
    } else if (selectedBranchId !== branch.id) {
      toast.success(`Pesan dari cabang ${branch.name}`);
    }
    setSelectedBranchId(branch.id);
    setBranchConfirmed(true);
    setBranchPickerOpen(false);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(`mitra_store_branch_${businessSlug}`, branch.id);
    }
  };

  // Load Vouchers (after mount, storefront resolved, and customer hydration)
  useEffect(() => {
    if (!mounted || !storeInfo) return;
    let isCurrent = true;
    const phone = customer?.phone || customerPhone;
    const customerId = customer?.id;

    storeService
      .getVouchers(businessSlug, { phone, customer_id: customerId })
      .then((res) => {
        if (isCurrent && res?.vouchers) {
          setVouchers(res.vouchers);
        }
      })
      .catch(() => {
        if (isCurrent) setVouchers([]);
      });

    return () => {
      isCurrent = false;
    };
  }, [businessSlug, mounted, customer?.phone, customer?.id, customerPhone, setVouchers]);

  // Refresh Vouchers when Voucher Kamu tab or voucher modal opens
  useEffect(() => {
    if (!voucherModalOpen && activeStoreTab !== "vouchers") return;
    let isCurrent = true;
    const phone = customer?.phone || customerPhone;
    const customerId = customer?.id;

    storeService
      .getVouchers(businessSlug, { phone, customer_id: customerId })
      .then((res) => {
        if (isCurrent && res?.vouchers) {
          setVouchers(res.vouchers);
        }
      })
      .catch(() => null);

    return () => {
      isCurrent = false;
    };
  }, [voucherModalOpen, activeStoreTab, businessSlug, customer?.phone, customer?.id, customerPhone, setVouchers]);

  // Auto-recalculate applied voucher whenever cart subtotal changes
  const cartSubtotalValue = subtotal();
  useEffect(() => {
    if (!voucherCode || cartSubtotalValue <= 0) return;
    const matched = vouchers.find(
      (v) => v.code.toUpperCase() === voucherCode.toUpperCase()
    );
    if (matched && matched.min_order && cartSubtotalValue < matched.min_order) {
      if (discountAmount !== 0) {
        applyVoucher(voucherCode, 0);
      }
      return;
    }
    let active = true;
    storeService
      .validateVoucher(businessSlug, {
        code: voucherCode,
        subtotal: cartSubtotalValue,
        customer_phone: customerPhone || customer?.phone,
      })
      .then((res) => {
        if (active && res.discount_amount !== discountAmount) {
          applyVoucher(res.code, res.discount_amount);
        }
      })
      .catch(() => {
        if (active && discountAmount !== 0) {
          applyVoucher(voucherCode, 0);
        }
      });
    return () => {
      active = false;
    };
  }, [voucherCode, cartSubtotalValue, businessSlug, customerPhone, customer?.phone, vouchers, discountAmount, applyVoucher]);

  const deliveryProductCount = useMemo(
    () => products.filter((p) => p.is_delivery_available !== false).length,
    [products]
  );

  // Categories
  const categories = useMemo(() => {
    const source =
      fulfillmentMode === "DELIVERY"
        ? products.filter((p) => p.is_delivery_available !== false)
        : products;
    const set = new Set<string>();
    source.forEach((p) => {
      if (p.category) set.add(p.category.toUpperCase());
    });
    return ["ALL", ...Array.from(set)];
  }, [products, fulfillmentMode]);

  const filteredProducts = products.filter((p) => {
    if (fulfillmentMode === "DELIVERY" && p.is_delivery_available === false) {
      return false;
    }
    const matchCat =
      activeCategory === "ALL" ||
      (p.category && p.category.toUpperCase() === activeCategory.toUpperCase());
    const matchSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  // Open Customization Sheet (Figma "User Menu")
  const handleOpenProductCustomization = (product: POSProductItem) => {
    setSelectedProduct(product);
    setCustomQty(1);
    setCustomNotes("");
    setTempOption("Dingin");
    setSugarOption("Normal (100%)");
    setIceOption("Normal Ice");
    setProductCustomizationOpen(true);
  };

  const handleAddCustomizedProduct = () => {
    if (!selectedProduct) return;
    const isDrink = isDrinkProduct(selectedProduct.category);
    const trimmedNotes = customNotes.trim();
    const variantKey = [
      selectedProduct.id,
      isDrink ? tempOption : "",
      isDrink ? sugarOption : "",
      isDrink ? iceOption : "",
      trimmedNotes.toLowerCase(),
    ].join("|");
    addItem({
      id: variantKey,
      product_id: selectedProduct.id,
      name: selectedProduct.name,
      price: selectedProduct.price,
      quantity: customQty,
      category: selectedProduct.category,
      temperature: isDrink ? tempOption : undefined,
      sugar: isDrink ? sugarOption : undefined,
      ice: isDrink ? iceOption : undefined,
      notes: trimmedNotes || undefined,
      image_url: selectedProduct.image_url,
    });
    toast.success(`${selectedProduct.name} masuk keranjang.`);
    setProductCustomizationOpen(false);
  };

  // Validate Voucher (manual input or immediate validation)
  const handleApplyVoucher = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    try {
      setApplyingVoucherCode(clean);
      const res = await storeService.validateVoucher(businessSlug, {
        code: clean,
        subtotal: subtotal(),
        customer_phone: customerPhone || customer?.phone,
      });
      applyVoucher(res.code, res.discount_amount);
      toast.success(res.message);
      setVoucherModalOpen(false);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.error?.message ||
        err?.response?.data?.detail ||
        "Vouchernya belum bisa dipakai."
      );
    } finally {
      setApplyingVoucherCode(null);
    }
  };

  // One-click auto-apply from Voucher Kamu card (works even before cart has items)
  const handleSelectVoucherCard = async (v: StoreVoucher) => {
    if (voucherCode && voucherCode.toUpperCase() === v.code.toUpperCase()) {
      toast.info(`Voucher ${v.code} lagi dipakai.`);
      return;
    }
    const currentSub = subtotal();
    const minReq = Number(v.min_order || 0);

    if (currentSub <= 0) {
      applyVoucher(v.code, 0);
      toast.success(`Voucher ${v.code} siap dipakai. Pilih menu dulu ya, potongannya langsung kepotong.`);
      setActiveStoreTab("menu");
      return;
    }

    if (minReq > 0 && currentSub < minReq) {
      applyVoucher(v.code, 0);
      toast.info(
        `Voucher ${v.code} dipilih. Tambah ${formatIDR(minReq - currentSub)} lagi biar potongannya aktif.`
      );
      return;
    }

    await handleApplyVoucher(v.code);
  };

  // Create Order Submission
  const handleProceedToPayment = () => {
    if (hasMultipleBranches && !branchConfirmed) {
      setCartDrawerOpen(false);
      setBranchPickerOpen(true);
      toast.info("Pilih cabang tujuan dulu ya.");
      return;
    }
    if (items.length === 0) {
      toast.error("Keranjangnya masih kosong.");
      return;
    }
    if (!customerName.trim()) {
      toast.info("Isi nama pemesan dulu di kolom bawah ya.");
      return;
    }
    if (fulfillmentMode === "DELIVERY") {
      if (!storeInfo?.delivery_enabled) {
        toast.error("Layanan delivery belum tersedia di toko ini.");
        return;
      }
      const cleanPhone = (customerPhone || "").replace(/\D/g, "");
      if (cleanPhone.length < 8) {
        toast.error("Isi nomor WhatsApp aktif ya biar driver gampang hubungi kamu.");
        return;
      }
      if (!selectedDeliveryArea && !hasDeliveryPin) {
        toast.error("Pilih titik lokasi di peta atau cari area tujuan dulu ya.");
        return;
      }
      if (deliveryAddress.trim().length < 8) {
        toast.error("Isi alamat pengantaran yang lengkap dulu ya (minimal 8 huruf).");
        return;
      }
      if (!selectedRate) {
        toast.error("Pilih kurir pengantaran dulu ya.");
        return;
      }
    }
    setCartDrawerOpen(false);
    setPaymentDrawerOpen(true);
  };

  // Auto-polling for real-time payment confirmation when in-app payment modal is open
  useEffect(() => {
    if (!activeCorePayment) return;

    const timer = setInterval(() => {
      setPaymentCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    const poller = setInterval(async () => {
      try {
        const res = await storeService.getOrderStatus(
          activeCorePayment.orderId,
          activeCorePayment.accessToken
        );
        if (
          res.status === "CONFIRMED" ||
          res.status === "PREPARING" ||
          res.payment_status === "SUCCESS"
        ) {
          clearInterval(poller);
          clearInterval(timer);
          setActiveCorePayment(null);
          setLastOrderDetails({
            id: activeCorePayment.orderNumber,
            table: activeCorePayment.table,
            total: activeCorePayment.total,
            phone: activeCorePayment.phone,
            status: "PAID",
            fulfillment_method: res.fulfillment_method,
            courier_service_name: res.courier_service_name,
            biteship_order_id: res.biteship_order_id,
            biteship_waybill_id: res.biteship_waybill_id,
            delivery_status: res.delivery_status,
            driver_name: res.driver_name,
            tracking_url: res.tracking_url,
          });
          clearCart();
          setPaymentDrawerOpen(false);
          setOrderSuccessOpen(true);
          toast.success(
            res.fulfillment_method === "DELIVERY" && res.biteship_order_id
              ? "Pembayaran beres. Driver lagi dipanggil otomatis."
              : "Pembayaran sudah diterima."
          );
        }
      } catch {
        // Silently catch polling errors
      }
    }, 2500);

    return () => {
      clearInterval(timer);
      clearInterval(poller);
    };
  }, [activeCorePayment, clearCart]);

  const handleManualCheckPayment = async () => {
    if (!activeCorePayment) return;
    setCheckingStatus(true);
    try {
      const res = await storeService.getOrderStatus(
        activeCorePayment.orderId,
        activeCorePayment.accessToken
      );
      if (
        res.status === "CONFIRMED" ||
        res.status === "PREPARING" ||
        res.payment_status === "SUCCESS"
      ) {
        setActiveCorePayment(null);
        setLastOrderDetails({
          id: activeCorePayment.orderNumber,
          table: activeCorePayment.table,
          total: activeCorePayment.total,
          phone: activeCorePayment.phone,
          status: "PAID",
          fulfillment_method: res.fulfillment_method,
          courier_service_name: res.courier_service_name,
          biteship_order_id: res.biteship_order_id,
          biteship_waybill_id: res.biteship_waybill_id,
          delivery_status: res.delivery_status,
          driver_name: res.driver_name,
          tracking_url: res.tracking_url,
        });
        clearCart();
        setPaymentDrawerOpen(false);
        setOrderSuccessOpen(true);
        toast.success(
          res.fulfillment_method === "DELIVERY" && res.biteship_order_id
            ? "Pembayaran beres. Driver lagi dipanggil otomatis."
            : "Pembayaran sudah diterima."
        );
      } else {
        toast.info("Pembayaran belum masuk. Selesaikan bayar lewat m-banking atau e-wallet ya.");
      }
    } catch {
      toast.error("Belum bisa cek status pembayaran sekarang.");
    } finally {
      setCheckingStatus(false);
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

  // Create Order Submission (Seamless Core API & Delivery)
  const handleConfirmOrder = async () => {
    setSubmittingOrder(true);
    try {
      const isDelivery = fulfillmentMode === "DELIVERY" && Boolean(selectedRate);
      const orderPayload = {
        customer_name:
          customerName ||
          (isTableOrder
            ? "Pelanggan Meja"
            : isDelivery
            ? "Pelanggan Delivery"
            : "Pelanggan Takeaway"),
        customer_phone: customerPhone || "-",
        table_number: isTableOrder ? `Meja ${tableNumber}` : undefined,
        branch_id: selectedBranchId || storeInfo?.selected_branch_id || undefined,
        fulfillment_method: isDelivery ? ("DELIVERY" as const) : ("COUNTER_PICKUP" as const),
        delivery_address: isDelivery ? deliveryAddress.trim() : undefined,
        delivery_area_id: isDelivery ? selectedDeliveryArea?.id : undefined,
        delivery_postal_code: isDelivery
          ? selectedDeliveryArea?.postal_code || deliveryPostalCode || undefined
          : undefined,
        delivery_latitude: isDelivery && deliveryLatitude !== null ? deliveryLatitude : undefined,
        delivery_longitude: isDelivery && deliveryLongitude !== null ? deliveryLongitude : undefined,
        delivery_note: isDelivery ? deliveryNote.trim() || undefined : undefined,
        courier_company: isDelivery ? selectedRate?.courier_code : undefined,
        courier_type: isDelivery ? selectedRate?.courier_service_code : undefined,
        courier_service_name: isDelivery
          ? `${selectedRate?.courier_name || ""} ${selectedRate?.courier_service_name || ""}`.trim()
          : undefined,
        notes: isDelivery
          ? deliveryNote.trim() || "Pesan Antar (Delivery)"
          : isTableOrder
          ? `Pesanan QR Meja ${tableNumber}`
          : "Pesanan Ambil Sendiri (Takeaway)",
        voucher_code: voucherCode || undefined,
        items: items.map((i) => {
          const itemNote = [i.temperature, i.sugar, i.ice, i.notes]
            .filter(Boolean)
            .join(", ");
          return {
            product_id: i.product_id || i.id,
            quantity: i.quantity,
            notes: itemNote || undefined,
          };
        }),
      };

      const orderRes = await storeService.createCustomerOrder(businessSlug, orderPayload);

      // If Split Bill (Patungan) mode is active, create a shared Split Bill room and open it
      if (checkoutSplitEnabled) {
        const orderTotal = Number(orderRes.total_amount ?? finalPayableTotal);
        let splitPayload: Parameters<typeof storeService.createOrderSplitBill>[1];

        if (splitMode === "BY_ITEM" && items.length >= 2) {
          const buckets = new Map<
            number,
            { label: string; amount: number; items: Array<{ name: string; quantity: number; subtotal: number }> }
          >();
          items.forEach((it, idx) => {
            const personNum = itemSplitAssign[it.id] || (idx % splitCount) + 1;
            const existing = buckets.get(personNum) || {
              label:
                personNum === 1 && customerName.trim()
                  ? `Bagian 1 (${customerName.trim()})`
                  : `Bagian ${personNum}`,
              amount: 0,
              items: [],
            };
            const lineSub = Math.round(it.price * it.quantity);
            existing.amount += lineSub;
            existing.items.push({ name: it.name, quantity: it.quantity, subtotal: lineSub });
            buckets.set(personNum, existing);
          });

          const rawShares = Array.from(buckets.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([, val]) => val);

          // Distribute any voucher discount or shipping fee proportionally so sum matches orderTotal exactly
          const rawSum = rawShares.reduce((acc, s) => acc + s.amount, 0);
          if (rawShares.length >= 2 && rawSum > 0) {
            let running = 0;
            const adjusted = rawShares.map((sh, i) => {
              if (i === rawShares.length - 1) {
                return { ...sh, amount: Math.max(1000, Math.round(orderTotal - running)) };
              }
              const scaled = Math.max(1000, Math.round((sh.amount / rawSum) * orderTotal));
              running += scaled;
              return { ...sh, amount: scaled };
            });
            splitPayload = {
              access_token: orderRes.access_token,
              mode: "BY_ITEM",
              shares: adjusted,
            };
          } else {
            splitPayload = {
              access_token: orderRes.access_token,
              mode: "EQUAL",
              participants: splitCount,
              participant_names: customerName.trim() ? [customerName.trim()] : undefined,
            };
          }
        } else {
          splitPayload = {
            access_token: orderRes.access_token,
            mode: "EQUAL",
            participants: splitCount,
            participant_names: customerName.trim() ? [customerName.trim()] : undefined,
          };
        }

        const splitRoom = await storeService.createOrderSplitBill(orderRes.id, splitPayload);
        clearCart();
        setPaymentDrawerOpen(false);
        setCheckoutSplitEnabled(false);
        toast.success(`Split Bill ${splitRoom.split_code} siap dibagikan ke teman.`);
        router.push(`/store/${businessSlug}/split/${splitRoom.split_code}`);
        return;
      }

      // Midtrans Core API Charge (Seamless Native In-App Digital Payment Only)
      const chargeRes = await storeService.chargeCoreApiPayment(orderRes.id, {
        access_token: orderRes.access_token,
        payment_method: selectedPaymentMethod,
      });

      setActiveCorePayment({
        orderId: orderRes.id,
        orderNumber: orderRes.order_number,
        accessToken: orderRes.access_token,
        total: Number(orderRes.total_amount ?? finalPayableTotal),
        phone: customerPhone,
        table: isDelivery ? `Delivery (${orderPayload.courier_service_name || "Kurir"})` : tableNumber,
        method: selectedPaymentMethod,
        chargeData: chargeRes,
      });
      setPaymentCountdown(1800);
      setPaymentDrawerOpen(false);
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Pesanan belum bisa diproses. Coba lagi sebentar ya.";
      toast.error(msg);
    } finally {
      setSubmittingOrder(false);
    }
  };

  if (!loading && (storeNotFound || !storeInfo)) {
    return <StoreNotFound slug={businessSlug} />;
  }

  return (
    <div className="min-h-screen bg-[#E5E5EA] font-sans text-slate-900 flex justify-center selection:bg-slate-900 selection:text-white">
      {/* Native iOS-matched Mobile Storefront Container */}
      <div className="w-full max-w-[430px] min-h-screen bg-[#F2F2F7] shadow-sm flex flex-col relative pb-28">
        {/* 1. iOS NAVIGATION BAR */}
        <header className="sticky top-0 z-40 h-12 bg-[#F2F2F7]/92 backdrop-blur-md border-b border-black/[0.06] px-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex items-center justify-start min-w-0">
            <Link
              href="/store"
              style={{ color: accentColor }}
              className="inline-flex items-center gap-0.5 text-[14px] font-medium hover:opacity-80"
            >
              <ChevronLeft className="h-5 w-5 -ml-1" />
              <span>Kedai</span>
            </Link>
          </div>

          <h1 className="text-[15px] font-semibold text-slate-900 truncate max-w-[175px] text-center">
            {storeInfo?.business_name || "MITRA Resto"}
          </h1>

          {/* iOS Trailing Toolbar Icons: Split Bill + Member + Share */}
          <div className="flex items-center justify-end gap-1.5 shrink-0" suppressHydrationWarning>
            <button
              type="button"
              onClick={() => setJoinSplitOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-black/[0.05] transition-colors"
              title="Gabung Split Bill"
              aria-label="Gabung Split Bill"
            >
              <Users className="h-4 w-4" style={{ color: accentColor }} />
            </button>

            {mounted && customer ? (
              <Link
                href={`/store/${businessSlug}/profile`}
                style={{ color: accentColor }}
                className="inline-flex items-center gap-1 rounded-full bg-white border border-black/[0.06] px-2 h-7 text-[11px] font-bold hover:bg-slate-50 transition-colors"
                title="Profil & Riwayat Pesanan"
              >
                <User className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono tabular-nums">{customer.points}p</span>
              </Link>
            ) : (
              <Link
                href={loginHref}
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-700 hover:bg-black/[0.05] transition-colors"
                title="Masuk Akun Member"
                aria-label="Masuk Akun Member"
              >
                <User className="h-4 w-4" />
              </Link>
            )}

            <button
              type="button"
              onClick={async () => {
                const url = typeof window !== "undefined" ? window.location.href : "";
                if (!url) return;
                if (typeof navigator !== "undefined" && navigator.share) {
                  try {
                    await navigator.share({
                      title: storeInfo?.business_name || "Toko MITRA",
                      url,
                    });
                    return;
                  } catch {
                    // fallback to copy
                  }
                }
                try {
                  await navigator.clipboard.writeText(url);
                  toast.success("Link toko tersalin.");
                } catch {
                  toast.info(url);
                }
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-700 hover:bg-black/[0.05] transition-colors"
              title="Bagikan Link Toko"
              aria-label="Bagikan Link Toko"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* 1.2. iOS STORE HEADER CARD (Logo, Hours, Description, Table / Outlet Selector) */}
        <section className="px-4 pt-3 space-y-2.5">
          <div className="flex items-center gap-3">
            {storeInfo?.logo_url ? (
              <div className="h-[54px] w-[54px] rounded-[14px] overflow-hidden border border-black/[0.08] bg-white shrink-0">
                <img
                  src={getImageUrl(storeInfo.logo_url)}
                  alt={storeInfo?.business_name || "Logo Toko"}
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = "none";
                  }}
                />
              </div>
            ) : (
              <div
                style={{ backgroundColor: accentColor }}
                className="flex h-[54px] w-[54px] items-center justify-center rounded-[14px] text-white font-bold text-xl shrink-0"
              >
                {(storeInfo?.business_name || "M").charAt(0).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-0.5">
              <h2 className="text-[17px] font-bold text-slate-900 leading-tight truncate">
                {storeInfo?.business_name || "MITRA Resto"}
              </h2>
              {(storeInfo?.opening_hours || storeInfo?.store_hours) && (
                <p className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Clock className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {storeInfo?.opening_hours || storeInfo?.store_hours}
                  </span>
                </p>
              )}
              {(storeInfo?.description || storeInfo?.store_description) && (
                <p className="text-xs text-slate-500 line-clamp-2 leading-snug">
                  {storeInfo?.description || storeInfo?.store_description}
                </p>
              )}
            </div>
          </div>

          {/* Dine-In Table Badge (iOS Accent Soft Card) */}
          {isTableOrder && (
            <div
              style={{ backgroundColor: `${accentColor}14` }}
              className="rounded-xl px-3 py-2.5 flex items-center gap-2.5"
            >
              <QrCode className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
              <div className="min-w-0 flex-1">
                <span className="block text-[10px] font-bold uppercase text-slate-500">
                  Pesanan Meja (Dine-In)
                </span>
                <span className="block text-sm font-bold text-slate-900 truncate">
                  Meja {tableNumber}
                </span>
              </div>
            </div>
          )}

          {/* Multi-Branch Outlet Selector (iOS Soft White Card) */}
          {hasMultipleBranches && activeBranchObj && (
            isQrBranchLocked ? (
              <div className="rounded-xl bg-white border border-black/[0.06] px-3 py-2.5 flex items-center gap-2.5">
                <MapPin className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
                <div className="min-w-0 flex-1">
                  <span className="block text-[10px] font-bold uppercase text-slate-500">
                    Outlet Pesanan
                  </span>
                  <span className="block text-sm font-bold text-slate-900 truncate">
                    {activeBranchObj.name}
                  </span>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setBranchPickerOpen(true)}
                className="w-full rounded-xl bg-white border border-black/[0.06] px-3 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50 active:scale-[0.99] transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase text-slate-500">
                      Outlet Pesanan
                    </span>
                    <span className="block text-sm font-bold text-slate-900 truncate">
                      {activeBranchObj.name}
                    </span>
                  </div>
                </div>
                <span
                  style={{
                    backgroundColor: `${accentColor}1F`,
                    color: accentColor,
                  }}
                  className="rounded-full px-2.5 py-1 text-xs font-bold shrink-0"
                >
                  Ganti
                </span>
              </button>
            )
          )}
        </section>

        {/* 2. iOS STOREFRONT TAB SWITCHER: MENU | VOUCHER KAMU */}
        <div className="px-4 pt-3">
          <div className="grid grid-cols-2 gap-1.5 rounded-[14px] bg-[#E5E5EA]/85 p-1">
            <button
              type="button"
              onClick={() => setActiveStoreTab("menu")}
              style={activeStoreTab === "menu" ? { backgroundColor: accentColor } : undefined}
              className={`h-9 rounded-[11px] text-[13px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                activeStoreTab === "menu"
                  ? "text-white shadow-2xs"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              <Coffee className="h-3.5 w-3.5 shrink-0" />
              <span>Menu</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStoreTab("vouchers")}
              style={activeStoreTab === "vouchers" ? { backgroundColor: accentColor } : undefined}
              className={`h-9 rounded-[11px] text-[13px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                activeStoreTab === "vouchers"
                  ? "text-white shadow-2xs"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              <Tag className="h-3.5 w-3.5 shrink-0" />
              <span>Voucher Kamu</span>
              {vouchers.length > 0 && (
                <span
                  style={
                    activeStoreTab === "vouchers"
                      ? undefined
                      : { backgroundColor: `${accentColor}22`, color: accentColor }
                  }
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-bold leading-none ${
                    activeStoreTab === "vouchers" ? "bg-white/25 text-white" : ""
                  }`}
                >
                  {vouchers.length}
                </span>
              )}
              {voucherCode && (
                <span
                  className={`h-2 w-2 rounded-full ${
                    activeStoreTab === "vouchers" ? "bg-white" : "bg-emerald-500"
                  }`}
                />
              )}
            </button>
          </div>
        </div>

        {activeStoreTab === "vouchers" ? (
          <main className="flex-1 px-4 pt-3 pb-8 space-y-4">
            {/* VOUCHER HERO CARD */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex items-start gap-3">
              <div
                style={{ backgroundColor: `${accentColor}14`, color: accentColor }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              >
                <Tag className="h-5 w-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 leading-snug">
                  {vouchers.length > 0
                    ? `${vouchers.length} voucher siap dipakai`
                    : `Promo ${storeInfo?.business_name || storeInfo?.business?.name || "Toko"}`}
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ketuk voucher di bawah biar potongannya langsung masuk ke pesanan kamu.
                </p>
              </div>
            </div>

            {/* ACTIVE VOUCHER STATUS STRIP */}
            {voucherCode && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-950 truncate">
                      Voucher Aktif: {voucherCode}
                    </p>
                    <p className="text-[11px] font-medium text-emerald-800 tabular-nums">
                      {discountAmount > 0
                        ? `Hemat ${formatIDR(discountAmount)} di pesanan ini`
                        : "Langsung kepotong pas pesanan memenuhi syarat"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeVoucher()}
                  className="text-xs font-semibold text-red-600 hover:underline shrink-0 cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            )}

            {/* VOUCHER CARDS LIST */}
            {vouchers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2.5">
                <div
                  style={{ backgroundColor: `${accentColor}15`, color: accentColor }}
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
                >
                  <Tag className="h-6 w-6" />
                </div>
                <p className="text-xs font-semibold text-slate-900">
                  Belum ada voucher aktif
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Cek berkala promo terbaru dari {storeInfo?.business_name || storeInfo?.business?.name || "toko ini"}, atau masukkan kode promo kamu di bawah.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setActiveStoreTab("menu")}
                  style={{ backgroundColor: accentColor }}
                  className="rounded-xl text-xs font-semibold text-white"
                >
                  Lihat Menu
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tabular-nums text-slate-900">
                    Voucher Tersedia ({vouchers.length})
                  </span>
                  <span className="text-[10px] font-medium text-slate-500">
                    Ketuk untuk langsung pakai
                  </span>
                </div>

                {vouchers.map((v) => {
                  const isSelected =
                    Boolean(voucherCode) &&
                    voucherCode!.toUpperCase() === v.code.toUpperCase();
                  const isPercent = v.discount_type === "PERCENT";
                  const badgeVal = isPercent
                    ? `${v.discount_value}%`
                    : v.discount_value >= 1000 && v.discount_value % 1000 === 0
                    ? `Rp ${v.discount_value / 1000}rb`
                    : formatIDR(v.discount_value);
                  const minReq = Number(v.min_order || 0);
                  const missing = Math.max(0, minReq - cartSubtotalValue);
                  const eligibleNow = cartSubtotalValue > 0 && missing <= 0;

                  return (
                    <button
                      key={v.code}
                      type="button"
                      disabled={applyingVoucherCode === v.code}
                      onClick={() => void handleSelectVoucherCard(v)}
                      className={`w-full text-left rounded-2xl border overflow-hidden flex items-stretch bg-white shadow-2xs transition-colors active:scale-[0.99] cursor-pointer ${
                        isSelected
                          ? "border-emerald-500 ring-1 ring-emerald-500/30"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div
                        style={{
                          backgroundColor: isSelected ? "#16a34a" : accentColor,
                        }}
                        className="w-24 shrink-0 px-2 py-3 text-white flex flex-col items-center justify-center text-center"
                      >
                        <span className="font-mono text-base font-bold leading-tight tabular-nums">
                          {badgeVal}
                        </span>
                        <span className="text-[10px] font-medium opacity-90 mt-0.5">
                          {isPercent ? "Diskon" : "Potongan"}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0 p-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2">
                            {v.title}
                          </span>
                          {isSelected ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Dipakai</span>
                            </span>
                          ) : (
                            <span
                              style={{ backgroundColor: accentColor }}
                              className="rounded-full px-2.5 py-0.5 text-[10px] font-bold text-white shrink-0"
                            >
                              {applyingVoucherCode === v.code ? "..." : "Pakai"}
                            </span>
                          )}
                        </div>

                        {v.description && (
                          <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                            {v.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-800">
                            {v.code}
                          </span>
                          <span className="text-slate-500 font-medium tabular-nums">
                            {minReq > 0 ? `Min. ${formatIDR(minReq)}` : "Tanpa min. belanja"}
                          </span>
                          {v.max_discount && isPercent ? (
                            <span className="text-slate-500 font-medium tabular-nums">
                              · Maks. {formatIDR(v.max_discount)}
                            </span>
                          ) : null}
                        </div>

                        {cartSubtotalValue > 0 && (
                          <p
                            className={`text-[10px] font-semibold tabular-nums ${
                              eligibleNow ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {eligibleNow
                              ? "Memenuhi syarat · langsung kepotong"
                              : `Tambah ${formatIDR(missing)} lagi biar potongannya aktif`}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* MANUAL PROMO CODE INPUT */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 block">
                Punya Kode Promo Khusus?
              </span>
              <div className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Masukkan kode voucher..."
                  value={manualVoucherInput}
                  onChange={(e) => setManualVoucherInput(e.target.value.toUpperCase())}
                  className="h-9 rounded-xl bg-white text-xs font-mono uppercase"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={!manualVoucherInput.trim() || Boolean(applyingVoucherCode)}
                  onClick={() => void handleApplyVoucher(manualVoucherInput)}
                  style={{ backgroundColor: accentColor }}
                  className="h-9 rounded-xl px-4 text-xs font-bold text-white shrink-0"
                >
                  Pakai
                </Button>
              </div>
            </div>
          </main>
        ) : (
        <>

        {/* 2.3. PROMO BANNER IMAGE (iOS scaledToFit, uncropped) */}
        {storeInfo?.promo_banner_url && (
          <div className="px-4 pt-3">
            <div className="overflow-hidden rounded-2xl border border-black/[0.06] bg-white">
              <img
                src={getImageUrl(storeInfo.promo_banner_url)}
                alt={`Promo ${storeInfo.business_name || "Toko"}`}
                className="w-full h-auto max-h-48 object-contain bg-white"
              />
            </div>
          </div>
        )}

        {/* 2.5. iOS SEGMENTED CONTROL (Takeaway | Pesan Antar) & LOCATION BANNER */}
        {!isTableOrder && isDeliveryAvailable && (
          <div className="px-4 pt-3 space-y-2.5">
            <div className="grid grid-cols-2 rounded-[10px] bg-[#E5E5EA]/90 p-[3px]">
              <button
                type="button"
                onClick={() => setSelectedOrderMode("COUNTER_PICKUP")}
                className={`h-8 rounded-[8px] text-[13px] font-semibold transition-colors cursor-pointer ${
                  fulfillmentMode === "COUNTER_PICKUP"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Takeaway
              </button>
              <button
                type="button"
                onClick={() => setSelectedOrderMode("DELIVERY")}
                className={`h-8 rounded-[8px] text-[13px] font-semibold transition-colors cursor-pointer ${
                  fulfillmentMode === "DELIVERY"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Pesan Antar (Delivery)
              </button>
            </div>

            {fulfillmentMode === "DELIVERY" && (
              <div className="rounded-xl border border-black/[0.06] bg-white px-3 py-2.5 flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex items-start gap-2">
                  <MapPin className="h-4 w-4 shrink-0 mt-0.5" style={{ color: accentColor }} />
                  <div className="min-w-0">
                    <span className="text-[11px] font-medium text-slate-500 block">
                      Antar ke Lokasi · {deliveryProductCount} Menu
                    </span>
                    <p className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                      {hasDeliveryPin
                        ? deliveryPinLabel || deliveryAddress
                        : "Belum ada titik lokasi, pilih di Peta"}
                    </p>
                  </div>
                </div>
                {customer ? (
                  <Link
                    href={`/store/${businessSlug}/profile?tab=address`}
                    style={{ backgroundColor: accentColor }}
                    className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 shrink-0"
                  >
                    {hasDeliveryPin ? "Ubah" : "Peta"}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMapPickerOpen(true)}
                    style={{ backgroundColor: accentColor }}
                    className="rounded-full px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 shrink-0"
                  >
                    {hasDeliveryPin ? "Ubah" : "Peta"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* 3. iOS SEARCH BAR */}
        <div className="px-4 pt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              placeholder="Cari menu"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full rounded-[11px] bg-[#E5E5EA]/85 pl-9 pr-8 text-[13px] text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-300 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* 4. iOS CATEGORY CAPSULE CHIPS */}
        <div className="px-4 pt-3 flex gap-2 overflow-x-auto scrollbar-none">
          {categories.map((cat) => {
            const isActive = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                style={isActive ? { backgroundColor: accentColor } : undefined}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? "text-white"
                    : "bg-[#E5E5EA]/85 text-slate-800 hover:bg-[#D1D1D6]/85"
                }`}
              >
                {formatCategoryName(cat)}
              </button>
            );
          })}
        </div>

        {/* 5. PRODUCT CATALOG (DYNAMIC GRID / LIST) */}
        <main className="flex-1 px-4 pt-3 space-y-3">
          {loading ? (
            <div className="space-y-3 py-2">
              {[1, 2, 3, 4].map((i) => (
                <Card key={i} className="rounded-2xl border-slate-100 shadow-none">
                  <CardContent className="p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-2 flex-1">
                      <Skeleton className="h-3 w-16" />
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-3 w-48" />
                      <Skeleton className="h-4 w-20" />
                    </div>
                    <Skeleton className="h-9 w-9 rounded-xl" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Coffee className="h-10 w-10 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">Menu nggak ketemu</p>
              <p className="text-xs text-slate-600 font-medium">
                {searchQuery
                  ? `Menu "${searchQuery}" belum ketemu.`
                  : "Belum ada menu di kategori ini."}
              </p>
            </div>
          ) : activeLayout === "grid" ? (
            /* 2-COLUMN GRID VIEW */
            <div className="grid grid-cols-2 gap-3 pb-2">
              {filteredProducts.map((product) => {
                const available = product.in_stock !== false;
                return (
                  <Card
                    key={product.id}
                    onClick={() => available && handleOpenProductCustomization(product)}
                    className={`group rounded-2xl border-slate-200 bg-white shadow-2xs transition-colors ${
                      available
                        ? "cursor-pointer hover:border-slate-300 hover:shadow-md active:scale-98"
                        : "opacity-60 cursor-not-allowed"
                    }`}
                  >
                    <CardContent className="p-2.5 flex flex-col justify-between h-full">
                    <div>
                      {/* Product Image */}
                      <div className="relative h-28 w-full overflow-hidden rounded-xl bg-slate-100 border border-slate-100 mb-2 flex items-center justify-center">
                        {product.image_url ? (
                          <img
                            src={getImageUrl(product.image_url)}
                            alt={product.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = "none";
                            }}
                          />
                        ) : (
                          <Coffee className="h-8 w-8 text-slate-400" />
                        )}
                        {!available && (
                          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-2xs flex items-center justify-center">
                            <span className="rounded-full bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-white">
                              Habis
                            </span>
                          </div>
                        )}
                      </div>

                      <span className="text-[10px] font-medium text-slate-600">
                        {product.category}
                      </span>
                      <h3 className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2 mt-0.5">
                        {product.name}
                      </h3>
                      <p className="text-[10px] text-slate-600 font-medium line-clamp-1 mt-0.5">
                        {product.description || "Menu pilihan dibuat segar"}
                      </p>
                    </div>

                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span
                        style={{ color: accentColor }}
                        className="font-mono tabular-nums text-xs font-semibold"
                      >
                        {formatIDR(product.price)}
                      </span>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={!available}
                        style={{
                          backgroundColor: available ? `${accentColor}18` : undefined,
                          color: available ? accentColor : undefined,
                        }}
                        className={`h-7 w-7 rounded-lg shadow-2xs ${
                          !available ? "bg-slate-100 text-slate-400 cursor-not-allowed" : ""
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            /* iOS ProductMenuRow LIST VIEW */
            <div className="space-y-2.5 pb-2">
              {filteredProducts.map((product) => {
                const available = product.in_stock !== false;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={!available}
                    onClick={() => available && handleOpenProductCustomization(product)}
                    className={`w-full text-left rounded-[14px] border border-black/[0.06] bg-white p-2.5 transition-colors flex items-center gap-3 ${
                      available
                        ? "cursor-pointer hover:bg-slate-50/70 active:scale-[0.99]"
                        : "opacity-60 cursor-not-allowed"
                    }`}
                  >
                    {/* 72x72 Rounded-XL Square Photo matching iOS */}
                    <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-[#E5E5EA]/70 flex items-center justify-center">
                      {product.image_url ? (
                        <img
                          src={getImageUrl(product.image_url)}
                          alt={product.name}
                          className="h-full w-full object-cover"
                          loading="lazy"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <Coffee className="h-6 w-6 text-slate-400" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <h3 className="text-[14px] font-bold text-slate-900 leading-snug line-clamp-2">
                        {product.name}
                      </h3>
                      {product.description && (
                        <p className="text-xs text-slate-500 line-clamp-1">
                          {product.description}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span
                          style={{ color: available ? accentColor : undefined }}
                          className={`font-mono tabular-nums text-[14px] font-bold ${
                            !available ? "text-slate-400" : ""
                          }`}
                        >
                          {formatIDR(product.price)}
                        </span>

                        {available ? (
                          <span
                            style={{
                              backgroundColor: `${accentColor}1E`,
                              color: accentColor,
                            }}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold shrink-0"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Tambah</span>
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-200/80 px-2.5 py-1 text-[11px] font-bold text-slate-500 shrink-0">
                            Habis
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </main>
        </>
        )}

        {/* 6. iOS FLOATING CART BAR */}
        {totalItems() > 0 && (
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 w-full max-w-[430px] px-4 z-30">
            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              style={{ backgroundColor: accentColor }}
              className="w-full cursor-pointer rounded-2xl px-4 py-3.5 text-white shadow-lg flex items-center justify-between transition-transform active:scale-[0.98]"
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center justify-center rounded-md bg-white/22 px-2 py-0.5 font-mono tabular-nums text-xs font-bold">
                  {totalItems()}
                </span>
                <span className="text-sm font-bold">Lihat Keranjang</span>
              </div>
              <span className="font-mono tabular-nums text-sm font-bold">
                {formatIDR(finalPayableTotal)}
              </span>
            </button>
          </div>
        )}

        {/* DRAWER 1: PRODUCT CUSTOMIZATION SHEET (FIGMA "USER MENU") */}
        {productCustomizationOpen && selectedProduct && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs">
            <div className="w-full max-w-[430px] rounded-t-3xl bg-white p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-200">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center">
                  {selectedProduct.image_url ? (
                    <img
                      src={getImageUrl(selectedProduct.image_url)}
                      alt={selectedProduct.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Coffee className="h-6 w-6 text-slate-300" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-medium text-slate-600">
                    {selectedProduct.category}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 truncate">
                    {selectedProduct.name}
                  </h3>
                  <span
                    style={{ color: accentColor }}
                    className="font-mono tabular-nums text-xs font-bold"
                  >
                    {formatIDR(selectedProduct.price)}
                  </span>
                </div>
                <button
                  onClick={() => setProductCustomizationOpen(false)}
                  className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Temperature Option (Figma Hot / Ice) */}
              {isDrinkProduct(selectedProduct.category) && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-900">
                    Pilihan Suhu
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTempOption("Dingin")}
                      style={
                        tempOption === "Dingin"
                          ? { borderColor: accentColor, backgroundColor: `${accentColor}12`, color: accentColor }
                          : {}
                      }
                      className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition-colors ${
                        tempOption === "Dingin"
                          ? ""
                          : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"
                      }`}
                    >
                      <Snowflake className="h-3.5 w-3.5" />
                      <span>Dingin (Ice)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempOption("Panas")}
                      style={
                        tempOption === "Panas"
                          ? { borderColor: accentColor, backgroundColor: `${accentColor}12`, color: accentColor }
                          : {}
                      }
                      className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition-colors ${
                        tempOption === "Panas"
                          ? ""
                          : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5" />
                      <span>Panas (Hot)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Sugar Level */}
              {isDrinkProduct(selectedProduct.category) && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-900">
                    Tingkat Kemanisan
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {["Normal (100%)", "Less Sugar (50%)", "No Sugar (0%)"].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSugarOption(lvl)}
                        style={
                          sugarOption === lvl
                            ? { borderColor: accentColor, backgroundColor: `${accentColor}12`, color: accentColor }
                            : {}
                        }
                        className={`rounded-xl border p-2 text-[11px] font-bold text-center transition-colors ${
                          sugarOption === lvl
                            ? ""
                            : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"
                        }`}
                      >
                        {lvl.split(" ")[0]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Special Notes */}
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-900">
                  Catatan Khusus
                </label>
                <input
                  type="text"
                  placeholder="Contoh: jangan terlalu manis, dipisah sausnya..."
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-500 focus:border-slate-800 focus:outline-none"
                />
              </div>

              {/* Quantity Stepper */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-xs font-semibold text-slate-900">Jumlah</span>
                <div className="flex items-center rounded-xl border border-slate-300 bg-white">
                  <button
                    onClick={() => setCustomQty(Math.max(1, customQty - 1))}
                    className="p-2 text-slate-700 hover:text-slate-900"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-3 font-mono tabular-nums text-xs font-semibold text-slate-900">
                    {customQty}
                  </span>
                  <button
                    onClick={() => setCustomQty(customQty + 1)}
                    className="p-2 text-slate-700 hover:text-slate-900"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Submit CTA */}
              <button
                onClick={handleAddCustomizedProduct}
                style={{ backgroundColor: accentColor }}
                className="w-full rounded-2xl py-3 text-xs font-semibold text-white shadow-md transition-colors flex items-center justify-center gap-1.5"
              >
                <span>Tambah ke Keranjang</span>
                <span>·</span>
                <span className="font-mono tabular-nums">
                  {formatIDR(selectedProduct.price * customQty)}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* DRAWER 2: CART SUMMARY (FIGMA "USER ORDER") */}
        {cartDrawerOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs">
            <div className="w-full max-w-[430px] rounded-t-3xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto flex flex-col animate-in slide-in-from-bottom duration-200">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <ShoppingBag style={{ color: accentColor }} className="h-5 w-5" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    {isTableOrder
                      ? `Pesanan Kamu (Meja ${tableNumber})`
                      : fulfillmentMode === "DELIVERY"
                      ? "Pesanan Kamu (Delivery)"
                      : "Pesanan Kamu (Takeaway)"}
                  </h3>
                </div>
                <button
                  onClick={() => setCartDrawerOpen(false)}
                  className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Items List */}
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {item.image_url && (
                        <img
                          src={getImageUrl(item.image_url)}
                          alt={item.name}
                          className="h-10 w-10 shrink-0 rounded-lg object-cover border border-slate-200"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h5 className="font-bold text-slate-900 truncate">
                          {item.name}
                        </h5>
                        {(item.temperature || item.notes) && (
                          <p className="text-[10px] text-slate-700 font-medium truncate">
                            {[item.temperature, item.sugar, item.notes]
                              .filter(Boolean)
                              .join(", ")}
                          </p>
                        )}
                        <span style={{ color: accentColor }} className="font-mono tabular-nums text-xs font-semibold">
                          {formatIDR(item.price)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center rounded-lg border border-slate-300 bg-white">
                        <button
                          onClick={() => updateQuantity(item.id, -1)}
                          className="p-1 text-slate-700 hover:text-slate-900"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="px-2 font-mono tabular-nums text-xs font-semibold text-slate-900">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => updateQuantity(item.id, 1)}
                          className="p-1 text-slate-700 hover:text-slate-900"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <button
                        onClick={() => removeItem(item.id)}
                        className="p-1 text-slate-500 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Voucher Section in Cart */}
              <div
                style={{
                  borderColor: `${accentColor}35`,
                  backgroundColor: `${accentColor}10`,
                }}
                className="rounded-xl border border-dashed p-3 flex items-center justify-between"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Tag style={{ color: accentColor }} className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-900 truncate">
                      {voucherCode ? `Voucher: ${voucherCode}` : "Pakai Voucher Diskon"}
                    </span>
                    <span className="text-[10px] text-slate-600 font-medium tabular-nums">
                      {voucherCode
                        ? `Hemat ${formatIDR(discountAmount)}`
                        : "Pilih promo biar makin hemat"}
                    </span>
                  </div>
                </div>
                {voucherCode ? (
                  <button
                    onClick={() => removeVoucher()}
                    style={{ color: accentColor }}
                    className="text-xs font-bold hover:underline"
                  >
                    Hapus
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setCartDrawerOpen(false);
                      setActiveStoreTab("vouchers");
                    }}
                    style={{ backgroundColor: accentColor }}
                    className="rounded-lg text-white px-2.5 py-1 text-xs font-bold shadow-2xs"
                  >
                    Pilih
                  </button>
                )}
              </div>

              {/* Fulfillment Method Switcher in Cart (Takeaway vs Delivery) */}
              {!isTableOrder && (
                <div className="space-y-2.5 pt-1 border-t border-slate-100">
                  <span className="block text-[11px] font-bold text-slate-700">
                    Metode Pesanan
                  </span>
                  {isDeliveryAvailable ? (
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setSelectedOrderMode("COUNTER_PICKUP")}
                        style={fulfillmentMode === "COUNTER_PICKUP" ? { backgroundColor: accentColor } : undefined}
                        className={`h-8 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          fulfillmentMode === "COUNTER_PICKUP"
                            ? "text-white shadow-xs"
                            : "text-slate-700 hover:text-slate-900"
                        }`}
                      >
                        <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                        <span>Takeaway</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedOrderMode("DELIVERY")}
                        style={fulfillmentMode === "DELIVERY" ? { backgroundColor: accentColor } : undefined}
                        className={`h-8 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          fulfillmentMode === "DELIVERY"
                            ? "text-white shadow-xs"
                            : "text-slate-700 hover:text-slate-900"
                        }`}
                      >
                        <Truck className="h-3.5 w-3.5 shrink-0" />
                        <span>Pesan Antar</span>
                      </button>
                    </div>
                  ) : null}

                  {fulfillmentMode === "COUNTER_PICKUP" && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center gap-2.5">
                      <ShoppingBag className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">
                          Takeaway (Ambil Sendiri)
                        </p>
                        <p className="text-[11px] text-slate-600">
                          Ambil langsung di kasir outlet saat pesanan selesai disiapkan.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Delivery Courier & Address Section (Only when Delivery mode is active) */}
              {fulfillmentMode === "DELIVERY" && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                      {/* Shopee-style Map Pin Trigger */}
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-slate-900 flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-red-600 shrink-0" />
                            <span>
                              {hasDeliveryPin ? "Titik Peta Terpasang" : "Pilih Titik di Peta"}
                            </span>
                          </p>
                          <p className="text-[10px] text-slate-600 font-mono tabular-nums truncate mt-0.5">
                            {hasDeliveryPin
                              ? `${deliveryLatitude?.toFixed(5)}, ${deliveryLongitude?.toFixed(5)}${deliveryPostalCode ? ` · ${deliveryPostalCode}` : ""}`
                              : "Geser pin di peta biar ongkir & driver akurat"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMapPickerOpen(true)}
                          className="rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-700 shrink-0"
                        >
                          {hasDeliveryPin ? "Ubah Peta" : "Buka Peta"}
                        </button>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold text-slate-800">
                          Atau Cari Kecamatan / Kelurahan
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="Cari kecamatan / kode pos..."
                            value={deliveryAreaSearch}
                            onChange={(e) => setDeliveryAreaSearch(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleSearchDeliveryArea();
                              }
                            }}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:border-slate-800 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={searchingDeliveryArea}
                            onClick={handleSearchDeliveryArea}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                          >
                            {searchingDeliveryArea ? "..." : "Cari"}
                          </button>
                        </div>

                        {deliveryAreaResults.length > 0 && (
                          <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                            {deliveryAreaResults.map((a) => (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => handleSelectDeliveryArea(a)}
                                className="w-full px-2.5 py-1.5 text-left text-[11px] text-slate-800 hover:bg-slate-100 flex items-center justify-between gap-2"
                              >
                                <span className="truncate">{a.name}</span>
                                {a.postal_code && (
                                  <span className="font-mono text-[10px] text-slate-600 shrink-0">
                                    {a.postal_code}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-800 mb-0.5">
                          Alamat Lengkap Pengantaran *
                        </label>
                        <input
                          type="text"
                          placeholder="Nama jalan, nomor rumah/gedung, RT/RW..."
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:border-slate-800 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-800 mb-0.5">
                          Patokan / Catatan untuk Driver
                        </label>
                        <input
                          type="text"
                          placeholder="Misal: Pagar hitam, titip di satpam"
                          value={deliveryNote}
                          onChange={(e) => setDeliveryNote(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:border-slate-800 focus:outline-none"
                        />
                      </div>

                      {/* Live Biteship Courier Rates */}
                      {(selectedDeliveryArea || hasDeliveryPin) && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-slate-600" />
                              Pilih Kurir &amp; Ongkir
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                fetchDeliveryRates({
                                  area: selectedDeliveryArea,
                                  lat: deliveryLatitude,
                                  lng: deliveryLongitude,
                                  postalCode: deliveryPostalCode,
                                })
                              }
                              className="text-[11px] font-semibold text-slate-700 underline"
                            >
                              Cek Ulang
                            </button>
                          </div>

                          {loadingRates ? (
                            <p className="text-[11px] text-slate-600 py-1">Lagi hitung ongkir...</p>
                          ) : deliveryRates.length === 0 ? (
                            <p className="text-[11px] text-amber-800 py-1">
                              Belum ada kurir yang melayani area ini.
                            </p>
                          ) : (
                            <div className="max-h-36 overflow-y-auto space-y-1.5">
                              {deliveryRates.slice(0, 8).map((rate) => {
                                const isPicked =
                                  selectedRate?.courier_code === rate.courier_code &&
                                  selectedRate?.courier_service_code === rate.courier_service_code;
                                const logoSrc = getCourierLogo(rate.courier_code || rate.courier_name);
                                return (
                                  <button
                                    key={`${rate.courier_code}-${rate.courier_service_code}`}
                                    type="button"
                                    onClick={() => setSelectedRate(rate)}
                                    className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                      isPicked
                                        ? "border-slate-900 bg-white ring-1 ring-slate-900"
                                        : "border-slate-200 bg-white/80 hover:bg-white"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      {logoSrc && (
                                        <span className="h-7 w-14 rounded-md bg-white border border-slate-200 flex items-center justify-center px-1.5 py-1 shrink-0 overflow-hidden">
                                          <img
                                            src={logoSrc}
                                            alt={rate.courier_name}
                                            className="h-full w-full object-contain"
                                          />
                                        </span>
                                      )}
                                      <div className="min-w-0">
                                        <p className="font-bold text-slate-900 truncate">
                                          {rate.courier_name} · {rate.courier_service_name}
                                        </p>
                                        {rate.duration && (
                                          <p className="text-[10px] text-slate-600">
                                            Estimasi: {rate.duration}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                      {formatIDR(rate.price)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                  </div>
                </div>
              )}

              {/* Outlet / Branch Confirmation Card (Anti-Salah-Cabang before checkout) */}
              {hasMultipleBranches && activeBranchObj && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <Building2 className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="block text-[11px] font-semibold text-amber-800">
                        Outlet Tujuan Pesanan
                      </span>
                      <span className="block text-xs font-semibold text-slate-900 truncate">
                        {activeBranchObj.name}
                      </span>
                      {activeBranchObj.address && (
                        <span className="block text-[11px] text-slate-700 leading-snug mt-0.5">
                          {activeBranchObj.address}
                        </span>
                      )}
                    </div>
                  </div>
                  {!isQrBranchLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setCartDrawerOpen(false);
                        setBranchPickerOpen(true);
                      }}
                      className="rounded-lg border border-amber-400 bg-white px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100 shrink-0"
                    >
                      Ganti
                    </button>
                  )}
                </div>
              )}

              {/* Customer Info Inputs */}
              <div className="space-y-2.5 pt-1 border-t border-slate-100">
                {!customer && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src="/images/icons/whatsapp.svg"
                        alt="WhatsApp"
                        className="h-6 w-6 rounded-md shrink-0"
                      />
                      <p className="text-[10px] leading-snug text-emerald-950 font-medium">
                        Masuk pakai WhatsApp buat kumpulin poin &amp; voucher, atau langsung isi nama di bawah.
                      </p>
                    </div>
                    <Link
                      href={loginHref}
                      onClick={() => setCartDrawerOpen(false)}
                      className="rounded-lg bg-[#15803d] px-2.5 py-1.5 text-[10px] font-semibold text-white hover:bg-[#166534] shrink-0"
                    >
                      Masuk WA
                    </Link>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-800 mb-0.5">
                      Nama Pemesan
                    </label>
                    <input
                      type="text"
                      placeholder="Nama kamu..."
                      value={customerName}
                      onChange={(e) => setCustomerInfo(e.target.value, customerPhone)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:border-slate-800 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-800 mb-0.5">
                      No. WhatsApp
                    </label>
                    <input
                      type="text"
                      placeholder="081234567890"
                      value={customerPhone}
                      onChange={(e) => setCustomerInfo(customerName, e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:border-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Price Calculation Breakdown */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                <div className="flex justify-between text-slate-700 font-medium">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums text-slate-900 font-semibold">{formatIDR(subtotal())}</span>
                </div>
                {discountAmount > 0 && (
                  <div style={{ color: accentColor }} className="flex justify-between font-semibold">
                    <span>Diskon Voucher</span>
                    <span className="font-mono tabular-nums">-{formatIDR(Math.min(subtotal(), discountAmount))}</span>
                  </div>
                )}
                {subtotal() > 0 && discountAmount >= subtotal() && (
                  <p className="text-[11px] text-slate-500">
                    Minimal bayar digital Rp 1.000.
                  </p>
                )}
                {shippingFee > 0 && (
                  <div className="flex justify-between text-slate-700 font-medium">
                    <span>
                      Ongkir ({selectedRate?.courier_name} {selectedRate?.courier_service_name})
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 font-semibold">{formatIDR(shippingFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-semibold text-slate-900 pt-1.5 border-t border-slate-200">
                  <span>Total Bayar</span>
                  <span style={{ color: accentColor }} className="font-mono tabular-nums">{formatIDR(finalPayableTotal)}</span>
                </div>
              </div>

              {/* Action */}
              <button
                onClick={handleProceedToPayment}
                style={{ backgroundColor: accentColor }}
                className="w-full rounded-2xl py-3 text-xs font-bold text-white shadow-md transition-colors flex items-center justify-center gap-1.5"
              >
                <span>Lanjut ke Pembayaran</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* MODAL 3: VOUCHER SELECTION MODAL (FIGMA VOUCHER FEATURE) */}
        {voucherModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Tag style={{ color: accentColor }} className="h-5 w-5" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Voucher & Promo Member
                  </h3>
                </div>
                <button
                  onClick={() => setVoucherModalOpen(false)}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Input Custom Voucher */}
              <div className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Ketik kode promo..."
                  value={customVoucherInput}
                  onChange={(e) => setCustomVoucherInput(e.target.value.toUpperCase())}
                  className="h-9 flex-1 rounded-xl border-slate-300 bg-white text-xs uppercase font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleApplyVoucher(customVoucherInput)}
                  style={{ backgroundColor: accentColor }}
                  className="h-9 rounded-xl px-4 text-xs font-bold text-white"
                >
                  Pakai
                </Button>
              </div>

              {/* Available Vouchers List */}
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {vouchers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                    Belum ada voucher promo yang aktif sekarang.
                  </div>
                ) : (
                  vouchers.map((v) => (
                    <div
                      key={v.code}
                      onClick={() => handleApplyVoucher(v.code)}
                      style={{ borderColor: `${accentColor}30`, backgroundColor: `${accentColor}08` }}
                      className="cursor-pointer rounded-2xl border p-3 hover:opacity-95 transition-colors flex items-center justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            style={{ color: accentColor, borderColor: `${accentColor}40`, backgroundColor: `${accentColor}15` }}
                            className="font-mono text-xs font-semibold rounded-md px-1.5 py-0.5 border"
                          >
                            {v.code}
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            {v.title}
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-slate-700">
                          {v.description}
                        </p>
                      </div>
                      <span
                        style={{ color: accentColor }}
                        className="inline-flex items-center gap-1 text-xs font-bold"
                      >
                        <span>Pakai</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* DRAWER 5: PAYMENT SELECTION (FIGMA PAYMENT FLOW) */}
        {/* DRAWER 5: PAYMENT METHOD SELECTION (SEAMLESS IN-APP MIDTRANS CORE API & CASH) */}
        {paymentDrawerOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs">
            <div className="w-full max-w-[430px] rounded-t-3xl bg-white p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-200">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Pilih Metode Pembayaran
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Bayar langsung dari HP kamu
                  </p>
                </div>
                <button
                  onClick={() => setPaymentDrawerOpen(false)}
                  className="rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-2xl bg-slate-50 p-3.5 text-center border border-slate-200">
                <span className="text-[11px] font-bold text-slate-700">
                  {fulfillmentMode === "DELIVERY"
                    ? `Total Pesan Antar (${selectedRate?.courier_name || "Kurir"})`
                    : isTableOrder
                    ? `Total Tagihan Meja ${tableNumber}`
                    : "Total Pesanan Takeaway"}
                </span>
                <span
                  style={{ color: accentColor }}
                  className="block font-mono tabular-nums text-2xl font-bold mt-0.5"
                >
                  {formatIDR(finalPayableTotal)}
                </span>
              </div>

              {/* Payment Mode Switcher: Bayar Penuh vs Split Bill (Patungan) */}
              <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setCheckoutSplitEnabled(false)}
                  style={!checkoutSplitEnabled ? { color: accentColor } : undefined}
                  className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1.5 ${
                    !checkoutSplitEnabled
                      ? "bg-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>Bayar Penuh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCheckoutSplitEnabled(true)}
                  style={checkoutSplitEnabled ? { color: accentColor } : undefined}
                  className={`py-2 rounded-xl transition-colors flex items-center justify-center gap-1.5 ${
                    checkoutSplitEnabled
                      ? "bg-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Split Bill</span>
                </button>
              </div>

              {checkoutSplitEnabled ? (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">Cara Bagi Tagihan</span>
                    <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setSplitMode("EQUAL")}
                        style={splitMode === "EQUAL" ? { backgroundColor: accentColor, color: "white" } : undefined}
                        className={`px-2.5 py-1 rounded-lg transition-colors ${
                          splitMode === "EQUAL" ? "" : "text-slate-600"
                        }`}
                      >
                        Bagi Rata
                      </button>
                      <button
                        type="button"
                        disabled={items.length < 2}
                        onClick={() => setSplitMode("BY_ITEM")}
                        style={splitMode === "BY_ITEM" ? { backgroundColor: accentColor, color: "white" } : undefined}
                        className={`px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 ${
                          splitMode === "BY_ITEM" ? "" : "text-slate-600"
                        }`}
                      >
                        Per Item
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-3 py-2.5">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">Jumlah Orang</p>
                      <p className="text-[11px] text-slate-500">
                        {splitMode === "EQUAL"
                          ? `Sekitar ${formatIDR(Math.ceil(finalPayableTotal / splitCount))} / orang`
                          : "Pilih pemilik tiap menu di bawah"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSplitCount((c) => Math.max(2, c - 1))}
                        className="h-7 w-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-mono tabular-nums text-sm font-bold w-5 text-center text-slate-900">
                        {splitCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSplitCount((c) => Math.min(8, c + 1))}
                        className="h-7 w-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {splitMode === "BY_ITEM" && items.length >= 2 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {items.map((it, idx) => {
                        const assigned = itemSplitAssign[it.id] || (idx % splitCount) + 1;
                        return (
                          <div
                            key={it.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white border border-slate-200 px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {it.quantity}x {it.name}
                              </p>
                              <p className="font-mono tabular-nums text-[10px] text-slate-500">
                                {formatIDR(it.price * it.quantity)}
                              </p>
                            </div>
                            <select
                              value={Math.min(assigned, splitCount)}
                              onChange={(e) =>
                                setItemSplitAssign((prev) => ({
                                  ...prev,
                                  [it.id]: Number(e.target.value),
                                }))
                              }
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800"
                            >
                              {Array.from({ length: splitCount }).map((_, pIdx) => (
                                <option key={pIdx + 1} value={pIdx + 1}>
                                  Orang {pIdx + 1}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Setelah dibuat, kamu dapat QR &amp; link patungan yang bisa dibuka dari Web maupun aplikasi iOS supaya tiap teman bayar bagiannya sendiri.
                  </p>
                </div>
              ) : (
              /* Grouped Payment Methods */
              <div className="space-y-2">
                {/* 1. QRIS Instant */}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("qris")}
                  style={selectedPaymentMethod === "qris" ? { borderColor: accentColor, backgroundColor: `${accentColor}08` } : {}}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                    selectedPaymentMethod === "qris"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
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
                      <p className="text-[10px] text-slate-600 font-medium mt-0.5">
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
                  className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                    selectedPaymentMethod === "bca_va"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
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
                  className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                    selectedPaymentMethod === "bni_va"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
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

                {/* 4. BRI Virtual Account (BRIVA) */}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentMethod("bri_va")}
                  style={selectedPaymentMethod === "bri_va" ? { borderColor: accentColor, backgroundColor: `${accentColor}08` } : {}}
                  className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                    selectedPaymentMethod === "bri_va"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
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
                        BRImo, ATM BRI, Agen BRILink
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
                  className={`w-full flex items-center justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                    selectedPaymentMethod === "mandiri"
                      ? "shadow-xs"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200 p-1 shadow-2xs shrink-0 overflow-hidden">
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
              )}

              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 flex items-center gap-2 text-xs text-emerald-800">
                <Smartphone className="h-4 w-4 shrink-0" />
                <span>
                  Struk otomatis dikirim ke WhatsApp: <strong className="font-mono tabular-nums">{customerPhone}</strong>
                </span>
              </div>

              <button
                onClick={handleConfirmOrder}
                disabled={submittingOrder}
                style={{ backgroundColor: accentColor }}
                className="w-full rounded-2xl py-3 text-xs font-semibold text-white shadow-md hover:opacity-95 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {submittingOrder ? (
                  <span>Lagi diproses ya...</span>
                ) : checkoutSplitEnabled ? (
                  <>
                    <Users className="h-4 w-4" />
                    <span>Buat Ruang Split Bill ({splitCount} Orang)</span>
                  </>
                ) : (
                  <>
                    <span>Lanjut Bayar</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* MODAL: JOIN SPLIT BILL BY CODE */}
        {joinSplitOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl bg-white p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4" style={{ color: accentColor }} />
                  <h3 className="text-sm font-semibold text-slate-900">Gabung Split Bill</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setJoinSplitOpen(false)}
                  className="p-1 rounded-full hover:bg-slate-100 text-slate-500"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Masukkan kode patungan dari teman (Web atau iOS) buat langsung bayar bagian kamu.
              </p>
              <input
                type="text"
                value={joinSplitCode}
                onChange={(e) => setJoinSplitCode(e.target.value.toUpperCase())}
                placeholder="Contoh: KOPI-7F3A9"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm font-semibold uppercase text-slate-900 focus:outline-none focus:border-slate-400"
              />
              <button
                type="button"
                disabled={!joinSplitCode.trim()}
                onClick={() => {
                  const clean = joinSplitCode.trim().toUpperCase();
                  if (!clean) return;
                  setJoinSplitOpen(false);
                  setJoinSplitCode("");
                  router.push(`/store/${businessSlug}/split/${encodeURIComponent(clean)}`);
                }}
                style={{ backgroundColor: accentColor }}
                className="w-full py-2.5 rounded-xl text-xs font-semibold text-white disabled:opacity-50"
              >
                Buka Ruang Split Bill
              </button>
            </div>
          </div>
        )}

        {/* MODAL 5: NATIVE MIDTRANS CORE API PAYMENT (SEAMLESS IN-APP QRIS & VIRTUAL ACCOUNT) */}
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
                      {isTableOrder
                        ? `Pembayaran Meja ${activeCorePayment.table}`
                        : `Pembayaran ${activeCorePayment.table}`}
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

              {/* Close / Pay Later Action */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Mau bayar nanti?</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCorePayment(null);
                    clearCart();
                    toast.info(`Pesanan ${activeCorePayment.orderNumber} sudah disimpan. Kamu bisa cek lagi di halaman Profil ya.`);
                  }}
                  className="text-slate-700 hover:text-slate-900 font-semibold underline transition-colors"
                >
                  Tutup &amp; Cek di Profil
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL 6: PAYMENT SUCCESS (FIGMA "PEMBAYARAN BERHASIL") */}
        {orderSuccessOpen && lastOrderDetails && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl text-center space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-10 w-10" />
              </div>

              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pesanan diterima
                </h3>
                <p className="font-mono text-xs text-slate-700 font-semibold mt-0.5">
                  {lastOrderDetails.id}
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 text-left text-xs space-y-1.5 border border-slate-200">
                {activeBranchObj && (
                  <div className="flex justify-between text-slate-700 font-medium gap-3">
                    <span className="shrink-0">Outlet / Cabang</span>
                    <span className="font-bold text-slate-900 text-right truncate">
                      {activeBranchObj.name}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-700 font-medium">
                  <span>
                    {lastOrderDetails.fulfillment_method === "DELIVERY"
                      ? "Pengiriman"
                      : isTableOrder
                      ? "Nomor Meja"
                      : "Tipe Pesanan"}
                  </span>
                  <span className="font-bold text-slate-900">
                    {lastOrderDetails.fulfillment_method === "DELIVERY"
                      ? lastOrderDetails.courier_service_name || "Delivery"
                      : isTableOrder
                      ? `Dine In · Meja ${lastOrderDetails.table}`
                      : "Takeaway (Ambil di Kasir)"}
                  </span>
                </div>
                <div className="flex justify-between text-slate-700 font-medium">
                  <span>Total Tagihan</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatIDR(lastOrderDetails.total)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-700 font-medium">
                  <span>Status Pembayaran</span>
                  <span className="font-bold text-emerald-700">
                    {lastOrderDetails.status === "PAID"
                      ? "Lunas (Pembayaran Digital)"
                      : "Bayar di Kasir"}
                  </span>
                </div>
              </div>

              {lastOrderDetails.fulfillment_method === "DELIVERY" && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 text-left space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5 text-slate-900">
                    <Truck className="h-3.5 w-3.5 text-red-600" />
                    <span>
                      {lastOrderDetails.biteship_order_id
                        ? "Driver Otomatis Dipanggil"
                        : "Pesanan Sedang Disiapkan Toko"}
                    </span>
                  </div>
                  {lastOrderDetails.biteship_waybill_id && (
                    <p className="font-mono text-[11px] text-slate-700">
                      Resi: {lastOrderDetails.biteship_waybill_id}
                    </p>
                  )}
                  {lastOrderDetails.driver_name && (
                    <p className="text-[11px] text-slate-700">
                      Driver: <strong>{lastOrderDetails.driver_name}</strong>
                    </p>
                  )}
                  {lastOrderDetails.tracking_url && (
                    <a
                      href={lastOrderDetails.tracking_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 mt-1"
                    >
                      Lacak Lokasi Driver
                    </a>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 text-left space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>Struk Digital Terkirim</span>
                </div>
                <p className="text-[11px] text-emerald-700 leading-relaxed">
                  Struk pesanan kamu otomatis dikirim ke WhatsApp{" "}
                  <strong className="font-mono tabular-nums">{lastOrderDetails.phone}</strong>.
                </p>
              </div>

              <button
                onClick={() => {
                  setOrderSuccessOpen(false);
                  setLastOrderDetails(null);
                }}
                style={{ backgroundColor: accentColor }}
                className="w-full rounded-2xl py-3 text-xs font-bold text-white shadow-2xs hover:opacity-95 transition-opacity"
              >
                Kembali ke Menu
              </button>
            </div>
          </div>
        )}
        {/* MODAL 7: MANDATORY OUTLET / CABANG PICKER (prevents ordering at the wrong branch) */}
        {branchPickerOpen && hasMultipleBranches && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="branch-picker-title"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/65 p-0 sm:p-4"
          >
            <div className="w-full max-w-[430px] sm:max-w-sm rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 max-h-[85dvh] flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <Building2 className="h-3.5 w-3.5" style={{ color: accentColor }} />
                    <span>{storeInfo?.business_name || "Outlet Toko"}</span>
                  </div>
                  <h2 id="branch-picker-title" className="text-base font-semibold text-slate-900 leading-snug">
                    Mau pesan di cabang mana?
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Pilih cabang tujuan biar menu dan stoknya sesuai sama lokasi kamu.
                  </p>
                </div>
                {branchConfirmed && (
                  <button
                    type="button"
                    aria-label="Tutup pilihan cabang"
                    onClick={() => setBranchPickerOpen(false)}
                    className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
                  >
                    <X className="h-5 w-5" />
                  </button>
                )}
              </div>

              <div className="space-y-2.5 overflow-y-auto pr-0.5">
                {branchList.map((branch) => {
                  const isCurrent = branchConfirmed && activeBranchObj?.id === branch.id;
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => handleSelectBranch(branch)}
                      className={`w-full min-h-[60px] rounded-2xl border p-3.5 text-left transition-colors flex items-start justify-between gap-3 active:scale-[0.99] ${
                        isCurrent
                          ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                          : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900">
                            {branch.name.replace(/\s*\(pusat\)\s*/gi, "").trim() || branch.name}
                          </span>
                          {isCurrent && (
                            <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Dipilih
                            </span>
                          )}
                        </div>
                        <div className="flex items-start gap-1.5 text-xs text-slate-600">
                          <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" />
                          <span className="leading-snug">
                            {branch.address || "Alamat cabang belum dilengkapi"}
                          </span>
                        </div>
                        {branch.phone_number && (
                          <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                            <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                            <span>{branch.phone_number}</span>
                          </div>
                        )}
                      </div>
                      <span
                        style={{ backgroundColor: accentColor }}
                        className="rounded-xl px-3 py-1.5 text-[11px] font-bold text-white shrink-0 self-center"
                      >
                        Pilih
                      </span>
                    </button>
                  );
                })}
              </div>

              {!branchConfirmed && (
                <p className="text-[11px] text-slate-500 text-center">
                  Info: Scan QR di meja cabang biar langsung masuk ke outlet-nya.
                </p>
              )}
            </div>
          </div>
        )}

        {Boolean(storeInfo?.delivery_enabled) && (
          <LocationPinPicker
            open={mapPickerOpen}
            title="Pilih Lokasi Pengantaran"
            subtitle="Geser pin merah atau tap GPS biar kurir nggak salah alamat"
            initialLat={deliveryLatitude}
            initialLng={deliveryLongitude}
            initialAddress={deliveryAddress}
            onClose={() => setMapPickerOpen(false)}
            onConfirm={handleConfirmMapPin}
          />
        )}
      </div>
    </div>
  );
}
