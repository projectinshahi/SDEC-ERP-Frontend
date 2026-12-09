import { apiClient } from './api-client';

/* ── Backend response types (raw from DB) ──────────────────────────────────── */

export interface ApiAttendanceRecord {
  id: number;
  employee_id: number;
  employee_code: string;
  name: string;
  department: string;
  designation: string;
  date: string;           // ISO date string e.g. "2026-06-26"
  check_in: string | null;   // "09:15 AM"
  lunch_out: string | null;  // "01:05 PM"
  lunch_in: string | null;   // "02:00 PM"
  check_out: string | null;  // "06:30 PM"
  work_hours: number | null; // decimal hours e.g. 7.5
  status: string;
  late_checkin?: boolean;
  late_after_lunch?: boolean;
  leave_type?: 'full_day' | 'half_day' | null;
  notes?: string | null;
}

export interface ApiAttendanceSummary {
  present: number;
  late: number;
  late_after_lunch: number;
  leave_full_day: number;
  leave_half_day: number;
  half_day?: number;
  absent: number;
}

/** Approved leave covering a selected date (derived-attendance overlay). */
export interface ApiApprovedLeave {
  employee_id: number;
  leave_type: string;
  half_period: 'first_half' | 'second_half' | null;
  start_date: string;
  end_date: string;
}

export interface SaveAttendancePayload {
  employee_id: number;
  date: string;
  check_in?: string | null;
  lunch_out?: string | null;
  lunch_in?: string | null;
  check_out?: string | null;
  leave_type?: 'full_day' | 'half_day' | null;
  notes?: string | null;
}

/* ── Calendar-date normaliser (THE attendance day boundary) ───────────────────
 * Attendance is keyed on a CALENDAR DAY. `attendance.date` is a Postgres DATE, but
 * how it arrives here depends on the server: as TEXT ('2026-08-19') when the API
 * uses to_char, or — if any endpoint/older build returns the raw column — as a
 * timestamp the pg driver built at the SERVER'S LOCAL MIDNIGHT. On an IST server
 * the stored day 2026-08-19 becomes "2026-08-18T18:30:00.000Z", so the old
 * `.split('T')[0]` read it as 2026-08-18: the record was filed under the previous
 * day, the real day found nothing, and the UI fell back to its virtual "Absent"
 * row. (Verified against production: 698 intact rows, none deleted — purely a
 * read-side day shift.)
 *
 * This returns the true calendar day for BOTH shapes: text passes through
 * untouched; a timestamp is resolved with LOCAL date parts, which reverses the
 * local-midnight encoding exactly. Never use toISOString()/split('T') on an
 * attendance date — that is the UTC day and reintroduces the shift.
 */
export function attendanceYmd(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;            // already a calendar day
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v.split('T')[0] || null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ── API functions ──────────────────────────────────────────────────────────── */

/**
 * GET /hr/attendance
 * Fetch all attendance records joined with employee + user data.
 */
export async function fetchAttendance(): Promise<ApiAttendanceRecord[]> {
  const res = await apiClient.get<{ success: boolean; data: ApiAttendanceRecord[] }>('/hr/attendance');
  return res.data?.data ?? [];
}

/* ── Employee self-service: My Attendance ─────────────────────────────────────
 * GET /hr/attendance/me — the AUTHENTICATED user's OWN attendance only (the backend
 * resolves the employee from the session; no employeeId is ever sent). Same records,
 * status, times and work_hours as the HR module. */
export interface MyAttendanceDay {
  date: string;            // YYYY-MM-DD
  check_in: string | null; // "09:15 AM"
  lunch_out: string | null;
  lunch_in: string | null;
  check_out: string | null;
  work_hours: number;      // decimal hours, exactly as stored
  status: string;          // present | late | late_after_lunch | half_day | leave_half_day | leave_full_day | absent
  late_checkin: boolean;
  late_after_lunch: boolean;
  leave_type: 'full_day' | 'half_day' | null;
}
export interface MyAttendanceLeave {
  id: number; leave_type: string; start_date: string; end_date: string;
  days: number; status: string; half_period: 'first_half' | 'second_half' | null;
}
export interface MyAttendanceResponse {
  /** false ONLY when the authenticated user genuinely has no linked employee row.
   *  When false the other fields are absent — show the "no profile" state, not an error. */
  hasEmployee: boolean;
  employee?: { name: string | null; employee_code: string; department: string | null; designation: string | null };
  range?: { startDate: string; endDate: string };
  summary?: {
    workingDays: number; present: number; absent: number; halfDay: number;
    fullDayLeave: number; lateMarks: number; totalHours: number; attendancePct: number;
  };
  daily?: MyAttendanceDay[];
  leaves?: MyAttendanceLeave[];
}

export async function fetchMyAttendance(startDate: string, endDate: string): Promise<MyAttendanceResponse> {
  const res = await apiClient.get<{ success: boolean } & MyAttendanceResponse>(
    `/hr/attendance/me?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
  );
  return res.data;
}

/* ── HR: one employee's month ─────────────────────────────────────────────────
 * GET /hr/attendance/monthly — gated by hr.attendance.view (same as the list).
 * Counted days/totals are the My Attendance rules; every other date is labelled.
 * Days start at the join date: nothing before joining is listed or counted. */
export type MonthlyDayKind = 'recorded' | 'no_record' | 'weekly_off' | 'holiday' | 'future';
export interface MonthlyAttendanceDay {
  date: string;   // YYYY-MM-DD
  dow: number;    // 0=Sun … 6=Sat
  kind: MonthlyDayKind;
  holiday: string | null;
  attendance: MyAttendanceDay | null; // only when kind === 'recorded'
  note: string | null; // HR Note (attendance.notes) of this date's row, as stored; null when none
}
export interface MonthlyAttendanceResponse {
  employee: { id: number; name: string | null; employee_code: string; department: string | null; designation: string | null; join_date: string | null; employment_status: string | null };
  month: string;  // YYYY-MM
  /** The whole month is before the join date: no days, nothing counted. */
  notJoined: boolean;
  summary: NonNullable<MyAttendanceResponse['summary']> & {
    noRecord: number; holidays: number; weeklyOffs: number; upcoming: number;
  };
  days: MonthlyAttendanceDay[];
}

export async function fetchEmployeeMonthlyAttendance(employeeId: number, month: string): Promise<MonthlyAttendanceResponse> {
  const res = await apiClient.get<{ success: boolean } & MonthlyAttendanceResponse>(
    `/hr/attendance/monthly?employeeId=${employeeId}&month=${encodeURIComponent(month)}`,
  );
  return res.data;
}

/**
 * GET /hr/attendance/summary[?date=YYYY-MM-DD]
 * Fetch aggregated status counts — all-time, or for one day when `date` is given.
 */
export async function fetchAttendanceSummary(date?: string): Promise<ApiAttendanceSummary> {
  const res = await apiClient.get<{ success: boolean; data: ApiAttendanceSummary }>(
    date ? `/hr/attendance/summary?date=${encodeURIComponent(date)}` : '/hr/attendance/summary',
  );
  return res.data?.data ?? { present: 0, late: 0, absent: 0 };
}

/**
 * POST /hr/attendance
 * Save (upsert) an attendance record for a given employee + date.
 * The backend will INSERT or UPDATE based on (employee_id, date) uniqueness.
 */
export async function saveAttendance(payload: SaveAttendancePayload): Promise<{ workHours: number; status: string }> {
  const res = await apiClient.post<{ success: boolean; workHours: number; status: string }>(
    '/hr/attendance',
    payload,
  );
  return { workHours: res.data?.workHours ?? 0, status: res.data?.status ?? 'absent' };
}

/**
 * GET /hr/attendance/leaves?date=YYYY-MM-DD
 * Approved leaves covering the selected date (server-filtered, not the whole
 * history). Used to derive On-Leave status on the Daily Attendance page.
 */
export async function fetchApprovedLeaves(date: string): Promise<ApiApprovedLeave[]> {
  const res = await apiClient.get<{ success: boolean; data: ApiApprovedLeave[] }>(
    `/hr/attendance/leaves?date=${encodeURIComponent(date)}`,
  );
  return res.data?.data ?? [];
}

/* ── High-level action helpers ──────────────────────────────────────────────── */

// LOCAL calendar date 'YYYY-MM-DD'. toISOString() would give the UTC date, which is
// the PREVIOUS day for early-morning local times (e.g. 1 AM IST) — that would store a
// punch under the wrong day and mismatch the date picker (which yields the local date).
const TODAY = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function nowTime(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Check In — records morning punch-in time for today.
 */
export async function checkIn(
  employeeId: number,
  existing?: ApiAttendanceRecord | null,
): Promise<void> {
  await saveAttendance({
    employee_id: employeeId,
    date: TODAY(),
    check_in: nowTime(),
    lunch_out: existing?.lunch_out ?? null,
    lunch_in: existing?.lunch_in ?? null,
    check_out: existing?.check_out ?? null,
  });
}

/**
 * Lunch Out — records lunch-out punch for today.
 */
export async function lunchOut(
  employeeId: number,
  existing?: ApiAttendanceRecord | null,
): Promise<void> {
  await saveAttendance({
    employee_id: employeeId,
    date: TODAY(),
    check_in: existing?.check_in ?? null,
    lunch_out: nowTime(),
    lunch_in: existing?.lunch_in ?? null,
    check_out: existing?.check_out ?? null,
  });
}

/**
 * Lunch In — records return from lunch for today.
 */
export async function lunchIn(
  employeeId: number,
  existing?: ApiAttendanceRecord | null,
): Promise<void> {
  await saveAttendance({
    employee_id: employeeId,
    date: TODAY(),
    check_in: existing?.check_in ?? null,
    lunch_out: existing?.lunch_out ?? null,
    lunch_in: nowTime(),
    check_out: existing?.check_out ?? null,
  });
}

/**
 * Check Out — records end-of-day punch for today.
 */
export async function checkOut(
  employeeId: number,
  existing?: ApiAttendanceRecord | null,
): Promise<void> {
  await saveAttendance({
    employee_id: employeeId,
    date: TODAY(),
    check_in: existing?.check_in ?? null,
    lunch_out: existing?.lunch_out ?? null,
    lunch_in: existing?.lunch_in ?? null,
    check_out: nowTime(),
  });
}

/**
 * DELETE /hr/attendance/:id
 * Delete an attendance record by its primary key ID.
 */
export async function deleteAttendance(id: number): Promise<{ success: boolean; message?: string }> {
  console.log(`[API Request] Clicked record ID for deletion: ${id}`);
  console.log(`[API Request] Request payload -> URL: /hr/attendance/${id}, Method: DELETE`);
  const res = await apiClient.delete<{ success: boolean; message?: string }>(`/hr/attendance/${id}`);
  return res.data;
}

