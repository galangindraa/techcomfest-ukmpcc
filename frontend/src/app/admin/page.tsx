"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  adminService,
  AdminAiLogItem,
  AdminOverview,
  AdminPaymentItem,
  AdminPlanItem,
  AdminTenantItem,
  AdminUserItem,
  PlanFeatureDefinition,
} from "@/services/admin.service";
import { useAuthStore } from "@/stores/auth.store";
import { extractAuthError } from "@/lib/password-validation";
import { formatDate, formatIDR } from "@/lib/utils";
import { toast } from "sonner";
import {
  ShieldCheck,
  Store,
  Users,
  CreditCard,
  Bot,
  SlidersHorizontal,
  Search,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  KeyRound,
  LogOut,
  Trash2,
  ShieldAlert,
  Activity,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type AdminTab = "overview" | "tenants" | "users" | "payments" | "plans";

export default function SuperAdminPage() {
  const router = useRouter();
  const { user, logout } = useAuthStore();

  const [tab, setTab] = useState<AdminTab>("overview");
  const [forbidden, setForbidden] = useState(false);
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [tenants, setTenants] = useState<AdminTenantItem[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [payments, setPayments] = useState<AdminPaymentItem[]>([]);
  const [aiLogs, setAiLogs] = useState<AdminAiLogItem[]>([]);
  const [plans, setPlans] = useState<AdminPlanItem[]>([]);
  const [featureDefs, setFeatureDefs] = useState<PlanFeatureDefinition[]>([]);

  // Filters
  const [tenantSearch, setTenantSearch] = useState("");
  const [tenantStatusFilter, setTenantStatusFilter] = useState("all");
  const [userSearch, setUserSearch] = useState("");

  // Tenant subscription modal
  const [editingTenant, setEditingTenant] = useState<AdminTenantItem | null>(null);
  const [editPlan, setEditPlan] = useState("pro");
  const [extendDays, setExtendDays] = useState("30");
  const [savingTenant, setSavingTenant] = useState(false);

  // User password reset modal
  const [resetUserTarget, setResetUserTarget] = useState<AdminUserItem | null>(null);
  const [tempPassword, setTempPassword] = useState("");
  const [savingUser, setSavingUser] = useState(false);

  // Add Platform Admin modal (Platform Owner only)
  const [showAddAdminModal, setShowAddAdminModal] = useState(false);
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [newAdminPhone, setNewAdminPhone] = useState("");
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Plan edit modal
  const [editingPlan, setEditingPlan] = useState<AdminPlanItem | null>(null);
  const [planName, setPlanName] = useState("");
  const [planDesc, setPlanDesc] = useState("");
  const [planMonthly, setPlanMonthly] = useState("");
  const [planYearly, setPlanYearly] = useState("");
  const [planMaxBranches, setPlanMaxBranches] = useState("1");
  const [planUnlimitedBranches, setPlanUnlimitedBranches] = useState(false);
  const [planEntitlements, setPlanEntitlements] = useState<Record<string, boolean>>({});
  const [planFeaturesText, setPlanFeaturesText] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, tList, uList, pList, logs, planCatalog] = await Promise.all([
        adminService.getOverview(),
        adminService.listTenants(),
        adminService.listUsers(),
        adminService.listPayments(100),
        adminService.listAiLogs(50),
        adminService.getPlans(),
      ]);
      setOverview(ov);
      setTenants(tList);
      setUsers(uList);
      setPayments(pList);
      setAiLogs(logs);
      setPlans(planCatalog.plans || []);
      setFeatureDefs(planCatalog.feature_definitions || []);
      setForbidden(false);
    } catch (err: any) {
      const code = err?.response?.status;
      if (code === 401) {
        router.replace("/login");
        return;
      }
      if (code === 403) {
        setForbidden(true);
      } else {
        toast.error(extractAuthError(err, "Belum bisa memuat data Super Admin."));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openTenantModal = (t: AdminTenantItem) => {
    setEditingTenant(t);
    setEditPlan(t.subscription_plan === "standard" ? "pro" : t.subscription_plan || "pro");
    setExtendDays("30");
  };

  const handleSaveTenantSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenant) return;
    try {
      setSavingTenant(true);
      const daysNum = parseInt(extendDays, 10);
      await adminService.updateTenant(editingTenant.id, {
        subscription_plan: editPlan,
        extend_days: editPlan !== "free" && !isNaN(daysNum) && daysNum > 0 ? daysNum : undefined,
        clear_subscription: editPlan === "free",
      });
      toast.success(`Paket "${editingTenant.business_name}" sudah diperbarui.`);
      setEditingTenant(null);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa ubah paket toko."));
    } finally {
      setSavingTenant(false);
    }
  };

  const handleToggleTenantActive = async (t: AdminTenantItem) => {
    const nextState = !t.is_active;
    if (
      !nextState &&
      !confirm(`Suspend toko "${t.business_name}"? Pemilik dan kasir nggak bakal bisa akses sementara.`)
    ) {
      return;
    }
    try {
      await adminService.updateTenant(t.id, { is_active: nextState });
      toast.success(
        nextState
          ? `Toko "${t.business_name}" diaktifkan kembali.`
          : `Toko "${t.business_name}" disuspend.`
      );
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa ubah status toko."));
    }
  };

  const handleDeleteTenant = async (t: AdminTenantItem) => {
    const typed = prompt(
      `Perhatian: Menghapus toko "${t.business_name}" akan menghapus semua datanya permanen.\nKetik persis "${t.business_name}" untuk lanjut:`
    );
    if (typed !== t.business_name) {
      if (typed !== null) toast.error("Nama toko nggak cocok. Batal dihapus.");
      return;
    }
    try {
      await adminService.deleteTenant(t.id);
      toast.success(`Toko "${t.business_name}" sudah dihapus.`);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa hapus toko."));
    }
  };

  const handleQuickUserAction = async (
    u: AdminUserItem,
    payload: {
      is_active?: boolean;
      is_email_verified?: boolean;
      is_superadmin?: boolean;
      force_logout?: boolean;
    },
    successMsg: string
  ) => {
    try {
      await adminService.updateUser(u.id, payload);
      toast.success(successMsg);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa ubah data pengguna."));
    }
  };

  const handleCreatePlatformAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminName.trim() || !newAdminEmail.trim()) {
      toast.error("Nama dan email wajib diisi.");
      return;
    }
    try {
      setCreatingAdmin(true);
      const res = await adminService.createPlatformAdmin({
        name: newAdminName.trim(),
        email: newAdminEmail.trim(),
        password: newAdminPassword.trim() || undefined,
        phone_number: newAdminPhone.trim() || undefined,
      });
      toast.success(res?.message || "Admin Platform sudah ditambahkan.");
      setShowAddAdminModal(false);
      setNewAdminName("");
      setNewAdminEmail("");
      setNewAdminPassword("");
      setNewAdminPhone("");
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa tambah Admin Platform."));
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUserTarget || tempPassword.trim().length < 6) {
      toast.error("Password baru minimal 6 karakter.");
      return;
    }
    try {
      setSavingUser(true);
      await adminService.updateUser(resetUserTarget.id, {
        new_password: tempPassword.trim(),
      });
      toast.success(`Password "${resetUserTarget.email}" sudah direset dan sesi lama dikeluarkan.`);
      setResetUserTarget(null);
      setTempPassword("");
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa reset password."));
    } finally {
      setSavingUser(false);
    }
  };

  const openPlanEditor = (p: AdminPlanItem) => {
    setEditingPlan(p);
    setPlanName(p.name);
    setPlanDesc(p.description);
    setPlanMonthly(String(p.prices?.["1"] ?? 0));
    setPlanYearly(String(p.prices?.["12"] ?? 0));
    setPlanUnlimitedBranches(p.max_branches === null || p.max_branches === undefined);
    setPlanMaxBranches(String(p.max_branches ?? 1));
    setPlanEntitlements({ ...(p.entitlements || {}) });
    setPlanFeaturesText((p.features || []).join("\n"));
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    try {
      setSavingPlan(true);
      await adminService.updatePlan(editingPlan.id, {
        name: planName.trim(),
        description: planDesc.trim(),
        monthly_price: Number(planMonthly) || 0,
        yearly_price: Number(planYearly) || 0,
        unlimited_branches: planUnlimitedBranches,
        max_branches: planUnlimitedBranches ? null : Math.max(1, Number(planMaxBranches) || 1),
        entitlements: planEntitlements,
        features: planFeaturesText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      });
      toast.success(`Paket "${planName.trim()}" tersimpan dan langsung aktif.`);
      setEditingPlan(null);
      await loadAll();
    } catch (err: any) {
      toast.error(extractAuthError(err, "Belum bisa simpan perubahan paket."));
    } finally {
      setSavingPlan(false);
    }
  };

  if (forbidden) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <Card className="max-w-md w-full border-slate-200">
          <CardContent className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-slate-900">
                Akses Khusus Super Admin
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Akun <strong>{user?.email || "kamu"}</strong> belum terdaftar sebagai Super Admin platform MITRA.
                Kalau ini akun pemilik platform, tambahkan email ini ke variabel{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                  SUPER_ADMIN_EMAILS
                </code>{" "}
                di <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">backend/.env</code> lalu restart backend.
              </p>
            </div>
            <Button asChild size="sm" className="w-full">
              <Link href="/pos">
                <ArrowLeft className="h-4 w-4" />
                <span>Kembali ke Kasir POS</span>
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const filteredTenants = tenants.filter((t) => {
    if (tenantStatusFilter === "paid" && !(t.is_active && t.has_active_subscription)) return false;
    if (tenantStatusFilter === "free" && !(t.is_active && !t.has_active_subscription)) return false;
    if (tenantStatusFilter === "suspended" && t.is_active) return false;
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return true;
    return `${t.business_name} ${t.owner_name} ${t.owner_email} ${t.subscription_plan}`
      .toLowerCase()
      .includes(q);
  });

  const viewerIsOwner = Boolean(
    user?.is_platform_owner ||
      users.some(
        (u) =>
          u.email.toLowerCase() === (user?.email || "").toLowerCase() &&
          u.is_platform_owner
      )
  );

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return `${u.name} ${u.email} ${u.phone_number || ""} ${u.tenant_names.join(" ")}`
      .toLowerCase()
      .includes(q);
  });

  const tabs: { id: AdminTab; label: string; icon: any }[] = [
    { id: "overview", label: "Ringkasan & Sistem", icon: Activity },
    { id: "tenants", label: `Semua Toko (${tenants.length})`, icon: Store },
    { id: "users", label: `Pengguna (${users.length})`, icon: Users },
    { id: "payments", label: "Langganan & Log AI", icon: CreditCard },
    { id: "plans", label: "Harga Paket", icon: SlidersHorizontal },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5 text-red-500" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-slate-900 truncate">
                MITRA Super Admin
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                Kelola toko, pengguna, langganan, dan status sistem
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" asChild className="h-8 text-xs">
              <Link href="/pos">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Ke Kasir POS</span>
              </Link>
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={loadAll}
              title="Muat ulang data"
              aria-label="Muat ulang data"
              className="h-8 w-8"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-red-600" : ""}`} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={async () => {
                await logout();
                router.replace("/login");
              }}
              title="Keluar"
              aria-label="Keluar"
              className="h-8 w-8 text-slate-500 hover:text-red-600"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6 flex items-center gap-1 overflow-x-auto scrollbar-none border-t border-slate-100">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-semibold tabular-nums transition-colors ${
                  active
                    ? "border-red-600 text-red-600"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6">
        {/* TAB 1: OVERVIEW & SYSTEM HEALTH */}
        {tab === "overview" && (
          <div className="space-y-6">
            {loading || !overview ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Card key={i}>
                    <CardContent className="p-4 space-y-2">
                      <Skeleton className="h-4 w-24" />
                      <Skeleton className="h-8 w-20" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Card>
                    <CardContent className="p-4">
                      <div className="text-xs font-semibold text-slate-600">Total Toko (Tenant)</div>
                      <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                        {overview.kpis.total_tenants}
                      </div>
                      <div className="mt-1 text-[11px] tabular-nums text-slate-500">
                        {overview.kpis.paid_tenants} berbayar · {overview.kpis.free_tenants} gratis ·{" "}
                        {overview.kpis.suspended_tenants} suspend
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <div className="text-xs font-semibold text-slate-600">Pendapatan Langganan</div>
                      <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
                        {formatIDR(overview.kpis.subscription_revenue)}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        Pembayaran langganan lunas
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <div className="text-xs font-semibold text-slate-600">Total Pengguna</div>
                      <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                        {overview.kpis.total_users}
                      </div>
                      <div className="mt-1 text-[11px] tabular-nums text-slate-500">
                        {overview.kpis.verified_users} terverifikasi · {overview.kpis.active_users} aktif
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <div className="text-xs font-semibold text-slate-600">Volume Transaksi Toko (GMV)</div>
                      <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
                        {formatIDR(overview.kpis.total_gmv)}
                      </div>
                      <div className="mt-1 text-[11px] tabular-nums text-slate-500">
                        {overview.kpis.total_orders} pesanan tercatat
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Integrations & System Health */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-semibold text-slate-900">
                        Adopsi Integrasi Toko
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                        <span className="text-slate-700 font-medium">Midtrans Merchant Terhubung</span>
                        <Badge variant="success" className="tabular-nums">{overview.kpis.connected_midtrans} toko</Badge>
                      </div>
                      <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                        <span className="text-slate-700 font-medium">WhatsApp (WAHA) Terhubung</span>
                        <Badge variant="success" className="tabular-nums">{overview.kpis.connected_whatsapp} toko</Badge>
                      </div>
                      <div className="flex items-center justify-between py-1.5">
                        <span className="text-slate-700 font-medium">Biteship Pengantaran Aktif</span>
                        <Badge variant="success" className="tabular-nums">{overview.kpis.connected_biteship} toko</Badge>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-semibold text-slate-900">
                        Kesehatan Infrastruktur ({overview.system_health.app_env.toUpperCase()})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 gap-2 text-xs">
                      {[
                        { label: "Database MySQL", ok: overview.system_health.database },
                        { label: "Redis Cache & RL", ok: overview.system_health.redis },
                        { label: "Google Gemini AI", ok: overview.system_health.gemini_configured },
                        {
                          label: `Midtrans (${overview.system_health.midtrans_platform_env})`,
                          ok: overview.system_health.midtrans_platform_configured,
                        },
                        { label: "SMTP Email", ok: overview.system_health.smtp_configured },
                        { label: "Fivemanage CDN", ok: overview.system_health.fivemanage_configured },
                        { label: "Google OAuth", ok: overview.system_health.google_oauth_configured },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
                        >
                          <span className="font-medium text-slate-700 truncate">{item.label}</span>
                          {item.ok ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          ) : (
                            <XCircle className="h-4 w-4 text-amber-500 shrink-0" />
                          )}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: TENANTS */}
        {tab === "tenants" && (
          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: "Semua" },
                  { id: "paid", label: "Berbayar" },
                  { id: "free", label: "Gratis" },
                  { id: "suspended", label: "Suspend" },
                ].map((f) => (
                  <Button
                    key={f.id}
                    type="button"
                    size="sm"
                    variant={tenantStatusFilter === f.id ? "default" : "outline"}
                    onClick={() => setTenantStatusFilter(f.id)}
                    className="h-8 text-xs"
                  >
                    {f.label}
                  </Button>
                ))}
              </div>
              <div className="relative sm:w-64">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                <Input
                  type="text"
                  placeholder="Cari nama toko / pemilik..."
                  value={tenantSearch}
                  onChange={(e) => setTenantSearch(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Toko &amp; Pemilik</TableHead>
                    <TableHead>Paket &amp; Masa Aktif</TableHead>
                    <TableHead>Integrasi</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-xs">
                  {filteredTenants.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-slate-500">
                        Nggak ada toko yang cocok dengan filter ini.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredTenants.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell>
                          <div className="font-bold text-slate-900">{t.business_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {t.owner_name} · {t.owner_email}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={t.has_active_subscription ? "success" : "secondary"}
                              className="uppercase text-[10px]"
                            >
                              {t.subscription_plan}
                            </Badge>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {t.subscription_expires_at
                              ? `s/d ${formatDate(t.subscription_expires_at)}`
                              : "Belum berlangganan"}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            <Badge variant={t.midtrans_connected ? "success" : "secondary"} className="text-[9px]">
                              Midtrans
                            </Badge>
                            <Badge variant={t.whatsapp_connected ? "success" : "secondary"} className="text-[9px]">
                              WA
                            </Badge>
                            <Badge variant={t.biteship_enabled ? "success" : "secondary"} className="text-[9px]">
                              Biteship
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-[11px] tabular-nums text-slate-600 whitespace-nowrap">
                          {t.products_count} menu · {t.members_count} staf · {t.branches_count} cabang · {t.orders_count} order
                        </TableCell>
                        <TableCell>
                          <Badge variant={t.is_active ? "success" : "destructive"} className="text-[10px]">
                            {t.is_active ? "Aktif" : "Suspend"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap space-x-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openTenantModal(t)}
                            className="h-7 text-[11px]"
                          >
                            Atur Paket
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleTenantActive(t)}
                            className={`h-7 text-[11px] ${
                              t.is_active
                                ? "border-amber-300 text-amber-800 hover:bg-amber-50"
                                : "border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                            }`}
                          >
                            {t.is_active ? "Suspend" : "Aktifkan"}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDeleteTenant(t)}
                            title="Hapus toko"
                            className="h-7 w-7 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        {/* TAB 3: USERS */}
        {tab === "users" && (
          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Semua Akun Pengguna &amp; Admin Platform
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Pemilik Platform (.env) bisa tambah atau cabut akses Admin Platform lain langsung dari sini.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative sm:w-64">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                  <Input
                    type="text"
                    placeholder="Cari nama, email, toko..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                {viewerIsOwner && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowAddAdminModal(true)}
                    className="h-8 text-xs gap-1.5"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Tambah Admin Platform</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Pengguna</TableHead>
                    <TableHead>Toko Terhubung</TableHead>
                    <TableHead>Status Akun</TableHead>
                    <TableHead className="text-right">Bantuan &amp; Kontrol</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-xs">
                  {filteredUsers.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">{u.name}</span>
                          {u.is_platform_owner ? (
                            <Badge variant="default" className="text-[9px] bg-slate-900 text-amber-300">
                              Pemilik Platform
                            </Badge>
                          ) : u.is_superadmin ? (
                            <Badge variant="default" className="text-[9px] bg-red-600 text-white">
                              Admin Platform
                            </Badge>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </TableCell>
                      <TableCell className="text-[11px] text-slate-600 max-w-xs truncate">
                        {u.tenant_names.length > 0 ? u.tenant_names.join(", ") : "Belum punya toko"}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant={u.is_active ? "success" : "destructive"} className="text-[10px]">
                            {u.is_active ? "Aktif" : "Nonaktif"}
                          </Badge>
                          <Badge variant={u.is_email_verified ? "secondary" : "warning"} className="text-[10px]">
                            {u.is_email_verified ? "Terverifikasi" : "Belum Verifikasi"}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap space-x-1.5">
                        {viewerIsOwner && !u.is_platform_owner && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleQuickUserAction(
                                u,
                                { is_superadmin: !u.is_superadmin },
                                u.is_superadmin
                                  ? `Akses Admin Platform untuk ${u.email} dicabut.`
                                  : `${u.email} sekarang jadi Admin Platform.`
                              )
                            }
                            className={`h-7 text-[11px] ${
                              u.is_superadmin
                                ? "border-amber-300 text-amber-800 hover:bg-amber-50"
                                : "border-slate-300 text-slate-800 hover:bg-slate-100"
                            }`}
                          >
                            <ShieldCheck className="h-3 w-3" />
                            <span>{u.is_superadmin ? "Cabut Admin" : "Jadikan Admin"}</span>
                          </Button>
                        )}
                        {!u.is_email_verified && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleQuickUserAction(
                                u,
                                { is_email_verified: true },
                                `Email ${u.email} sudah diverifikasi manual.`
                              )
                            }
                            className="h-7 text-[11px]"
                          >
                            Verifikasi Email
                          </Button>
                        )}
                        {(!u.is_platform_owner || viewerIsOwner) && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setResetUserTarget(u);
                                setTempPassword("");
                              }}
                              className="h-7 text-[11px]"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>Reset Password</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleQuickUserAction(
                                  u,
                                  { force_logout: true },
                                  `Semua sesi login ${u.email} sudah dikeluarkan.`
                                )
                              }
                              className="h-7 text-[11px]"
                            >
                              Paksa Logout
                            </Button>
                          </>
                        )}
                        {!u.is_platform_owner && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleQuickUserAction(
                                u,
                                { is_active: !u.is_active },
                                u.is_active
                                  ? `Akun ${u.email} dinonaktifkan.`
                                  : `Akun ${u.email} diaktifkan kembali.`
                              )
                            }
                            className="h-7 text-[11px] text-red-600 border-red-200 hover:bg-red-50"
                          >
                            {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        {/* TAB 4: PAYMENTS & AI LOGS */}
        {tab === "payments" && (
          <div className="space-y-6">
            <Card className="overflow-hidden">
              <CardHeader className="pb-3 border-b border-slate-100">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-red-600" />
                  <span>Riwayat Pembayaran Langganan Platform</span>
                </CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Waktu (WIB)</TableHead>
                      <TableHead>Toko</TableHead>
                      <TableHead>Paket / Ref</TableHead>
                      <TableHead>Nominal</TableHead>
                      <TableHead>Metode</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {payments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-8 text-center text-slate-500">
                          Belum ada pembayaran langganan.
                        </TableCell>
                      </TableRow>
                    ) : (
                      payments.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDate(p.created_at)}
                          </TableCell>
                          <TableCell className="font-semibold text-slate-900">{p.business_name}</TableCell>
                          <TableCell className="font-mono text-[11px] text-slate-600">
                            {p.reference}
                          </TableCell>
                          <TableCell className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatIDR(p.amount)}
                          </TableCell>
                          <TableCell className="uppercase text-[11px] text-slate-600">
                            {p.payment_method} ({p.environment})
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                p.status === "SUCCESS"
                                  ? "success"
                                  : p.status === "PENDING"
                                  ? "warning"
                                  : "secondary"
                              }
                              className="text-[10px]"
                            >
                              {p.status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader className="pb-3 border-b border-slate-100">
                <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Bot className="h-4 w-4 text-red-600" />
                  <span>50 Log Aktivitas AI Terbaru Lintas Toko</span>
                </CardTitle>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Waktu (WIB)</TableHead>
                      <TableHead>Toko</TableHead>
                      <TableHead>Agent &amp; Intent</TableHead>
                      <TableHead>Pesan Masuk</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {aiLogs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8 text-center text-slate-500">
                          Belum ada log aktivitas AI.
                        </TableCell>
                      </TableRow>
                    ) : (
                      aiLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDate(log.created_at)}
                          </TableCell>
                          <TableCell className="font-bold text-slate-900 whitespace-nowrap">
                            {log.business_name}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="font-mono text-[11px] text-slate-800">{log.agent_name}</div>
                            <div className="text-[10px] text-slate-500">{log.intent}</div>
                          </TableCell>
                          <TableCell className="max-w-md truncate text-slate-600">
                            {log.input_summary}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={log.execution_status === "success" ? "success" : "destructive"}
                              className="text-[10px]"
                            >
                              {log.execution_status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </div>
        )}

        {/* TAB 5: PLANS */}
        {tab === "plans" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Pengaturan Paket Live:</strong> Perubahan harga, batas cabang, dan akses fitur di sini langsung tersimpan ke database dan langsung berlaku untuk semua toko tanpa perlu deploy ulang.
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {plans.map((p) => (
                <Card key={p.id} className="flex flex-col justify-between">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">{p.name}</h3>
                        <span className="text-[10px] font-mono uppercase text-slate-500">{p.id}</span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openPlanEditor(p)}
                        className="h-7 text-[11px]"
                      >
                        Atur Paket
                      </Button>
                    </div>
                    <p className="text-xs text-slate-600">{p.description}</p>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Bulanan</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatIDR(p.prices?.["1"] ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Tahunan</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatIDR(p.prices?.["12"] ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-1 mt-1">
                        <span className="text-slate-600">Batas Cabang</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {p.max_branches === null || p.max_branches === undefined
                            ? "Tanpa Batas"
                            : `Maks ${p.max_branches} Cabang`}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-medium tabular-nums text-slate-600">
                        Modul Aktif ({Object.values(p.entitlements || {}).filter(Boolean).length}/{featureDefs.length || 8})
                      </div>
                      <div className="space-y-1">
                        {featureDefs.map((feat) => {
                          const enabled = Boolean(p.entitlements?.[feat.key]);
                          return (
                            <div
                              key={feat.key}
                              className={`flex items-center gap-1.5 text-[11px] ${
                                enabled ? "text-slate-800 font-medium" : "text-slate-400 line-through"
                              }`}
                            >
                              {enabled ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                              )}
                              <span className="truncate">{feat.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* MODAL: ATUR PAKET TOKO */}
      <Dialog open={Boolean(editingTenant)} onOpenChange={(o) => !o && setEditingTenant(null)}>
        {editingTenant && (
          <DialogContent onClose={() => setEditingTenant(null)} className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                Atur Paket: {editingTenant.business_name}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSaveTenantSubscription} className="space-y-4">
              <div>
                <Label htmlFor="admin-plan-select">Pilih Paket Langganan</Label>
                <select
                  id="admin-plan-select"
                  value={editPlan}
                  onChange={(e) => setEditPlan(e.target.value)}
                  className="mt-1 flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
                >
                  <option value="free">Gratis (Nonaktifkan Langganan)</option>
                  <option value="starter">Starter (1 Cabang)</option>
                  <option value="pro">Pro Business (Maks 3 Cabang)</option>
                  <option value="growth">Growth (Maks 5 Cabang)</option>
                  <option value="enterprise">Enterprise Scale (Tanpa Batas)</option>
                </select>
              </div>
              {editPlan !== "free" && (
                <div>
                  <Label htmlFor="admin-extend-days">Tambah Masa Aktif (Hari)</Label>
                  <Input
                    id="admin-extend-days"
                    type="number"
                    min={1}
                    max={3650}
                    value={extendDays}
                    onChange={(e) => setExtendDays(e.target.value)}
                    className="mt-1"
                  />
                  <div className="mt-1.5 flex gap-1.5">
                    {[14, 30, 90, 365].map((d) => (
                      <Button
                        key={d}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setExtendDays(String(d))}
                        className="h-7 text-[11px]"
                      >
                        +{d} hari
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              <DialogFooter className="border-t border-slate-100 pt-3">
                <Button type="button" variant="outline" onClick={() => setEditingTenant(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={savingTenant}>
                  {savingTenant ? "Menyimpan..." : "Simpan Paket"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      {/* MODAL: TAMBAH ADMIN PLATFORM (PEMILIK PLATFORM ONLY) */}
      <Dialog open={showAddAdminModal} onOpenChange={(o) => !o && setShowAddAdminModal(false)}>
        <DialogContent onClose={() => setShowAddAdminModal(false)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Tambah Admin Platform Baru
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreatePlatformAdmin} className="space-y-3.5">
            <p className="text-xs text-slate-600 leading-relaxed">
              Buat akun Admin Platform baru atau masukkan email pengguna yang sudah terdaftar buat
              langsung dijadikan Admin Platform (bisa buka <code>/admin</code>).
            </p>
            <div>
              <Label htmlFor="new-admin-name">Nama Lengkap</Label>
              <Input
                id="new-admin-name"
                required
                placeholder="misal: Budi Operasional"
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="new-admin-email">Email Admin</Label>
              <Input
                id="new-admin-email"
                type="email"
                required
                placeholder="admin2@mitra.id"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="new-admin-password">
                Password Awal (wajib untuk akun baru, opsional kalau email sudah ada)
              </Label>
              <Input
                id="new-admin-password"
                type="text"
                minLength={6}
                placeholder="Minimal 6 karakter"
                value={newAdminPassword}
                onChange={(e) => setNewAdminPassword(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="new-admin-phone">No. HP / WhatsApp (opsional)</Label>
              <Input
                id="new-admin-phone"
                type="text"
                placeholder="08xxxxxxxxxx"
                value={newAdminPhone}
                onChange={(e) => setNewAdminPhone(e.target.value)}
                className="mt-1"
              />
            </div>
            <DialogFooter className="border-t border-slate-100 pt-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAddAdminModal(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={creatingAdmin}>
                {creatingAdmin ? "Menyimpan..." : "Simpan Admin Platform"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: RESET SANDI PENGGUNA */}
      <Dialog open={Boolean(resetUserTarget)} onOpenChange={(o) => !o && setResetUserTarget(null)}>
        {resetUserTarget && (
          <DialogContent onClose={() => setResetUserTarget(null)} className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                Reset Password: {resetUserTarget.name}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleResetUserPassword} className="space-y-4">
              <div>
                <Label htmlFor="admin-temp-pwd">Password Baru (min. 6 karakter)</Label>
                <Input
                  id="admin-temp-pwd"
                  type="text"
                  required
                  minLength={6}
                  placeholder="misal: MitraBaru2026"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="mt-1"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Semua sesi login lama akun ini bakal otomatis keluar.
                </p>
              </div>
              <DialogFooter className="border-t border-slate-100 pt-3">
                <Button type="button" variant="outline" onClick={() => setResetUserTarget(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={savingUser}>
                  {savingUser ? "Menyimpan..." : "Reset Password"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>

      {/* MODAL: EDIT HARGA & FITUR PAKET */}
      <Dialog open={Boolean(editingPlan)} onOpenChange={(o) => !o && setEditingPlan(null)}>
        {editingPlan && (
          <DialogContent
            onClose={() => setEditingPlan(null)}
            className="max-w-xl max-h-[90vh] overflow-y-auto"
          >
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                Atur Paket &amp; Fitur Live: {editingPlan.name}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSavePlan} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="edit-plan-name">Nama Paket</Label>
                  <Input
                    id="edit-plan-name"
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    required
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="edit-plan-branches">Batas Cabang Usaha</Label>
                  <div className="mt-1 flex items-center gap-2">
                    <Input
                      id="edit-plan-branches"
                      type="number"
                      min={1}
                      max={9999}
                      disabled={planUnlimitedBranches}
                      value={planMaxBranches}
                      onChange={(e) => setPlanMaxBranches(e.target.value)}
                      className="w-24"
                    />
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={planUnlimitedBranches}
                        onChange={(e) => setPlanUnlimitedBranches(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 accent-red-600"
                      />
                      <span>Tanpa Batas</span>
                    </label>
                  </div>
                </div>
              </div>

              <div>
                <Label htmlFor="edit-plan-desc">Deskripsi Singkat</Label>
                <Input
                  id="edit-plan-desc"
                  value={planDesc}
                  onChange={(e) => setPlanDesc(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="edit-plan-monthly">Harga Bulanan (Rp)</Label>
                  <Input
                    id="edit-plan-monthly"
                    type="number"
                    min={0}
                    value={planMonthly}
                    onChange={(e) => setPlanMonthly(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="edit-plan-yearly">Harga Tahunan (Rp)</Label>
                  <Input
                    id="edit-plan-yearly"
                    type="number"
                    min={0}
                    value={planYearly}
                    onChange={(e) => setPlanYearly(e.target.value)}
                    className="mt-1"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-slate-900">
                    Saklar Akses Modul (Langsung Aktif / Terkunci di Sistem)
                  </Label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {Object.values(planEntitlements).filter(Boolean).length}/{featureDefs.length} aktif
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/50">
                  {featureDefs.map((feat) => {
                    const checked = Boolean(planEntitlements[feat.key]);
                    return (
                      <div
                        key={feat.key}
                        className="flex items-center justify-between gap-3 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900">{feat.label}</div>
                          <div className="text-[11px] text-slate-500 leading-snug">
                            {feat.description}
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          aria-label={feat.label}
                          onClick={() =>
                            setPlanEntitlements((prev) => ({
                              ...prev,
                              [feat.key]: !prev[feat.key],
                            }))
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                            checked ? "bg-emerald-600" : "bg-slate-300"
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                              checked ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <Label htmlFor="edit-plan-features">
                  Poin Tampilan Kartu Harga (1 baris per poin)
                </Label>
                <textarea
                  id="edit-plan-features"
                  rows={4}
                  value={planFeaturesText}
                  onChange={(e) => setPlanFeaturesText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-900 focus:border-red-500 focus:outline-none"
                />
              </div>

              <DialogFooter className="border-t border-slate-100 pt-3">
                <Button type="button" variant="outline" onClick={() => setEditingPlan(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={savingPlan}>
                  {savingPlan ? "Menyimpan..." : "Simpan & Terapkan"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
