"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/auth.store";
import { storeService } from "@/services/store.service";
import { fraudService } from "@/services/fraud.service";
import { subscriptionService } from "@/services/subscription.service";
import { authService } from "@/services/auth.service";
import { branchService, RealBranch } from "@/services/branch.service";
import { PosPaywall } from "@/components/pos-paywall";
import { PosRouteSkeleton } from "@/components/pos-route-skeleton";
import { thermalPrinter } from "@/lib/thermal-printer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getImageUrl } from "@/lib/utils";
import {
  LayoutGrid,
  ShoppingBag,
  Package,
  Boxes,
  Clock,
  History,
  UtensilsCrossed,
  Tag,
  Users,
  Settings,
  Tv,
  LogOut,
  User,
  Palette,
  Lock,
  Mail,
  Wallet,
  Bot,
  Truck,
  Menu,
  X,
  ShieldAlert,
  Building2,
} from "lucide-react";

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Pemilik",
  ADMIN: "Admin",
  CASHIER: "Kasir",
  STAFF: "Staf / Dapur",
};

const ROLE_HOME: Record<string, string> = {
  OWNER: "/pos",
  ADMIN: "/pos",
  CASHIER: "/pos",
  STAFF: "/pos/orders",
};

const ROLE_ALLOWED_ROUTES: Record<string, string[] | "ALL"> = {
  OWNER: "ALL",
  ADMIN: "ALL",
  CASHIER: ["/pos", "/pos/orders", "/pos/history", "/pos/meja", "/pos/absensi"],
  STAFF: ["/pos/orders", "/pos/inventory", "/pos/absensi"],
};

const ROUTE_REQUIRED_FEATURE: Array<{ prefix: string; featureKey: string; label: string }> = [
  { prefix: "/pos/orders", featureKey: "online_store_qr", label: "Toko Online & Pesanan Masuk" },
  { prefix: "/pos/meja", featureKey: "online_store_qr", label: "Toko Online & QR Meja" },
  { prefix: "/pos/tampilan", featureKey: "online_store_qr", label: "Tampilan Toko Online" },
  { prefix: "/pos/vouchers", featureKey: "vouchers_promo", label: "Promo & Voucher" },
  { prefix: "/pos/suppliers", featureKey: "suppliers_po", label: "Supplier & Pesan Stok" },
  { prefix: "/pos/ai", featureKey: "ai_assistant", label: "Asisten AI & Scan Nota" },
];

function getRequiredFeatureForPath(pathname: string) {
  return ROUTE_REQUIRED_FEATURE.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)
  );
}

function isPosRouteAllowed(pathname: string, role: string): boolean {
  const allowed = ROLE_ALLOWED_ROUTES[role] ?? "ALL";
  if (allowed === "ALL") return true;
  return allowed.some((route) =>
    route === "/pos"
      ? pathname === "/pos"
      : pathname === route || pathname.startsWith(`${route}/`)
  );
}

export default function PosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, activeTenant, activeBranch, setActiveBranch, token, setAuth, logout } = useAuthStore();
  const [branches, setBranches] = useState<RealBranch[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [onlineOrderCount, setOnlineOrderCount] = useState(0);
  const [fraudAlertCount, setFraudAlertCount] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [subTier, setSubTier] = useState<string>("FREE");
  const [subPlanName, setSubPlanName] = useState<string>("Belum Berlangganan");
  const [entitlements, setEntitlements] = useState<Record<string, boolean> | null>(null);
  const [showUpgradeOverlay, setShowUpgradeOverlay] = useState<boolean>(false);
  const [hasActiveSub, setHasActiveSub] = useState<boolean>(false);
  const [checkingSub, setCheckingSub] = useState<boolean>(true);
  const [hasCheckedSub, setHasCheckedSub] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  useEffect(() => {
    setMobileMenuOpen(false);
    setShowUpgradeOverlay(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

  const checkSubStatus = async (silent = false) => {
    try {
      if (!silent) {
        setCheckingSub(true);
      }
      const st = await subscriptionService.getStatus();
      setSubTier(st.tier || "FREE");
      setSubPlanName(st.plan_name || st.tier || "FREE");
      setHasActiveSub(st.has_active_subscription);
      setEntitlements(st.entitlements || null);
    } catch {
      setHasActiveSub(false);
      setEntitlements(null);
    } finally {
      setHasCheckedSub(true);
      setCheckingSub(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    checkSubStatus(hasCheckedSub);
  }, [pathname]);

  useEffect(() => {
    void thermalPrinter.tryAutoReconnect();
  }, []);

  useEffect(() => {
    const syncOnline = () => setIsOnline(navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  // Auth Guard, Role & Email Verification Sync via HttpOnly Cookie Session
  useEffect(() => {
    let active = true;
    authService
      .getMe(activeTenant?.id)
      .then((fresh) => {
        if (!active) return;
        const freshTenant = fresh.active_tenant || activeTenant || {
          id: fresh.tenant_id || "",
          business_name: "MITRA Resto",
        };
        const mergedTenant = {
          ...(activeTenant || {}),
          ...freshTenant,
          role: freshTenant.role || fresh.role,
        };
        const needsSync =
          !user ||
          user.id !== fresh.id ||
          user.full_name !== fresh.full_name ||
          user.role !== fresh.role ||
          Boolean(user.is_superadmin) !== Boolean(fresh.is_superadmin) ||
          user.is_email_verified !== fresh.is_email_verified ||
          activeTenant?.id !== mergedTenant.id ||
          activeTenant?.role !== mergedTenant.role ||
          (activeTenant?.logo_url || null) !== (mergedTenant.logo_url || null) ||
          (activeTenant?.promo_banner_url || null) !== (mergedTenant.promo_banner_url || null) ||
          (activeTenant?.store_accent_color || null) !== (mergedTenant.store_accent_color || null) ||
          (activeTenant?.assigned_branch_id || null) !== (mergedTenant.assigned_branch_id || null);

        if (needsSync) {
          setAuth(fresh, mergedTenant, "cookie-session");
        }
      })
      .catch(() => {
        if (!active) return;
        logout();
        router.replace("/login");
      });
    return () => {
      active = false;
    };
  }, [router]);

  const userRole = (user?.role || activeTenant?.role || "OWNER").toUpperCase();
  const assignedBranchId =
    userRole !== "OWNER" ? activeTenant?.assigned_branch_id || null : null;
  const isBranchLocked = Boolean(assignedBranchId);

  useEffect(() => {
    if (!hasActiveSub || !activeTenant?.id) return;
    let mountedRef = true;
    const loadBranches = async () => {
      try {
        const list = await branchService.listBranches();
        if (!mountedRef) return;
        const activeOnly = list.filter((b) => b.is_active);
        setBranches(activeOnly);
        if (assignedBranchId) {
          const locked = list.find((b) => b.id === assignedBranchId);
          if (locked) {
            if (activeBranch?.id !== locked.id) {
              setActiveBranch({
                id: locked.id,
                tenant_id: locked.tenant_id,
                name: locked.name,
                code: locked.code,
                address: locked.address,
                phone_number: locked.phone_number,
              });
            }
          } else if (activeTenant?.assigned_branch_name && activeBranch?.id !== assignedBranchId) {
            setActiveBranch({
              id: assignedBranchId,
              tenant_id: activeTenant.id,
              name: activeTenant.assigned_branch_name,
            });
          }
        } else if (
          activeOnly.length > 0 &&
          (!activeBranch || !activeOnly.some((b) => b.id === activeBranch.id))
        ) {
          const fallback = activeOnly.find((b) => b.is_main) || activeOnly[0];
          setActiveBranch({
            id: fallback.id,
            tenant_id: fallback.tenant_id,
            name: fallback.name,
            code: fallback.code,
            address: fallback.address,
            phone_number: fallback.phone_number,
          });
        } else if (activeOnly.length === 0 && activeBranch) {
          setActiveBranch(null);
        }
      } catch {
        // silent
      }
    };
    loadBranches();
    const onBranchesChanged = () => loadBranches();
    window.addEventListener("mitra:branches-changed", onBranchesChanged);
    return () => {
      mountedRef = false;
      window.removeEventListener("mitra:branches-changed", onBranchesChanged);
    };
  }, [hasActiveSub, activeTenant?.id, assignedBranchId]);

  // Fetch active order count for badge (only when online and subscribed)
  useEffect(() => {
    if (!hasActiveSub || !isOnline) return;
    const fetchOrderCount = async () => {
      try {
        const res = await storeService.listOrders({ limit: 100 });
        const items = res?.items || [];
        const active = items.filter((o: any) => {
          const st = String(o.status || o.order_status || "").toUpperCase();
          return st !== "COMPLETED" && st !== "CANCELLED" && st !== "PENDING_PAYMENT";
        });
        setOnlineOrderCount(active.length);
      } catch {
        // silent
      }
    };

    fetchOrderCount();
    const interval = setInterval(fetchOrderCount, 6000);
    return () => clearInterval(interval);
  }, [hasActiveSub, isOnline]);

  // Fetch active fraud alert count for Owner / Admin badge
  useEffect(() => {
    if (!hasActiveSub || !isOnline) return;
    if (userRole !== "OWNER" && userRole !== "ADMIN") return;
    const fetchFraudCount = async () => {
      try {
        const res = await fraudService.getOverview();
        setFraudAlertCount(res?.open_count || 0);
      } catch {
        // silent
      }
    };
    void fetchFraudCount();
    const onFraudUpdated = () => {
      void fetchFraudCount();
    };
    window.addEventListener("mitra:fraud-updated", onFraudUpdated);
    return () => window.removeEventListener("mitra:fraud-updated", onFraudUpdated);
  }, [hasActiveSub, isOnline, userRole, activeBranch?.id]);

  const roleHomePath = ROLE_HOME[userRole] || "/pos";
  const routeAllowed = !mounted || !user ? true : isPosRouteAllowed(pathname, userRole);
  const requiredFeature = getRequiredFeatureForPath(pathname);
  const isRouteLockedByPlan = Boolean(
    hasActiveSub &&
      requiredFeature &&
      entitlements &&
      entitlements[requiredFeature.featureKey] === false
  );
  const canOpenKds = !entitlements || entitlements.kds !== false;

  useEffect(() => {
    if (mounted && user && userRole === "STAFF" && pathname === "/pos") {
      router.replace("/pos/orders");
    }
  }, [mounted, user, userRole, pathname, router]);

  const rawNavSections = [
    {
      title: "Kasir & Keuangan",
      items: [
        { href: "/pos", label: "Kasir", icon: LayoutGrid, exact: true },
        { href: "/pos/finance", label: "Pemasukan & Pengeluaran", icon: Wallet },
        { href: "/pos/history", label: "Riwayat Penjualan", icon: History },
        {
          href: "/pos/orders",
          label: "Pesanan Online",
          icon: ShoppingBag,
          badge: onlineOrderCount > 0 ? onlineOrderCount : undefined,
        },
        { href: "/pos/ai", label: "Asisten AI", icon: Bot },
        {
          href: "/pos/fraud",
          label: "AI Fraud Guard",
          icon: ShieldAlert,
          badge: fraudAlertCount > 0 ? fraudAlertCount : undefined,
        },
      ],
    },
    {
      title: "Menu & Stok",
      items: [
        { href: "/pos/product", label: "Daftar Menu", icon: Package },
        { href: "/pos/inventory", label: "Stok Bahan", icon: Boxes },
        { href: "/pos/suppliers", label: "Supplier & Pesan Stok", icon: Truck },
        { href: "/pos/meja", label: "Meja & QR", icon: UtensilsCrossed },
        { href: "/pos/vouchers", label: "Promo & Voucher", icon: Tag },
      ],
    },
    {
      title: "Karyawan & Toko",
      items: [
        { href: "/pos/absensi", label: "Absensi Staf", icon: Clock },
        { href: "/pos/users", label: "Akun Karyawan", icon: Users },
        { href: "/pos/cabang", label: "Cabang & Outlet", icon: Building2 },
        { href: "/pos/tampilan", label: "Tampilan Toko", icon: Palette },
        { href: "/pos/integrasi", label: "Pembayaran, WA & Kurir", icon: Settings },
      ],
    },
  ];

  const navSections = mounted && user
    ? rawNavSections
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => isPosRouteAllowed(item.href, userRole)),
        }))
        .filter((section) => section.items.length > 0)
    : rawNavSections;

  const getPageTitle = () => {
    if (pathname === "/pos") return "Kasir";
    if (pathname.startsWith("/pos/orders")) return "Pesanan Online";
    if (pathname.startsWith("/pos/product")) return "Daftar Menu & Resep";
    if (pathname.startsWith("/pos/inventory")) return "Stok Bahan Baku";
    if (pathname.startsWith("/pos/suppliers")) return "Supplier & Pesan Stok";
    if (pathname.startsWith("/pos/absensi")) return "Absensi Staf";
    if (pathname.startsWith("/pos/history")) return "Riwayat Penjualan";
    if (pathname.startsWith("/pos/finance")) return "Pemasukan & Pengeluaran";
    if (pathname.startsWith("/pos/ai")) return "Asisten AI";
    if (pathname.startsWith("/pos/fraud")) return "AI Fraud Guard";
    if (pathname.startsWith("/pos/meja")) return "Meja & QR";
    if (pathname.startsWith("/pos/vouchers")) return "Promo & Voucher";
    if (pathname.startsWith("/pos/users")) return "Akun Karyawan";
    if (pathname.startsWith("/pos/cabang")) return "Cabang & Outlet";
    if (pathname.startsWith("/pos/tampilan")) return "Tampilan Toko";
    if (pathname.startsWith("/pos/integrasi")) return "Pembayaran, WA & Kurir";
    return "MITRA";
  };

  const handleOpenKdsTv = async () => {
    const slug = activeTenant?.business_name
      ? activeTenant.business_name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
      : (activeTenant?.id || user?.tenant_id || "");
    if (!slug) return;
    const branchParam = activeBranch?.id
      ? `branch=${encodeURIComponent(activeBranch.id)}`
      : "";
    if (activeTenant?.id) {
      try {
        const res = await storeService.getKdsToken(activeTenant.id, activeBranch?.id);
        if (res?.kds_token) {
          const qs = [
            `kds_token=${encodeURIComponent(res.kds_token)}`,
            branchParam,
          ]
            .filter(Boolean)
            .join("&");
          window.open(`/kds/${slug}?${qs}`, "_blank");
          return;
        }
      } catch {
        // Fallback opens KDS with existing authenticated session cookie
      }
    }
    window.open(branchParam ? `/kds/${slug}?${branchParam}` : `/kds/${slug}`, "_blank");
  };

  const isCashierRoute = pathname === "/pos";

  const renderSidebarContent = (showCloseButton = false) => (
    <>
      {/* Profile Card Header */}
      <div className="flex items-center gap-3 p-4 border-b border-slate-100">
        {mounted && activeTenant?.logo_url ? (
          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs flex items-center justify-center">
            <img
              src={getImageUrl(activeTenant.logo_url)}
              alt={activeTenant.business_name || "Logo Toko"}
              className="h-full w-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = "none";
              }}
            />
          </div>
        ) : (
          <div
            style={{
              backgroundColor:
                mounted && activeTenant?.store_accent_color
                  ? activeTenant.store_accent_color
                  : "#dc2626",
            }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white font-semibold text-sm shadow-2xs"
          >
            {mounted && activeTenant?.business_name
              ? activeTenant.business_name.charAt(0).toUpperCase()
              : "M"}
          </div>
        )}
        <div className="flex-1 min-w-0" suppressHydrationWarning>
          <div className="text-xs font-semibold text-slate-900 truncate" suppressHydrationWarning>
            {mounted ? (activeTenant?.business_name || "MITRA Resto") : "MITRA Resto"}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <Badge
              variant={hasActiveSub ? "success" : "warning"}
              className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-md"
            >
              {mounted ? subTier : "FREE"}
            </Badge>
            <span className="text-[11px] font-medium text-slate-600 truncate" suppressHydrationWarning>
              {mounted
                ? `${user?.full_name || user?.email || "Kasir"} · ${ROLE_LABELS[userRole] || userRole}`
                : "Kasir"}
            </span>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={async () => {
            await logout();
            router.replace("/login");
          }}
          title="Keluar"
          aria-label="Keluar"
          className="h-9 w-9 shrink-0 text-slate-500 hover:text-red-600"
        >
          <LogOut className="h-4 w-4" />
        </Button>
        {showCloseButton && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setMobileMenuOpen(false)}
            title="Tutup Menu"
            aria-label="Tutup menu navigasi"
            className="h-9 w-9 shrink-0 text-slate-600 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Navigation List */}
      <nav className="flex-1 space-y-5 px-3 py-3 overflow-y-auto scrollbar-none">
        {navSections.map((section) => (
          <div key={section.title} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-medium text-slate-500">
              {section.title}
            </div>
            {section.items.map((link) => {
              const isActive = link.exact
                ? pathname === link.href
                : pathname.startsWith(link.href);
              const Icon = link.icon;
              const linkReqFeature = getRequiredFeatureForPath(link.href);
              const isLinkPlanLocked = Boolean(
                hasActiveSub &&
                  linkReqFeature &&
                  entitlements &&
                  entitlements[linkReqFeature.featureKey] === false
              );

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition-colors ${
                    isActive
                      ? "bg-red-600 font-semibold text-white shadow-xs"
                      : isLinkPlanLocked
                      ? "font-medium text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      : "font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{link.label}</span>
                    {(!hasActiveSub || isLinkPlanLocked) && (
                      <Lock
                        className={`h-3 w-3 shrink-0 ${
                          isActive ? "text-white/90" : "text-amber-500"
                        }`}
                      />
                    )}
                  </div>
                  {link.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums shrink-0 ${
                        isActive ? "bg-white text-red-600" : "bg-red-600 text-white"
                      }`}
                    >
                      {link.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer info: Super Admin shortcut (only for superadmins) & Connection status */}
      <div className="p-3 border-t border-slate-200 bg-slate-50/50 space-y-2">
        {mounted && user?.is_superadmin && (
          <Link
            href="/admin"
            onClick={() => setMobileMenuOpen(false)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-900 bg-slate-900 px-3 py-2 text-[11px] font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-red-400" />
            <span>Panel Super Admin</span>
          </Link>
        )}
        <div className="flex items-center justify-center gap-2 text-[11px] font-medium text-slate-600">
          <span
            className={`h-2 w-2 rounded-full ${
              isOnline ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          <span>{isOnline ? "Online · Tersimpan otomatis" : "Offline · Disimpan di perangkat"}</span>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-100 font-sans selection:bg-red-600 selection:text-white">
      {/* 1. DESKTOP SIDEBAR NAVIGATION (lg+) */}
      <aside className="hidden lg:flex lg:w-60 xl:w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        {renderSidebarContent(false)}
      </aside>

      {/* 1B. TABLET & MOBILE NAVIGATION DRAWER (< lg, including 768x1024) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi POS"
        >
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-dvh w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* 2. MAIN WORKSPACE AREA */}
      <main className="flex flex-1 min-w-0 flex-col overflow-hidden bg-slate-50">
        {/* Top Header Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-5 lg:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden relative inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 active:bg-slate-100 transition-colors shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-4 w-4 text-slate-700" />
              <span>Menu</span>
              {onlineOrderCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold tabular-nums text-white">
                  {onlineOrderCount}
                </span>
              )}
            </button>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
              {getPageTitle()}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mounted && hasActiveSub && isBranchLocked ? (
              <div
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 h-8 text-xs font-semibold text-slate-800"
                title="Akun ini khusus untuk cabang ini"
              >
                <Lock className="h-3 w-3 text-slate-500 shrink-0" />
                <Building2 className="h-3.5 w-3.5 text-red-600 shrink-0" />
                <span className="max-w-[140px] sm:max-w-[190px] truncate">
                  {activeBranch?.name || activeTenant?.assigned_branch_name || "Cabang Terkunci"}
                </span>
              </div>
            ) : mounted && hasActiveSub && branches.length > 0 ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 h-8">
                <Building2 className="h-3.5 w-3.5 text-red-600 shrink-0" />
                <select
                  aria-label="Pilih cabang aktif"
                  value={activeBranch?.id || branches[0]?.id || ""}
                  onChange={(e) => {
                    const selected = branches.find((b) => b.id === e.target.value);
                    if (!selected) return;
                    setActiveBranch({
                      id: selected.id,
                      tenant_id: selected.tenant_id,
                      name: selected.name,
                      code: selected.code,
                      address: selected.address,
                      phone_number: selected.phone_number,
                    });
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none max-w-[140px] sm:max-w-[190px] truncate cursor-pointer"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.code ? ` (${b.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {mounted && hasActiveSub && canOpenKds && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenKdsTv}
                className="h-8 gap-1.5 text-xs font-semibold text-slate-700 hover:text-red-600"
                title="Buka Layar Dapur di TV atau tablet"
              >
                <Tv className="h-3.5 w-3.5 text-red-600" />
                <span className="hidden sm:inline">Layar Dapur</span>
              </Button>
            )}
            <div className="flex lg:hidden items-center gap-1.5 text-[11px] font-medium text-slate-600 shrink-0">
              <span
                className={`h-2 w-2 rounded-full ${
                  isOnline ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className="hidden sm:inline">{isOnline ? "Online" : "Offline"}</span>
            </div>
          </div>
        </header>

        {mounted && user && user.is_email_verified === false && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-900 font-medium">
              <Mail className="h-4 w-4 text-amber-700 shrink-0" />
              <span>
                Email <strong>{user.email}</strong> belum diverifikasi.
              </span>
            </div>
            <Button
              asChild
              size="sm"
              className="h-7 bg-amber-700 hover:bg-amber-800 text-white"
            >
              <Link href={`/verify-email?email=${encodeURIComponent(user.email)}`}>
                Verifikasi Email
              </Link>
            </Button>
          </div>
        )}

        {/* Dynamic Route Content */}
        <div
          className={
            isCashierRoute && !checkingSub && hasActiveSub && routeAllowed
              ? "flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col"
              : "flex-1 min-h-0 min-w-0 overflow-y-auto p-4 sm:p-5 lg:p-6"
          }
        >
          {checkingSub ? (
            <PosRouteSkeleton pathname={pathname} />
          ) : !hasActiveSub || showUpgradeOverlay ? (
            <PosPaywall
              currentTier={subTier}
              onSubscriptionActivated={() => {
                setShowUpgradeOverlay(false);
                checkSubStatus(false);
              }}
            />
          ) : !routeAllowed ? (
            <div className="mx-auto my-12 max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                Khusus Pemilik &amp; Admin
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Kamu sedang masuk sebagai{" "}
                <span className="font-semibold text-slate-900">
                  {ROLE_LABELS[userRole] || userRole}
                </span>
                . Halaman ini cuma bisa dibuka oleh Pemilik atau Admin toko.
              </p>
              <Button asChild size="sm" className="mt-5">
                <Link href={roleHomePath}>Kembali ke Beranda</Link>
              </Button>
            </div>
          ) : isRouteLockedByPlan && requiredFeature ? (
            <div className="mx-auto my-12 max-w-lg rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                <Lock className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                {requiredFeature.label} belum masuk paket {subPlanName}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Toko saat ini pakai paket{" "}
                <span className="font-semibold text-slate-900">{subPlanName}</span>. Upgrade
                paket untuk langsung buka fitur ini dan modul operasional lainnya.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowUpgradeOverlay(true)}
                >
                  Upgrade Paket
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/harga">Bandingkan Paket</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div
              key={
                pathname === "/pos" ? "pos-cashier" : `${pathname}-${activeBranch?.id || "all"}`
              }
              className={
                isCashierRoute ? "flex-1 min-h-0 min-w-0 flex flex-col" : undefined
              }
            >
              {children}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
