"use client";

import { useState, useEffect, useMemo } from "react";
import { useAuthStore } from "@/stores/auth.store";
import { attendanceService, RealAttendance } from "@/services/attendance.service";
import { businessService, RealMember } from "@/services/business.service";
import { exportAttendanceToExcel } from "@/lib/excel-export";
import { extractAuthError } from "@/lib/password-validation";
import { toast } from "sonner";
import {
  Clock,
  Search,
  Download,
  LogIn,
  LogOut,
  CheckCircle2,
  UserPlus,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type PeriodFilter = "today" | "7" | "30";

function formatNowWib() {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(now);
  const timeStr = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  })
    .format(now)
    .replace(".", ":");
  return { dateStr, timeStr };
}

export default function PosAbsensiPage() {
  const { user, activeTenant } = useAuthStore();
  const userRole = (user?.role || activeTenant?.role || "OWNER").toUpperCase();
  const isManager = userRole === "OWNER" || userRole === "ADMIN";
  const tenantId = activeTenant?.id || user?.tenant_id;

  const [todayRecords, setTodayRecords] = useState<RealAttendance[]>([]);
  const [tableRecords, setTableRecords] = useState<RealAttendance[]>([]);
  const [members, setMembers] = useState<RealMember[]>([]);
  const [period, setPeriod] = useState<PeriodFilter>("today");
  const [loading, setLoading] = useState(true);
  const [submittingSelf, setSubmittingSelf] = useState(false);
  const [submittingStaff, setSubmittingStaff] = useState(false);
  const [clockingOutRowId, setClockingOutRowId] = useState<string | null>(null);

  // Manager form states
  const [selectedEmployee, setSelectedEmployee] = useState<string>("");
  const [customName, setCustomName] = useState<string>("");
  const [staffNotes, setStaffNotes] = useState<string>("");
  const [search, setSearch] = useState("");
  const [clockLabel, setClockLabel] = useState(() => formatNowWib());

  useEffect(() => {
    const timer = setInterval(() => {
      setClockLabel(formatNowWib());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const loadData = async (activePeriod: PeriodFilter = period) => {
    setLoading(true);
    try {
      const todayPromise = attendanceService.getTodayAttendance();
      const historyPromise =
        activePeriod === "today"
          ? todayPromise
          : attendanceService.getHistory(Number(activePeriod));

      const [todayData, periodData] = await Promise.all([
        todayPromise,
        historyPromise,
      ]);
      setTodayRecords(todayData);
      setTableRecords(periodData);
    } catch {
      setTodayRecords([]);
      setTableRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(period);
  }, [period]);

  useEffect(() => {
    if (!isManager || !tenantId) return;
    businessService
      .listMembers(tenantId)
      .then((list) => setMembers(list))
      .catch(() => setMembers([]));
  }, [isManager, tenantId]);

  const myTodayRecord = useMemo(() => {
    const myName = (user?.full_name || "").trim().toLowerCase();
    if (!myName) return null;
    return (
      todayRecords.find(
        (r) => r.employee_name.trim().toLowerCase() === myName
      ) || null
    );
  }, [todayRecords, user?.full_name]);

  const handleSelfClockIn = async () => {
    try {
      setSubmittingSelf(true);
      const res = await attendanceService.clockIn(user?.full_name || undefined);
      toast.success(
        `Absen masuk dicatat jam ${res.clock_in || clockLabel.timeStr} WIB`
      );
      await loadData(period);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal catat absen masuk"));
    } finally {
      setSubmittingSelf(false);
    }
  };

  const handleSelfClockOut = async () => {
    try {
      setSubmittingSelf(true);
      const res = await attendanceService.clockOut(user?.full_name || undefined);
      toast.success(
        `Absen pulang dicatat jam ${res.clock_out || clockLabel.timeStr} WIB`
      );
      await loadData(period);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal catat absen pulang"));
    } finally {
      setSubmittingSelf(false);
    }
  };

  const resolveStaffTargetName = () => {
    if (selectedEmployee === "__custom__") {
      return customName.trim();
    }
    return selectedEmployee.trim();
  };

  const handleManagerRecord = async (type: "in" | "out") => {
    const targetName = resolveStaffTargetName();
    if (!targetName) {
      toast.error("Pilih atau tulis nama karyawan dulu ya");
      return;
    }

    try {
      setSubmittingStaff(true);
      if (type === "in") {
        const res = await attendanceService.clockIn(targetName, staffNotes);
        toast.success(
          `Jam masuk ${res.employee_name} dicatat (${res.clock_in || ""} WIB)`
        );
      } else {
        const res = await attendanceService.clockOut(targetName, staffNotes);
        toast.success(
          `Jam pulang ${res.employee_name} dicatat (${res.clock_out || ""} WIB)`
        );
      }
      setCustomName("");
      setStaffNotes("");
      await loadData(period);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal mencatat absensi"));
    } finally {
      setSubmittingStaff(false);
    }
  };

  const handleQuickRowClockOut = async (rec: RealAttendance) => {
    try {
      setClockingOutRowId(rec.id);
      const res = await attendanceService.clockOut(rec.employee_name);
      toast.success(
        `Jam pulang ${res.employee_name} dicatat (${res.clock_out || ""} WIB)`
      );
      await loadData(period);
    } catch (err: any) {
      toast.error(extractAuthError(err, "Gagal catat jam pulang"));
    } finally {
      setClockingOutRowId(null);
    }
  };

  const handleExport = () => {
    if (tableRecords.length === 0) {
      toast.info("Belum ada data absensi buat diunduh");
      return;
    }
    try {
      exportAttendanceToExcel(tableRecords);
      toast.success("File Excel absensi diunduh");
    } catch (err: any) {
      toast.error(err.message || "Gagal mengunduh Excel");
    }
  };

  const filtered = tableRecords.filter((a) =>
    a.employee_name.toLowerCase().includes(search.toLowerCase())
  );

  const todayIso = todayRecords[0]?.attendance_date_iso;
  const activeCountToday = todayRecords.filter((r) => r.status === "Hadir").length;
  const finishedCountToday = todayRecords.filter((r) => r.status === "Pulang").length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* 1. ABSEN SAYA HARI INI (1-KLIK UNTUK SEMUA PERAN) */}
      <Card className="border-slate-200">
        <CardContent className="p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <Calendar className="h-3.5 w-3.5 text-red-600" />
                <span>{clockLabel.dateStr}</span>
                <span className="text-slate-300">·</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {clockLabel.timeStr} WIB
                </span>
              </div>
              <h2 className="text-lg font-semibold text-slate-900">
                Absen Hari Ini: {user?.full_name || "Karyawan"}
              </h2>
              {myTodayRecord ? (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-700">
                  <span>
                    Masuk:{" "}
                    <strong className="font-mono font-semibold tabular-nums text-slate-900">
                      {myTodayRecord.clock_in ? `${myTodayRecord.clock_in} WIB` : "-"}
                    </strong>
                  </span>
                  {myTodayRecord.clock_out && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span>
                        Pulang:{" "}
                        <strong className="font-mono font-semibold tabular-nums text-slate-900">
                          {myTodayRecord.clock_out} WIB
                        </strong>
                      </span>
                    </>
                  )}
                  {myTodayRecord.work_duration && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span>
                        Durasi:{" "}
                        <strong className="font-semibold tabular-nums text-slate-900">
                          {myTodayRecord.work_duration}
                        </strong>
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  Kamu belum absen masuk hari ini. Klik tombol di kanan pas mulai shift
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!myTodayRecord || !myTodayRecord.clock_in ? (
                <Button
                  type="button"
                  variant="success"
                  onClick={handleSelfClockIn}
                  disabled={submittingSelf}
                  className="w-full sm:w-auto h-10 px-5 font-semibold"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{submittingSelf ? "Mencatat..." : "Absen Masuk"}</span>
                </Button>
              ) : !myTodayRecord.clock_out ? (
                <Button
                  type="button"
                  onClick={handleSelfClockOut}
                  disabled={submittingSelf}
                  className="w-full sm:w-auto h-10 px-5 font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{submittingSelf ? "Mencatat..." : "Absen Pulang"}</span>
                </Button>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>Shift Selesai</span>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. CATAT ABSENSI KARYAWAN LAIN (KHUSUS PEMILIK & ADMIN) */}
      {isManager && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center justify-between gap-2 flex-wrap">
              <span className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-red-600" />
                <span>Catat Absen Karyawan</span>
              </span>
              <span className="text-[11px] font-medium tabular-nums text-slate-500">
                Hari ini: {activeCountToday} lagi kerja · {finishedCountToday} sudah pulang
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5">
                <select
                  aria-label="Pilih karyawan"
                  value={selectedEmployee}
                  onChange={(e) => setSelectedEmployee(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:border-red-500"
                >
                  <option value="">Pilih nama karyawan</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.full_name}>
                      {m.full_name}
                    </option>
                  ))}
                  <option value="__custom__">+ Karyawan harian / tulis nama lain</option>
                </select>
              </div>

              {selectedEmployee === "__custom__" ? (
                <div className="sm:col-span-4">
                  <Input
                    type="text"
                    placeholder="Tulis nama karyawan"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="h-9"
                  />
                </div>
              ) : (
                <div className="sm:col-span-4">
                  <Input
                    type="text"
                    placeholder="Catatan shift (opsional, misal: Shift Pagi)"
                    value={staffNotes}
                    onChange={(e) => setStaffNotes(e.target.value)}
                    className="h-9"
                  />
                </div>
              )}

              <div className="sm:col-span-3 flex items-center gap-2">
                <Button
                  type="button"
                  variant="success"
                  size="sm"
                  disabled={submittingStaff}
                  onClick={() => handleManagerRecord("in")}
                  className="flex-1 h-9"
                >
                  Masuk
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={submittingStaff}
                  onClick={() => handleManagerRecord("out")}
                  className="flex-1 h-9 bg-amber-600 hover:bg-amber-700 text-white"
                >
                  Pulang
                </Button>
              </div>
            </div>

            {selectedEmployee === "__custom__" && (
              <Input
                type="text"
                placeholder="Catatan shift (opsional, misal: Pengganti Shift Sore)"
                value={staffNotes}
                onChange={(e) => setStaffNotes(e.target.value)}
                className="h-9 sm:max-w-md"
              />
            )}
          </CardContent>
        </Card>
      )}

      {/* 3. RIWAYAT KEHADIRAN */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="h-4 w-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-800 mr-2">
              {isManager ? "Rekap Absensi" : "Riwayat Absen Kamu"}
            </h3>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { id: "today", label: "Hari Ini" },
                  { id: "7", label: "7 Hari" },
                  { id: "30", label: "30 Hari" },
                ] as { id: PeriodFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriod(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    period === tab.id
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isManager && (
              <div className="relative flex-1 sm:flex-initial">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
                <Input
                  type="text"
                  placeholder="Cari nama karyawan"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 w-full sm:w-52"
                />
              </div>
            )}
            <Button variant="outline" size="sm" onClick={handleExport} className="shrink-0">
              <Download className="h-3.5 w-3.5" />
              <span>Unduh Excel</span>
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Tanggal</TableHead>
                <TableHead>Nama</TableHead>
                <TableHead>Masuk</TableHead>
                <TableHead>Pulang</TableHead>
                <TableHead>Durasi</TableHead>
                <TableHead>Status</TableHead>
                {isManager && <TableHead className="text-right">Aksi</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody className="font-medium">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <TableRow key={idx} className="hover:bg-transparent">
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-20 rounded-full" /></TableCell>
                    {isManager && (
                      <TableCell className="text-right">
                        <Skeleton className="h-7 w-20 ml-auto rounded-md" />
                      </TableCell>
                    )}
                  </TableRow>
                ))
              ) : filtered.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={isManager ? 7 : 6}
                    className="py-12 text-center space-y-2"
                  >
                    <p className="text-xs text-slate-600">
                      {search
                        ? "Nggak ada nama yang cocok dengan pencarian"
                        : period === "today"
                        ? "Belum ada yang absen hari ini"
                        : `Belum ada data absensi dalam ${period} hari terakhir`}
                    </p>
                    {search && (
                      <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                        Hapus Pencarian
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((rec) => {
                  const canQuickClockOut =
                    isManager &&
                    rec.status === "Hadir" &&
                    !rec.clock_out &&
                    (period === "today" ||
                      (todayIso && rec.attendance_date_iso === todayIso));

                  return (
                    <TableRow key={rec.id}>
                      <TableCell className="text-slate-600 tabular-nums whitespace-nowrap">
                        {rec.attendance_date}
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-slate-900">{rec.employee_name}</div>
                        {rec.notes && (
                          <div className="text-[11px] font-normal text-slate-500">
                            {rec.notes}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {rec.clock_in ? `${rec.clock_in} WIB` : "-"}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {rec.clock_out ? `${rec.clock_out} WIB` : "-"}
                      </TableCell>
                      <TableCell className="tabular-nums text-slate-700 whitespace-nowrap">
                        {rec.work_duration || "-"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={rec.status === "Hadir" ? "success" : "secondary"}
                          className="rounded-full text-[10px] whitespace-nowrap"
                        >
                          {rec.status === "Hadir" ? "Lagi Kerja" : "Sudah Pulang"}
                        </Badge>
                      </TableCell>
                      {isManager && (
                        <TableCell className="text-right whitespace-nowrap">
                          {canQuickClockOut ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={clockingOutRowId === rec.id}
                              onClick={() => handleQuickRowClockOut(rec)}
                              className="h-7 text-[11px] border-amber-300 text-amber-800 hover:bg-amber-50"
                            >
                              {clockingOutRowId === rec.id ? "Mencatat..." : "Catat Pulang"}
                            </Button>
                          ) : (
                            <span className="text-[11px] text-slate-400">-</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
