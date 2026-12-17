"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuthStore } from "@/stores/auth.store";
import {
  businessService,
  RealMember,
  StaffInvitation,
} from "@/services/business.service";
import { branchService, RealBranch } from "@/services/branch.service";
import { exportToExcel } from "@/lib/excel-export";
import { extractAuthError } from "@/lib/password-validation";
import { formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { toast } from "sonner";
import {
  Users,
  MailPlus,
  Download,
  Trash2,
  ShieldCheck,
  UserCheck,
  Info,
  Building2,
  Mail,
  Clock,
  Copy,
  Check,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";

const ROLE_META: Record<
  string,
  {
    label: string;
    badgeVariant: "default" | "secondary" | "success" | "warning";
    desc: string;
  }
> = {
  OWNER: {
    label: "Pemilik Toko",
    badgeVariant: "default",
    desc: "Akses penuh ke kasir, laporan, keuangan, dan pengaturan toko",
  },
  ADMIN: {
    label: "Admin / Manajer",
    badgeVariant: "warning",
    desc: "Bisa atur kasir, menu, stok, keuangan, dan akun karyawan",
  },
  CASHIER: {
    label: "Kasir",
    badgeVariant: "success",
    desc: "Bisa buka kasir, proses pesanan online, meja QR, dan absen",
  },
  STAFF: {
    label: "Staf / Dapur / Barista",
    badgeVariant: "secondary",
    desc: "Bisa pantau pesanan masuk, cek stok bahan, dan absen",
  },
};

const ASSIGNABLE_ROLES = [
  { value: "CASHIER", label: "Kasir" },
  { value: "STAFF", label: "Staf / Dapur / Barista" },
  { value: "ADMIN", label: "Admin / Manajer" },
];

export default function PosUsersPage() {
  const { user, activeTenant } = useAuthStore();

  const [websiteUsers, setWebsiteUsers] = useState<RealMember[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitation[]>([]);
  const [branches, setBranches] = useState<RealBranch[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserRole, setNewUserRole] = useState("CASHIER");
  const [newUserBranchId, setNewUserBranchId] = useState("");
  const [sendingInvite, setSendingInvite] = useState(false);
  const [sentInviteResult, setSentInviteResult] = useState<StaffInvitation | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [busyInvitationId, setBusyInvitationId] = useState<string | null>(null);

  const tenantId = activeTenant?.id || user?.tenant_id;

  const loadTeamData = useCallback(
    async (silent = false) => {
      if (!tenantId) return;
      try {
        if (!silent) setUsersLoading(true);
        const [members, inviteList, branchList] = await Promise.all([
          businessService.listMembers(tenantId),
          businessService.listInvitations(tenantId).catch(() => []),
          branchService.listBranches().catch(() => []),
        ]);
        setWebsiteUsers(members);
        setInvitations(inviteList);
        setBranches(branchList.filter((b) => b.is_active));
      } catch {
        if (user) {
          setWebsiteUsers([
            {
              id: user.id || "1",
              user_id: user.id,
              email: user.email || "-",
              full_name: user.full_name || "Pemilik Toko",
              role: user.role || "OWNER",
            },
          ]);
        }
      } finally {
        if (!silent) setUsersLoading(false);
      }
    },
    [tenantId, user]
  );

  useEffect(() => {
    loadTeamData();
  }, [loadTeamData]);

  useEffect(() => {
    const onFocus = () => {
      loadTeamData(true);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadTeamData]);

  const resetModal = () => {
    setNewUserName("");
    setNewUserEmail("");
    setNewUserRole("CASHIER");
    setNewUserBranchId("");
    setSentInviteResult(null);
    setCopiedLink(false);
  };

  const handleCopyInviteUrl = async (url?: string | null) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast.success("Tautan undangan berhasil disalin");
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast.error("Gagal menyalin tautan");
    }
  };

  const handleSendInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    const cleanedEmail = newUserEmail.trim().toLowerCase();
    if (!cleanedEmail) {
      return toast.error("Isi alamat email karyawan dulu ya");
    }
    if (newUserName.trim() && newUserName.trim().length < 2) {
      return toast.error("Nama lengkap minimal 2 karakter");
    }

    try {
      setSendingInvite(true);
      const created = await businessService.createInvitation(tenantId, {
        email: cleanedEmail,
        full_name: newUserName.trim() || null,
        role: newUserRole,
        branch_id: newUserBranchId || null,
      });
      setSentInviteResult(created);
      if (created.email_sent) {
        toast.success(`Tautan undangan dikirim ke ${created.email}`);
      } else {
        toast.success(
          `Undangan dibuat untuk ${created.email}. Kamu juga bisa salin tautannya langsung`
        );
      }
      await loadTeamData(true);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal mengirim undangan karyawan"));
    } finally {
      setSendingInvite(false);
    }
  };

  const handleResendInvitation = async (inv: StaffInvitation) => {
    if (!tenantId) return;
    try {
      setBusyInvitationId(inv.id);
      const updated = await businessService.resendInvitation(tenantId, inv.id);
      if (updated.email_sent) {
        toast.success(`Undangan dikirim ulang ke ${updated.email}`);
      } else {
        toast.success(`Tautan undangan baru dibuat untuk ${updated.email}`);
      }
      setSentInviteResult(updated);
      setInviteModalOpen(true);
      await loadTeamData(true);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal mengirim ulang undangan"));
    } finally {
      setBusyInvitationId(null);
    }
  };

  const handleRevokeInvitation = async (inv: StaffInvitation) => {
    if (!tenantId) return;
    if (!confirm(`Batalkan undangan untuk ${inv.email}?`)) return;
    try {
      setBusyInvitationId(inv.id);
      await businessService.revokeInvitation(tenantId, inv.id);
      toast.success(`Undangan untuk ${inv.email} dibatalkan`);
      await loadTeamData(true);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal membatalkan undangan"));
    } finally {
      setBusyInvitationId(null);
    }
  };

  const handleChangeRole = async (member: RealMember, nextRole: string) => {
    if (!tenantId || member.role === nextRole) return;
    try {
      setUpdatingMemberId(member.id);
      await businessService.updateMember(tenantId, member.id, { role: nextRole });
      toast.success(
        `Jabatan ${member.full_name} diganti ke ${ROLE_META[nextRole]?.label || nextRole}`
      );
      await loadTeamData(true);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal ganti jabatan karyawan"));
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleChangeBranch = async (member: RealMember, nextBranchId: string) => {
    if (!tenantId || (member.branch_id || "") === nextBranchId) return;
    try {
      setUpdatingMemberId(member.id);
      await businessService.updateMember(tenantId, member.id, {
        branch_id: nextBranchId || null,
      });
      const bLabel =
        branches.find((b) => b.id === nextBranchId)?.name || "Semua Cabang";
      toast.success(`Cabang ${member.full_name} dipindah ke ${bLabel}`);
      await loadTeamData(true);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal ganti cabang karyawan"));
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleRemoveMember = async (memberId: string, name: string) => {
    if (!tenantId) return;
    if (!confirm(`Hapus akses ${name} dari toko ini?`)) return;

    try {
      await businessService.removeMember(tenantId, memberId);
      toast.success(`Akses ${name} dihapus`);
      await loadTeamData(true);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal menghapus akun karyawan"));
    }
  };

  const handleExportMembersExcel = () => {
    try {
      const data = websiteUsers.map((u, idx) => ({
        No: idx + 1,
        "Nama Lengkap": u.full_name,
        Email: u.email,
        Jabatan: ROLE_META[u.role]?.label || u.role,
        Cabang: u.branch_name || "Semua Cabang",
        "Terdaftar Sejak": u.created_at ? formatDate(u.created_at) : "-",
      }));
      exportToExcel(data, `Daftar_Karyawan_${Date.now()}`, "Karyawan");
      toast.success("File Excel karyawan diunduh");
    } catch (err: any) {
      toast.error(err.message || "Gagal mengunduh Excel");
    }
  };

  const totalMembers = websiteUsers.length;
  const staffCount = websiteUsers.filter((m) =>
    ["CASHIER", "STAFF"].includes(m.role)
  ).length;
  const managerCount = websiteUsers.filter((m) =>
    ["OWNER", "ADMIN"].includes(m.role)
  ).length;
  const pendingCount = invitations.filter((i) => i.status === "PENDING").length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-6 w-6 text-red-600" />
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Akun Karyawan
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Undang kasir, staf dapur/barista, atau admin lewat tautan ke email mereka. Begitu selesai buat akun, karyawan otomatis masuk ke daftar ini
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadTeamData(false)}
            disabled={usersLoading}
          >
            <RefreshCw className={`h-3.5 w-3.5 text-slate-600 ${usersLoading ? "animate-spin" : ""}`} />
            <span>Segarkan</span>
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportMembersExcel}>
            <Download className="h-3.5 w-3.5 text-slate-600" />
            <span>Unduh Excel</span>
          </Button>
          <Button
            size="sm"
            onClick={() => {
              resetModal();
              setInviteModalOpen(true);
            }}
          >
            <MailPlus className="h-3.5 w-3.5" />
            <span>Undang Karyawan</span>
          </Button>
        </div>
      </div>

      {/* Cara Kerja Singkat */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-start gap-3">
        <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 leading-relaxed">
          <span className="font-semibold text-slate-900">Cara undang karyawan:</span>{" "}
          1) Klik <strong>Undang Karyawan</strong> dan masukkan alamat Gmail target beserta jabatan serta cabang.{" "}
          2) Sistem otomatis mengirim tautan pendaftaran ke inbox Gmail karyawan.{" "}
          3) Karyawan buka tautan itu untuk membuat akun terlebih dahulu, dan begitu selesai daftar, akunnya langsung bertambah di daftar karyawan toko ini.
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Total Karyawan Aktif</span>
              <Users className="h-4 w-4 text-slate-500" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{totalMembers}</p>
            <span className="mt-1 block text-[11px] text-slate-500">Pemilik &amp; semua karyawan</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Kasir &amp; Staf</span>
              <UserCheck className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{staffCount}</p>
            <span className="mt-1 block text-[11px] text-slate-500">Akses sesuai tugas harian</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Pemilik &amp; Admin</span>
              <ShieldCheck className="h-4 w-4 text-red-600" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{managerCount}</p>
            <span className="mt-1 block text-[11px] text-slate-500">Akses penuh laporan &amp; pengaturan</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">Undangan Menunggu</span>
              <Mail className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{pendingCount}</p>
            <span className="mt-1 block text-[11px] text-slate-500">Menunggu karyawan buat akun</span>
          </CardContent>
        </Card>
      </div>

      {/* Team Members Table */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Karyawan Aktif</h2>
            <p className="text-[11px] text-slate-500">
              Daftar akun yang sudah bergabung dan bisa mengakses sistem toko
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Nama</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Jabatan</TableHead>
                <TableHead>Cabang</TableHead>
                <TableHead className="hidden lg:table-cell">Akses</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="font-medium">
              {usersLoading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-44" /></TableCell>
                    <TableCell><Skeleton className="h-8 w-32 rounded-md" /></TableCell>
                    <TableCell><Skeleton className="h-8 w-36 rounded-md" /></TableCell>
                    <TableCell className="hidden lg:table-cell"><Skeleton className="h-4 w-56" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-4 w-14 ml-auto" /></TableCell>
                  </TableRow>
                ))
              ) : websiteUsers.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-10 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-900">Belum ada akun karyawan</p>
                    <p className="text-xs text-slate-600">
                      Klik <strong>Undang Karyawan</strong> di atas untuk mengirim tautan undangan ke email kasir atau staf.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                websiteUsers.map((u) => {
                  const isOwner = u.role === "OWNER";
                  const isSelf =
                    (u.user_id && user?.id && u.user_id === user.id) ||
                    (u.email && user?.email && u.email.toLowerCase() === user.email.toLowerCase());
                  const meta = ROLE_META[u.role] || {
                    label: u.role,
                    badgeVariant: "secondary" as const,
                    desc: "Akses standar toko",
                  };

                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-semibold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{u.full_name}</span>
                          {isSelf && (
                            <Badge variant="secondary" className="text-[10px]">
                              Kamu
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-slate-600">{u.email}</TableCell>
                      <TableCell>
                        {isOwner || isSelf ? (
                          <Badge variant={meta.badgeVariant} className="text-[10px]">
                            {meta.label}
                          </Badge>
                        ) : (
                          <select
                            aria-label={`Ubah jabatan ${u.full_name}`}
                            value={u.role}
                            disabled={updatingMemberId === u.id}
                            onChange={(e) => handleChangeRole(u, e.target.value)}
                            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:border-red-500 disabled:opacity-60"
                          >
                            {ASSIGNABLE_ROLES.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </TableCell>
                      <TableCell>
                        {isOwner ? (
                          <Badge variant="secondary" className="text-[10px] gap-1">
                            <Building2 className="h-3 w-3" />
                            <span>Semua Cabang</span>
                          </Badge>
                        ) : isSelf ? (
                          <Badge variant="outline" className="text-[10px] gap-1">
                            <Building2 className="h-3 w-3" />
                            <span>{u.branch_name || "Semua Cabang"}</span>
                          </Badge>
                        ) : (
                          <select
                            aria-label={`Penempatan cabang ${u.full_name}`}
                            value={u.branch_id || ""}
                            disabled={updatingMemberId === u.id}
                            onChange={(e) => handleChangeBranch(u, e.target.value)}
                            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:border-red-500 disabled:opacity-60 max-w-[180px]"
                          >
                            <option value="">Semua Cabang</option>
                            {branches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-xs text-slate-600 max-w-xs">
                        {meta.desc}
                      </TableCell>
                      <TableCell className="text-right">
                        {isOwner || isSelf ? (
                          <span className="text-[11px] text-slate-400">-</span>
                        ) : (
                          <Button
                            variant="link"
                            size="sm"
                            onClick={() => handleRemoveMember(u.id, u.full_name)}
                            className="h-auto p-0 text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Pending Invitations Card */}
      {invitations.length > 0 && (
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600" />
                <span>Undangan Menunggu Konfirmasi ({invitations.length})</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Begitu penerima membuka tautan di email dan menyelesaikan pendaftaran, akun otomatis pindah ke tabel Karyawan Aktif di atas
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Email Target</TableHead>
                  <TableHead>Jabatan</TableHead>
                  <TableHead>Cabang</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Berlaku Sampai</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="font-medium">
                {invitations.map((inv) => {
                  const roleMeta = ROLE_META[inv.role] || {
                    label: inv.role,
                    badgeVariant: "secondary" as const,
                    desc: "",
                  };
                  const isExpired = inv.status === "EXPIRED";
                  const isBusy = busyInvitationId === inv.id;

                  return (
                    <TableRow key={inv.id}>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-slate-900">
                            {inv.email}
                          </p>
                          {inv.full_name && (
                            <p className="text-[11px] text-slate-500">{inv.full_name}</p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={roleMeta.badgeVariant} className="text-[10px]">
                          {roleMeta.label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] gap-1">
                          <Building2 className="h-3 w-3" />
                          <span>{inv.branch_name || "Semua Cabang"}</span>
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {isExpired ? (
                          <Badge variant="destructive" className="text-[10px]">
                            Kedaluwarsa
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-[10px]">
                            Menunggu Daftar
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-slate-600 tabular-nums">
                        {formatDate(inv.expires_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-3">
                          <Button
                            variant="link"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleResendInvitation(inv)}
                            className="h-auto p-0 text-slate-700 hover:text-slate-900"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Kirim Ulang</span>
                          </Button>
                          <Button
                            variant="link"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleRevokeInvitation(inv)}
                            className="h-auto p-0 text-red-600"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Batalkan</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* MODAL: UNDANG KARYAWAN VIA EMAIL */}
      <Dialog
        open={inviteModalOpen}
        onOpenChange={(open) => {
          setInviteModalOpen(open);
          if (!open) resetModal();
        }}
      >
        <DialogContent
          onClose={() => {
            setInviteModalOpen(false);
            resetModal();
          }}
          className="max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {sentInviteResult ? "Undangan Siap Dipakai" : "Undang Karyawan via Email"}
            </DialogTitle>
          </DialogHeader>

          {sentInviteResult ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1.5">
                <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    {sentInviteResult.email_sent
                      ? `Tautan undangan terkirim ke ${sentInviteResult.email}`
                      : `Undangan dibuat untuk ${sentInviteResult.email}`}
                  </span>
                </p>
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  {sentInviteResult.email_sent
                    ? "Minta karyawan cek kotak masuk Gmail (atau folder Spam/Promosi), klik tombol undangan, lalu buat akun. Setelah selesai daftar, akunnya langsung muncul di halaman ini."
                    : "SMTP email sedang tidak aktif di server ini, jadi kamu bisa langsung salin tautan di bawah dan kirim ke karyawan lewat WhatsApp."}
                </p>
              </div>

              {sentInviteResult.invite_url && (
                <div className="space-y-1.5">
                  <Label htmlFor="invite-link-preview">Tautan Undangan (Berlaku 7 Hari)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="invite-link-preview"
                      readOnly
                      value={sentInviteResult.invite_url}
                      className="text-xs bg-slate-50 font-mono"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyInviteUrl(sentInviteResult.invite_url)}
                      className="shrink-0"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Salin</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}

              <DialogFooter className="pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => resetModal()}
                >
                  Undang Lainnya
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setInviteModalOpen(false);
                    resetModal();
                  }}
                >
                  Selesai
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSendInvitation} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="team-email">Email Target (Gmail)</Label>
                <Input
                  id="team-email"
                  type="email"
                  required
                  placeholder="budi.kasir@gmail.com"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                />
                <p className="text-[11px] text-slate-500">
                  Tautan pendaftaran akan dikirim langsung ke alamat email ini
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="team-name">Nama Karyawan (Opsional)</Label>
                <Input
                  id="team-name"
                  type="text"
                  placeholder="Misal: Budi Santoso"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="team-role">Jabatan</Label>
                <select
                  id="team-role"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
                >
                  {ASSIGNABLE_ROLES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 border border-slate-200/80">
                  {ROLE_META[newUserRole]?.desc}
                </p>
              </div>

              {branches.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="team-branch">Cabang</Label>
                  <select
                    id="team-branch"
                    value={newUserBranchId}
                    onChange={(e) => setNewUserBranchId(e.target.value)}
                    className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-900 shadow-2xs focus-visible:outline-none focus-visible:border-red-500"
                  >
                    <option value="">Semua Cabang (Bisa Pindah)</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                        {b.is_main ? " (Utama)" : ""}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500">
                    Kalau dipilih satu cabang, kasir/staf cuma bisa akses data cabang itu
                  </p>
                </div>
              )}

              <DialogFooter className="pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setInviteModalOpen(false);
                    resetModal();
                  }}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={sendingInvite}>
                  <Send className="h-3.5 w-3.5" />
                  <span>{sendingInvite ? "Mengirim..." : "Kirim Undangan"}</span>
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
