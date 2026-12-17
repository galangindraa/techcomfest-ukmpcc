import { apiClient } from "./api-client";

export interface RealAttendance {
  id: string;
  employee_name: string;
  attendance_date: string;
  attendance_date_iso?: string;
  clock_in?: string | null;
  clock_out?: string | null;
  work_duration?: string | null;
  status: string;
  notes?: string | null;
}

export const attendanceService = {
  async getTodayAttendance(): Promise<RealAttendance[]> {
    const res = await apiClient.get<RealAttendance[]>("/attendance/today");
    return res.data;
  },

  async getHistory(days = 7): Promise<RealAttendance[]> {
    const res = await apiClient.get<RealAttendance[]>("/attendance/history", {
      params: { days },
    });
    return res.data;
  },

  async clockIn(employee_name?: string, notes?: string): Promise<RealAttendance> {
    const res = await apiClient.post<RealAttendance>("/attendance/clock-in", {
      employee_name: employee_name?.trim() || undefined,
      notes: notes?.trim() || undefined,
    });
    return res.data;
  },

  async clockOut(employee_name?: string, notes?: string): Promise<RealAttendance> {
    const res = await apiClient.post<RealAttendance>("/attendance/clock-out", {
      employee_name: employee_name?.trim() || undefined,
      notes: notes?.trim() || undefined,
    });
    return res.data;
  },
};
