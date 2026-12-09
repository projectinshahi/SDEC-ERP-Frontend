'use client';

import { RefreshCw, AlertCircle, Inbox } from 'lucide-react';
import { Skeleton, SkeletonLine } from '../ui/Skeleton';
import type { StatCardProps } from './StatCard';

/** Pastel clay accent per variant (tile bg + icon colour; the tile's shadow is tinted from the icon colour). */
const ACCENTS: Record<NonNullable<StatCardProps['variant']>, string> = {
  primary: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300',
  info: 'bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300',
  success: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
  warning: 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300',
  danger: 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300',
};

/**
 * Claymorphism metric card for Dashboard Home. Same contract and states as
 * StatCard (loading / error + retry / empty / value) — StatCard itself stays
 * untouched because other pages (project details, lead analytics) use it.
 * Label + icon on top, value below, so it stays readable two-up on phones.
 */
export function ClayStatCard({
  label,
  value,
  change,
  changeText,
  icon: Icon,
  variant = 'primary',
  isLoading = false,
  isError = false,
  isEmpty = false,
  onRetry,
}: StatCardProps) {
  if (isLoading) {
    return (
      <div className="clay rounded-3xl p-4 sm:p-5 h-full" aria-busy="true">
        <div className="flex items-start justify-between gap-3">
          <SkeletonLine width="w-20" height="h-3" className="mt-1" />
          <Skeleton className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl shrink-0" />
        </div>
        <SkeletonLine width="w-16" height="h-8" className="mt-4" />
      </div>
    );
  }

  const isDataEmpty = isEmpty || value === null || value === undefined;

  return (
    <div className="clay clay-lift rounded-3xl p-4 sm:p-5 h-full flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-semibold leading-snug text-gray-500 dark:text-gray-400">{label}</p>
        <span className={`clay-tile w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 ${ACCENTS[variant] ?? ACCENTS.primary}`}>
          <Icon size={20} strokeWidth={2.1} aria-hidden="true" />
        </span>
      </div>

      <div className="mt-auto pt-3">
        {isError ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-medium">
              <AlertCircle size={15} className="shrink-0" />
              <span className="text-xs">Failed to load data</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onRetry();
                }}
                className="clay-sm inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-300 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <RefreshCw size={11} />
                <span>Retry</span>
              </button>
            )}
          </div>
        ) : isDataEmpty ? (
          <div className="flex items-center gap-1.5 text-gray-400 dark:text-gray-500 font-medium">
            <Inbox size={15} className="shrink-0" />
            <span className="text-xs">No data available</span>
          </div>
        ) : (
          <>
            <p className="text-[1.75rem] sm:text-3xl font-bold leading-none tracking-tight tabular-nums text-gray-900 dark:text-gray-50">
              {value}
            </p>
            {(change || changeText) && (
              <p className="mt-2 flex items-center gap-1 text-xs truncate">
                {change && <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">{change}</span>}
                {changeText && <span className="text-gray-500 dark:text-gray-400">{changeText}</span>}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
