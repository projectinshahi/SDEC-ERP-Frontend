'use client';

/**
 * Dashboard Home module panels (Attendance today, Finance). Each panel fetches its
 * own module API, and the page mounts a panel only when the user holds that
 * module's permission — so a user without it never requests, stores or renders
 * the module's data.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CalendarCheck, ChevronRight, RefreshCw, Wallet, type LucideIcon } from 'lucide-react';
import { Skeleton, SkeletonLine } from '../ui/Skeleton';
import { fetchAttendanceSummary, type ApiAttendanceSummary } from '@/lib/api/hr-attendance';
import { fetchFinanceOverview, type FinanceOverview } from '@/lib/api/finance';
import { formatINR } from '@/lib/utils/currency';

interface Metric {
  label: string;
  value: string | number;
  /** Tailwind text colour for the value. */
  tone?: string;
}

interface ClayMetricPanelProps {
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  accent: string;
  /** Module page link; omitted when the user can't open that page. */
  href?: string;
  /** Number of tiles to show while loading. */
  size: number;
  metrics: Metric[] | null;
  isError: boolean;
  onRetry: () => void;
}

function ClayMetricPanel({ id, title, subtitle, icon: Icon, accent, href, size, metrics, isError, onRetry }: ClayMetricPanelProps) {
  return (
    <section className="clay rounded-3xl p-5 sm:p-6 h-full flex flex-col" aria-labelledby={id} aria-busy={!metrics && !isError}>
      <div className="flex items-center gap-3 mb-4">
        <span className={`clay-tile w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${accent}`}>
          <Icon size={17} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-base font-semibold text-gray-900 dark:text-gray-50">{title}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>
        </div>
        {href && (
          <Link
            href={href}
            aria-label={`Open ${title}`}
            className="clay-btn p-2 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        )}
      </div>

      {isError ? (
        <div className="clay-inset rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 text-xs font-medium">
            <AlertCircle size={15} className="shrink-0" /> Failed to load data
          </span>
          <button
            type="button"
            onClick={onRetry}
            className="clay-sm inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-300 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <RefreshCw size={11} />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        // Two-up on phones (an odd last tile takes the full row); one row from sm up.
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(5rem,1fr))] [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1">
          {(metrics ?? Array.from({ length: size }, () => null)).map((m, i) =>
            m ? (
              <div key={m.label} className="clay-inset rounded-2xl px-3 py-3 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 truncate">{m.label}</p>
                <p className={`mt-1 text-lg sm:text-xl font-bold tabular-nums truncate ${m.tone ?? 'text-gray-900 dark:text-gray-50'}`}>{m.value}</p>
              </div>
            ) : (
              <div key={i} className="clay-inset rounded-2xl px-3 py-3">
                <SkeletonLine width="w-14" height="h-3" />
                <Skeleton className="mt-2 h-6 w-12 rounded-lg" />
              </div>
            ),
          )}
        </div>
      )}
    </section>
  );
}

/** Same loading/error/retry contract as the other dashboard widgets. */
function useModuleData<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [isError, setIsError] = useState(false);
  useEffect(() => {
    let live = true;
    fetcher().then((d) => live && setData(d), () => live && setIsError(true));
    return () => {
      live = false;
    };
  }, [fetcher]);
  const load = useCallback(() => {
    setIsError(false);
    setData(null);
    fetcher().then(setData, () => setIsError(true));
  }, [fetcher]);
  return { data, isError, load };
}

/** Local calendar day (attendance dates are calendar days, not instants). */
function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const fetchToday = () => fetchAttendanceSummary(todayYmd());

/** Requires hr.attendance.view — the same key GET /hr/attendance/summary enforces. */
export function AttendanceTodayPanel({ href }: { href?: string }) {
  const { data, isError, load } = useModuleData<ApiAttendanceSummary>(fetchToday);
  const metrics = data && [
    { label: 'Present', value: data.present ?? 0, tone: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Late', value: (data.late ?? 0) + (data.late_after_lunch ?? 0), tone: 'text-amber-600 dark:text-amber-400' },
    { label: 'Half day', value: data.half_day ?? 0 },
    { label: 'On leave', value: (data.leave_full_day ?? 0) + (data.leave_half_day ?? 0), tone: 'text-sky-600 dark:text-sky-400' },
    { label: 'Absent', value: data.absent ?? 0, tone: 'text-rose-600 dark:text-rose-400' },
  ];
  return (
    <ClayMetricPanel
      id="attendance-today-title"
      title="Attendance"
      subtitle="Recorded today"
      icon={CalendarCheck}
      accent="bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300"
      href={href}
      size={5}
      metrics={metrics}
      isError={isError}
      onRetry={load}
    />
  );
}

/** Requires finance.dashboard.view / finance.reports.view / finance.view — GET /finance/overview's gate. Shows totals only. */
export function FinanceSummaryPanel({ href }: { href?: string }) {
  const { data, isError, load } = useModuleData<FinanceOverview>(fetchFinanceOverview);
  const metrics = data && [
    { label: 'Income', value: formatINR(data.totalIncome), tone: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Expenses', value: formatINR(data.totalExpenses), tone: 'text-rose-600 dark:text-rose-400' },
    {
      label: 'Net profit',
      value: formatINR(data.netProfit),
      tone: data.netProfit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-gray-900 dark:text-gray-50',
    },
  ];
  return (
    <ClayMetricPanel
      id="finance-summary-title"
      title="Finance"
      subtitle={data ? `${data.transactionCount} transactions recorded` : 'All recorded transactions'}
      icon={Wallet}
      accent="bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
      href={href}
      size={3}
      metrics={metrics}
      isError={isError}
      onRetry={load}
    />
  );
}
