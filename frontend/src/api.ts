export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export type Role = "admin" | "teacher" | "student";
export type AttendanceStatus = "present" | "absent" | "late";

export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
}

export interface Student {
  id: number;
  student_number: string;
  full_name: string;
  email: string;
  class_id: number | null;
  class_name: string | null;
  user_id: number | null;
}

export interface ClassGroup {
  id: number;
  name: string;
  department: string;
  section: string;
  teacher_id: number | null;
  teacher_name: string | null;
  student_count: number;
}

export interface AttendanceRecord {
  id: number;
  student_id: number;
  student_number: string;
  student_name: string;
  class_id: number | null;
  class_name: string | null;
  attendance_date: string;
  status: AttendanceStatus;
}

export interface Dashboard {
  role: Role;
  students: number;
  classes: number;
  present_today: number;
  absent_today: number;
  late_today: number;
  attendance_rate: number;
}

export async function request<T>(
  path: string,
  token?: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body instanceof URLSearchParams) {
    headers.set("Content-Type", "application/x-www-form-urlencoded");
  } else if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { detail?: string }
      | null;
    throw new Error(payload?.detail ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function downloadReport(
  token: string,
  start: string,
  end: string,
  format: "csv" | "xlsx",
  classId?: number,
): Promise<void> {
  const params = new URLSearchParams({
    start_date: start,
    end_date: end,
    format,
  });
  if (classId) params.set("class_id", String(classId));
  return fetch(`${API_URL}/reports/attendance/export?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then(async (response) => {
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { detail?: string }
        | null;
      throw new Error(payload?.detail ?? `Export failed (${response.status})`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `attendance-report.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  });
}
