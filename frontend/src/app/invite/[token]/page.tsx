"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  businessService,
  PublicInvitationInfo,
} from "@/services/business.service";
import { useAuthStore } from "@/stores/auth.store";
import {
  evaluatePasswordCriteria,
  extractAuthError,
} from "@/lib/password-validation";
import { PasswordStrengthChecklist } from "@/components/password-strength-checklist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  Store,
  UserPlus,
  LogIn,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  Building2,
  ShieldCheck,
  Lock,
  Clock,
} from "lucide-react";

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Pemilik Toko",
  ADMIN: "Admin / Manajer",
  CASHIER: "Kasir",
  STAFF: "Staf / Dapur / Barista",
};

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { setAuth } = useAuthStore();

  const token = typeof params?.token === "string" ? params.token : "";

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<PublicInvitationInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setLoadError("Tautan undangan tidak valid.");
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setLoadError(null);

    businessService
      .getPublicInvitation(token)
      .then((info) => {
        if (!active) return;
        setInvite(info);
        if (info.full_name) {
          setFullName(info.full_name);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          extractAuthError(
            err,
            "Tautan undangan tidak ditemukan atau sudah tidak berlaku."
          )
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite || !invite.valid) return;
    setFormError(null);

    if (!invite.has_existing_account) {
      if (fullName.trim().length < 2) {
        setFormError("Nama lengkap minimal 2 karakter.");
        return;
      }
      const criteria = evaluatePasswordCriteria(password);
      if (criteria.criteriaPassed < 5) {
        setFormError(
          "Kata sandi minimal 8 karakter dengan huruf kapital, huruf kecil, angka, dan simbol khusus."
        );
        return;
      }
      if (password !== confirmPassword) {
        setFormError("Konfirmasi kata sandi belum cocok.");
        return;
      }
    } else if (password.length < 6) {
      setFormError("Masukkan kata sandi akun MITRA kamu.");
      return;
    }

    try {
      setSubmitting(true);
      const authRes = await businessService.acceptInvitation(token, {
        full_name: invite.has_existing_account ? undefined : fullName.trim(),
        password,
      });
      setAuth(authRes.user, authRes.tenant, authRes.access_token);
      toast.success(
        `Berhasil bergabung ke ${invite.tenant_name}. Mengarahkan ke dasbor`
      );
      router.replace("/pos");
    } catch (err: any) {
      const msg = extractAuthError(err, "Gagal memproses undangan.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans">
        <Card className="w-full max-w-md rounded-2xl">
          <CardContent className="p-7 sm:p-8 space-y-4">
            <div className="flex flex-col items-center gap-3">
              <Skeleton className="h-12 w-12 rounded-xl" />
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-64" />
            </div>
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadError || !invite) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans text-slate-800">
        <Card className="w-full max-w-md rounded-2xl">
          <CardContent className="p-7 sm:p-8 text-center space-y-4">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <AlertCircle className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-slate-900">
                Undangan Tidak Ditemukan
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                {loadError || "Tautan undangan tidak valid atau sudah dihapus."}
              </p>
            </div>
            <div className="pt-2">
              <Link href="/login">
                <Button className="w-full rounded-xl">Ke Halaman Masuk</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!invite.valid) {
    const statusMessage =
      invite.status === "ACCEPTED"
        ? "Undangan ini sudah dipakai sebelumnya. Kamu bisa langsung masuk memakai email dan kata sandimu."
        : invite.status === "REVOKED"
          ? "Undangan ini sudah dibatalkan oleh pemilik toko. Hubungi pemilik toko jika kamu masih butuh akses."
          : "Tautan undangan sudah melewati batas waktu 7 hari. Minta pemilik toko untuk klik Kirim Ulang di menu Akun Karyawan.";

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans text-slate-800">
        <Card className="w-full max-w-md rounded-2xl">
          <CardContent className="p-7 sm:p-8 text-center space-y-4">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-slate-900">
                {invite.status === "ACCEPTED"
                  ? "Undangan Sudah Digunakan"
                  : invite.status === "REVOKED"
                    ? "Undangan Dibatalkan"
                    : "Undangan Sudah Kedaluwarsa"}
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                {statusMessage}
              </p>
            </div>
            <div className="pt-2">
              <Link href="/login">
                <Button className="w-full rounded-xl">Masuk ke MITRA POS</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const roleLabel = ROLE_LABELS[invite.role] || invite.role;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 font-sans text-slate-800">
      <Card className="w-full max-w-lg rounded-2xl">
        <CardContent className="p-7 sm:p-8">
          {/* Header */}
          <div className="mb-5 text-center">
            {invite.tenant_logo_url ? (
              <img
                src={invite.tenant_logo_url}
                alt={invite.tenant_name}
                className="mx-auto mb-3 h-14 w-14 rounded-2xl object-cover border border-slate-200"
              />
            ) : (
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 mb-3">
                <Store className="h-6 w-6" />
              </div>
            )}
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Gabung ke {invite.tenant_name}
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              {invite.invited_by_name
                ? `${invite.invited_by_name} mengundang kamu bergabung di MITRA POS`
                : "Kamu diundang bergabung ke tim toko di MITRA POS"}
            </p>
          </div>

          {/* Role & Branch Summary */}
          <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <ShieldCheck className="h-4 w-4 text-red-600 shrink-0" />
              <span>Jabatan:</span>
              <Badge variant="default" className="text-[11px]">
                {roleLabel}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-700">
              <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <span className="font-medium">
                {invite.branch_name || "Semua Cabang"}
              </span>
            </div>
          </div>

          <form onSubmit={handleAccept} className="space-y-4">
            {/* Locked Email */}
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Email Undangan</Label>
              <div className="relative">
                <Input
                  id="invite-email"
                  type="email"
                  value={invite.email}
                  readOnly
                  className="h-10 pr-9 text-sm bg-slate-50 text-slate-700"
                />
                <Lock className="h-3.5 w-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {invite.has_existing_account ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed">
                  Email ini sudah terdaftar di MITRA POS. Masukkan kata sandi akun kamu untuk langsung bergabung ke{" "}
                  <strong className="text-slate-900">{invite.tenant_name}</strong>.
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="existing-password">Kata Sandi Akun MITRA</Label>
                  <div className="relative">
                    <Input
                      id="existing-password"
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder="Masukkan kata sandi kamu"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-10 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-700 cursor-pointer"
                      aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="invite-fullname">Nama Lengkap</Label>
                  <Input
                    id="invite-fullname"
                    type="text"
                    required
                    minLength={2}
                    placeholder="Tulis nama lengkap kamu"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="h-10 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="invite-password">Buat Kata Sandi</Label>
                  <div className="relative">
                    <Input
                      id="invite-password"
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder="Minimal 8 karakter"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-10 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-700 cursor-pointer"
                      aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <PasswordStrengthChecklist password={password} />

                <div className="space-y-1.5">
                  <Label htmlFor="invite-confirm">Konfirmasi Kata Sandi</Label>
                  <div className="relative">
                    <Input
                      id="invite-confirm"
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      placeholder="Ketik ulang kata sandi"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-10 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-700 cursor-pointer"
                      aria-label={
                        showConfirmPassword
                          ? "Sembunyikan konfirmasi password"
                          : "Lihat konfirmasi password"
                      }
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {confirmPassword && password === confirmPassword && (
                    <p className="mt-1 text-xs text-emerald-700 flex items-center gap-1 font-semibold">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span>Kata sandi cocok</span>
                    </p>
                  )}
                </div>
              </>
            )}

            {formError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="w-full rounded-xl text-sm mt-2"
            >
              {submitting ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : invite.has_existing_account ? (
                <>
                  <LogIn className="h-4 w-4" />
                  <span>Konfirmasi &amp; Gabung</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  <span>Buat Akun &amp; Gabung</span>
                </>
              )}
            </Button>
          </form>

          <div className="mt-6 text-center text-xs text-slate-600">
            Sudah pernah bergabung sebelumnya?{" "}
            <Link href="/login" className="font-bold text-red-600 hover:underline">
              Masuk di sini
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
