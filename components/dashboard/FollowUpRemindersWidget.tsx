'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Clock, AlertTriangle, CalendarClock, CheckCircle2, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/Button';
import { useToast } from '@/lib/hooks/useToast';
import { fetchMyFollowUps, completeFollowUp } from '@/lib/api/leadQualification';
import type { MyFollowUps, FollowUp } from '@/lib/types/leadQualification';

type Bucket = 'overdue' | 'today' | 'upcoming';

const BUCKETS: { key: Bucket; label: string; icon: React.ComponentType<{ className?: string; size?: number }>; tone: string }[] = [
  { key: 'overdue', label: 'Overdue', icon: AlertTriangle, tone: 'text-rose-600 dark:text-rose-400' },
  { key: 'today', label: "Today's Follow-ups", icon: Clock, tone: 'text-amber-600 dark:text-amber-400' },
  { key: 'upcoming', label: 'Upcoming', icon: CalendarClock, tone: 'text-blue-600 dark:text-blue-400' },
];

function dueLabel(iso: string): string {
  const d = new Date(iso);
  // Reminders carry a time of day now, so "12 Aug" alone can't tell the owner
  // whether it's the 10:00 or the 15:30 follow-up.
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * Dashboard widget surfacing the current user's follow-up reminders bucketed
 * into Overdue / Today / Upcoming, with one-click completion. Loading it also
 * triggers due/overdue notifications server-side.
 */
export function FollowUpRemindersWidget() {
  const { toast } = useToast();
  const [data, setData] = useState<MyFollowUps | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [completingId, setCompletingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      setIsError(false);
      setData(await fetchMyFollowUps());
    } catch {
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleComplete = async (id: number) => {
    try {
      setCompletingId(id);
      await completeFollowUp(id);
      toast('Follow-up completed', 'success');
      await load();
    } catch (error: any) {
      toast(error?.message || 'Failed to complete follow-up', 'error');
    } finally {
      setCompletingId(null);
    }
  };

  const totalCount = data?.counts ? data.counts.overdue + data.counts.today + data.counts.upcoming : 0;

  const renderItem = (fu: FollowUp) => (
    <div key={fu.id} className="clay-inset flex items-start justify-between gap-3 p-3 rounded-2xl">
      <div className="min-w-0">
        <Link
          href={fu.leadId ? `/dashboard/sales/pipeline/${fu.leadId}` : '#'}
          className="text-sm font-medium text-gray-800 dark:text-gray-100 hover:text-indigo-600 dark:hover:text-indigo-300 break-words"
        >
          {fu.title}
        </Link>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          {fu.lead?.customer?.company || fu.lead?.title || ''} · due {dueLabel(fu.scheduledDate)}
        </p>
      </div>
      <button
        onClick={() => handleComplete(fu.id)}
        disabled={completingId === fu.id}
        className="clay-btn shrink-0 p-1.5 text-gray-400 hover:text-emerald-600 dark:text-gray-500 dark:hover:text-emerald-400 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        title="Mark complete"
        aria-label="Mark complete"
      >
        <CheckCircle2 size={18} />
      </button>
    </div>
  );

  return (
    <section className="clay rounded-3xl h-full flex flex-col min-w-0" aria-labelledby="follow-ups-title">
      <div className="flex items-center justify-between gap-3 px-5 sm:px-6 pt-5 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="clay-tile w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300">
            <Clock size={17} aria-hidden="true" />
          </span>
          <h2 id="follow-ups-title" className="text-base font-semibold text-gray-900 dark:text-gray-50">Follow-up Reminders</h2>
          {totalCount > 0 && (
            <span className="clay-inset text-xs font-semibold text-indigo-600 dark:text-indigo-300 px-2.5 py-0.5 rounded-full tabular-nums">
              {totalCount}
            </span>
          )}
        </div>
        <button
          onClick={load}
          className="clay-btn p-2 text-gray-400 hover:text-indigo-600 dark:text-gray-500 dark:hover:text-indigo-300 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          title="Refresh"
          aria-label="Refresh follow-ups"
        >
          <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="px-5 sm:px-6 pb-6 space-y-5 max-h-[420px] overflow-y-auto">
        {isLoading ? (
          <p className="text-sm text-gray-500">Loading reminders…</p>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center py-8 gap-2">
            <AlertTriangle size={24} className="text-rose-500" />
            <p className="text-sm text-gray-500">Failed to load reminders</p>
            <Button size="sm" variant="secondary" onClick={load}>Retry</Button>
          </div>
        ) : totalCount === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 gap-2">
            <Inbox size={24} className="text-gray-400" />
            <p className="text-sm text-gray-500">No follow-ups scheduled. You&apos;re all caught up.</p>
          </div>
        ) : (
          BUCKETS.map(({ key, label, icon: Icon, tone }) => {
            const items = data?.[key] ?? [];
            if (items.length === 0) return null;
            return (
              <div key={key}>
                <div className={`flex items-center gap-2 mb-2 text-xs font-bold uppercase tracking-wide ${tone}`}>
                  <Icon size={14} />
                  {label}
                  <span className="text-gray-400">({items.length})</span>
                </div>
                <div className="space-y-2">{items.map(renderItem)}</div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
