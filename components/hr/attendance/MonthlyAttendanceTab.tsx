'use client';

/**
 * HR → Attendance → Monthly: one employee's attendance for every date of a month.
 * Read-only. Data: GET /hr/attendance/monthly (hr.attendance.view, the same key that
 * guards this page). Counted days and totals are the My Attendance rules; weekly
 * offs, holidays, days with no record, pre-join and future days are labelled apart.
 */

import { useEffect, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Loader2, UserSearch } from 'lucide-react';
import type { ApiEmployee } from '@/lib/api/hr';
import {
  fetchEmployeeMonthlyAttendance,
  type MonthlyAttendanceDay,
  type MonthlyAttendanceResponse,
  type MonthlyDayKind,
} from '@/lib/api/hr-attendance';
import { useAttendanceSettings } from '@/lib/hr/useAttendanceSettings';
import { chipClass, chipStyle, formatDateLong, statusLabel } from './analytics/drilldown/statusMeta';

/* Month helpers on LOCAL calendar parts ('YYYY-MM'); never toISOString(). */
const pad = (n: number) => String(n).padStart(2, '0');
const currentMonth = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};
/** work_hours (decimal) → "8h 00m" — same rounding as My Attendance. */
const fmtHours = (wh: number | null | undefined): string => {
  if (!wh || wh <= 0) return '—';
  const tm = Math.round(wh * 60);
  return `${Math.floor(tm / 60)}h ${pad(tm % 60)}m`;
};

/** Non-recorded day kinds (recorded days use the attendance status colours). */
const KIND_META: Record<Exclude<MonthlyDayKind, 'recorded'>, { label: string; chip: string; row: string }> = {
  no_record: { label: 'No record', chip: 'border border-dashed border-rose-300 text-rose-600 dark:border-rose-800 dark:text-rose-300', row: '' },
  weekly_off: { label: 'Weekly off', chip: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400', row: 'bg-gray-50/80 dark:bg-gray-800/30' },
  holiday: { label: 'Holiday', chip: 'bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-300', row: 'bg-teal-50/50 dark:bg-teal-950/10' },
  future: { label: 'Upcoming', chip: 'border border-gray-200 text-gray-400 dark:border-gray-700 dark:text-gray-500', row: 'opacity-60' },
};
const LEGEND_STATUSES = ['present', 'late', 'late_after_lunch', 'half_day', 'leave_half_day', 'leave_full_day', 'absent'];

const chipBase = 'inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold';

function DayStatus({ day, settings }: { day: MonthlyAttendanceDay; settings: ReturnType<typeof useAttendanceSettings>['settings'] }) {
  if (day.kind === 'recorded' && day.attendance) {
    const st = day.attendance.status;
    return <span className={`${chipBase} ${chipClass(st)}`} style={chipStyle(st, settings)}>{statusLabel(st)}</span>;
  }
  if (day.kind === 'recorded') return null;
  const meta = KIND_META[day.kind];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`${chipBase} ${meta.chip}`}>{meta.label}</span>
      {day.kind === 'holiday' && day.holiday && <span className="text-xs text-teal-700 dark:text-teal-300">{day.holiday}</span>}
      {day.kind === 'no_record' && <span className="text-[11px] text-gray-400">counted as Absent</span>}
    </span>
  );
}

export function MonthlyAttendanceTab({ employees }: { employees: ApiEmployee[] }) {
  const { settings } = useAttendanceSettings();
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [month, setMonth] = useState<string>(currentMonth);
  const [data, setData] = useState<MonthlyAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const maxMonth = currentMonth();

  // The page hides inactive employees by default: drop a selection that is no longer listed.
  useEffect(() => {
    if (employeeId && !employees.some((e) => e.id === employeeId)) { setEmployeeId(null); setData(null); }
  }, [employees, employeeId]);

  useEffect(() => {
    if (!employeeId) return;
    let cancelled = false; // drop a stale response when the employee/month changes mid-flight
    setLoading(true);
    setError(null);
    fetchEmployeeMonthlyAttendance(employeeId, month)
      .then((res) => { if (!cancelled) setData(res); })
      .catch((err: any) => { if (!cancelled) { setData(null); setError(err?.message || 'Failed to load monthly attendance.'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [employeeId, month, reload]);

  const sum = data?.summary;
  const hasRecords = !!data?.days.some((d) => d.kind === 'recorded');
  const cards = sum ? [
    { label: 'Working Days', value: sum.workingDays, cls: 'text-slate-700 dark:text-slate-200' },
    { label: 'Present', value: sum.present, cls: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Absent', value: sum.absent, cls: 'text-rose-600 dark:text-rose-400', hint: sum.noRecord ? `${sum.noRecord} with no record` : undefined },
    { label: 'Half Day', value: sum.halfDay, cls: 'text-violet-600 dark:text-violet-400' },
    { label: 'Full Day Leave', value: sum.fullDayLeave, cls: 'text-blue-600 dark:text-blue-400' },
    { label: 'Late Marks', value: sum.lateMarks, cls: 'text-amber-600 dark:text-amber-400' },
    { label: 'Holidays', value: sum.holidays, cls: 'text-teal-600 dark:text-teal-400' },
    { label: 'Weekly Offs', value: sum.weeklyOffs, cls: 'text-gray-600 dark:text-gray-300' },
    { label: 'Total Hours', value: fmtHours(sum.totalHours), cls: 'text-indigo-600 dark:text-indigo-400' },
    { label: 'Attendance %', value: `${sum.attendancePct}%`, cls: 'text-teal-600 dark:text-teal-400' },
  ] : [];

  const navBtn = 'inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800';
  const field = 'rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200';

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
        <select
          aria-label="Employee"
          value={employeeId ?? ''}
          onChange={(e) => { setEmployeeId(e.target.value ? Number(e.target.value) : null); setData(null); }}
          className={`${field} min-w-[220px] flex-1 sm:flex-none`}
        >
          <option value="">Select an employee…</option>
          {[...employees].sort((a, b) => (a.name || '').localeCompare(b.name || '')).map((e) => (
            <option key={e.id} value={e.id}>
              {e.name || 'Unnamed'} ({e.employee_code}){e.employment_status && e.employment_status !== 'active' ? ` · ${e.employment_status}` : ''}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <button onClick={() => setMonth(shiftMonth(month, -1))} className={navBtn} title="Previous month">
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>
          <input
            type="month"
            aria-label="Month"
            value={month}
            max={maxMonth}
            onChange={(e) => { if (e.target.value) setMonth(e.target.value > maxMonth ? maxMonth : e.target.value); }}
            className={field}
          />
          <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= maxMonth} className={navBtn} title="Next month">
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!employeeId ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white py-16 text-center dark:border-gray-800 dark:bg-gray-900">
          <UserSearch className="h-8 w-8 text-gray-300 dark:text-gray-600" />
          <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Select an employee to see their monthly attendance.</p>
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-gray-200 bg-white py-16 text-center dark:border-gray-800 dark:bg-gray-900">
          <AlertTriangle className="h-8 w-8 text-rose-400" />
          <p className="text-sm text-gray-600 dark:text-gray-300">{error}</p>
          <button onClick={() => setReload((n) => n + 1)} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">Retry</button>
        </div>
      ) : data && sum ? (
        <>
          {/* Employee + month */}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-base font-bold text-gray-900 dark:text-white">{data.employee.name || 'Unnamed'} · {monthLabel(data.month)}</h2>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {data.employee.employee_code}
              {data.employee.department ? ` · ${data.employee.department}` : ''}
              {data.employee.join_date ? ` · Joined ${formatDateLong(data.employee.join_date)}` : ''}
            </span>
            {data.employee.employment_status && data.employee.employment_status !== 'active' && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">{data.employee.employment_status}</span>
            )}
          </div>

          {data.notJoined ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white py-16 text-center dark:border-gray-800 dark:bg-gray-900">
              <CalendarDays className="h-8 w-8 text-gray-300 dark:text-gray-600" />
              <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Employee had not joined during this month.</p>
              {data.employee.join_date && (
                <p className="text-xs text-gray-400">Joined {formatDateLong(data.employee.join_date)}</p>
              )}
            </div>
          ) : (<>
          {/* Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {cards.map((c) => (
              <div key={c.label} className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{c.label}</p>
                <p className={`mt-0.5 text-lg font-bold ${c.cls}`}>{c.value}</p>
                {c.hint && <p className="text-[11px] text-gray-400">{c.hint}</p>}
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-gray-50/70 px-4 py-2.5 dark:border-gray-800 dark:bg-gray-900/40">
            {LEGEND_STATUSES.map((s) => (
              <span key={s} className={`${chipBase} ${chipClass(s)}`} style={chipStyle(s, settings)}>{statusLabel(s)}</span>
            ))}
            {(Object.keys(KIND_META) as (keyof typeof KIND_META)[]).map((k) => (
              <span key={k} className={`${chipBase} ${KIND_META[k].chip}`}>{KIND_META[k].label}</span>
            ))}
          </div>

          {/* Every date of the month */}
          <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            {!hasRecords && (
              <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
                <CalendarDays className="h-4 w-4 text-gray-400" /> No attendance records this month.
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400 dark:border-gray-800">
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Check In</th>
                    <th className="px-3 py-2.5">Check Out</th>
                    <th className="px-3 py-2.5 text-right">Hours</th>
                    <th className="px-3 py-2.5">HR Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((d) => (
                    <tr key={d.date} className={`border-b border-gray-50 last:border-0 dark:border-gray-800/60 ${d.kind === 'recorded' ? '' : KIND_META[d.kind].row}`}>
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium text-gray-800 dark:text-gray-200">{formatDateLong(d.date)}</td>
                      <td className="px-3 py-2.5"><DayStatus day={d} settings={settings} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-600 dark:text-gray-300">{d.attendance?.check_in ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-600 dark:text-gray-300">{d.attendance?.check_out ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-gray-700 dark:text-gray-200">{fmtHours(d.attendance?.work_hours)}</td>
                      {/* Full note, wrapped (keeps its line breaks); the table scrolls sideways on narrow screens */}
                      <td className="px-3 py-2.5 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                        <div className="min-w-[14rem] max-w-md whitespace-pre-wrap [overflow-wrap:anywhere]">{d.note ?? '—'}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>)}
        </>
      ) : null}
    </div>
  );
}
