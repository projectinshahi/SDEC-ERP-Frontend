'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Check, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import {
  useNotificationsApi, notifyNotificationsChanged, NOTIFICATIONS_CHANGED_EVENT,
  type Notification,
} from '@/lib/api/notifications';
import { notificationTarget } from '@/lib/notifications/notificationTarget';
import { notificationIcon } from '@/components/notifications/NotificationBell';
import { useAuth } from '@/lib/hooks/useAuth';
import { useToast } from '@/lib/hooks/useToast';
import { classNames } from '@/lib/utils';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'assignments', label: 'Assignments' },
  { key: 'mentions', label: 'Mentions' },
  { key: 'status updates', label: 'Status updates' },
  { key: 'escalations', label: 'Escalations' },
];
const PAGE_SIZE = 20;

/**
 * Notifications — /dashboard/notifications. The signed-in user's OWN notifications
 * (the API scopes every query to the caller). Shared route (SHARED_PREFIXES), so every
 * signed-in user reaches it from any module. Server-side filter + pagination; kept in
 * sync with the navbar bell via NOTIFICATIONS_CHANGED_EVENT.
 */
export default function NotificationsPage() {
  const { user } = useAuth();
  const userId = user?.id;
  const { toast } = useToast();
  const router = useRouter();
  const { fetchNotifications, markAsRead, markAllAsRead } = useNotificationsApi();

  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Notification[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const loadSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    const data = await fetchNotifications(page, PAGE_SIZE, filter);
    if (seq !== loadSeqRef.current) return; // superseded by a newer load or a user change
    const list: Notification[] = data.notifications || [];
    // A page emptied by mark-read (e.g. page 2 of Unread) → back to the first page.
    if (list.length === 0 && page > 1) { setPage(1); return; }
    setItems(list);
    setTotalPages(data.pagination?.totalPages || 0);
    setUnreadCount(data.unreadCount || 0);
    setLoading(false);
  }, [fetchNotifications, page, filter]);

  // Signed-in user changed: never show the previous user's rows, even briefly.
  useEffect(() => {
    loadSeqRef.current++;
    setItems([]);
    setUnreadCount(0);
    setTotalPages(0);
    setPage(1);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    load();
    // The bell marked something read or received a new one → re-fetch.
    const onChanged = (e: Event) => {
      if ((e as CustomEvent).detail !== 'page') load();
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
  }, [load, userId]);

  const open = async (n: Notification) => {
    if (!n.is_read) {
      await markAsRead(n.id);
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      notifyNotificationsChanged('page');
    }
    const target = notificationTarget(n, user);
    if (!target) return;
    if (!target.allowed) {
      toast("You don't have access to this item.", 'warning');
      return;
    }
    router.push(target.href);
  };

  const markAll = async () => {
    if (!(await markAllAsRead())) {
      toast('Could not mark notifications as read. Please try again.', 'error');
      return;
    }
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    setUnreadCount(0);
    notifyNotificationsChanged('page');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-white">
            <Bell className="h-6 w-6 text-indigo-600 dark:text-indigo-400" /> Notifications
          </h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            {unreadCount > 0 ? `${unreadCount} unread` : 'Your personal updates.'}
          </p>
        </div>
        <button
          type="button"
          onClick={markAll}
          disabled={unreadCount === 0}
          className="clay-btn inline-flex items-center justify-center gap-1.5 self-start rounded-xl px-3 py-2 text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
        >
          <Check size={16} /> Mark all as read
        </button>
      </div>

      {/* Filter tabs (underline style; no counts on a server-side list) */}
      <div
        role="tablist"
        aria-label="Notification filter"
        className="flex border-b border-gray-200 dark:border-gray-700/60 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {FILTERS.map((f) => {
          const selected = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => { setFilter(f.key); setPage(1); }}
              className={classNames(
                'shrink-0 px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap focus:outline-none',
                selected
                  ? 'border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400 font-bold bg-white dark:bg-gray-800/40 rounded-t-lg'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200',
              )}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      <div className="clay rounded-2xl overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center py-16 text-gray-400">
            <Loader2 className="h-6 w-6 animate-spin" aria-label="Loading notifications" />
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-16 text-center text-gray-500 dark:text-gray-400 flex flex-col items-center">
            <Bell size={24} className="mb-2 opacity-50" />
            <p className="text-sm">{filter === 'unread' ? "You're all caught up" : 'No notifications yet'}</p>
          </div>
        ) : (
          <div className={classNames('divide-y divide-gray-50 dark:divide-gray-700/50 transition-opacity', loading && 'opacity-60')}>
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => open(n)}
                className={classNames(
                  'w-full text-left px-4 sm:px-6 py-4 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors flex gap-3 relative',
                  !n.is_read && 'bg-blue-50/30 dark:bg-blue-900/10',
                )}
              >
                {!n.is_read && (
                  <span className="absolute left-1.5 sm:left-2.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-blue-500 rounded-full" aria-label="Unread" />
                )}
                <div className="flex-shrink-0 mt-0.5 w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                  {notificationIcon(n.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={classNames('text-sm', !n.is_read ? 'font-semibold text-gray-900 dark:text-white' : 'font-medium text-gray-700 dark:text-gray-200')}>
                    {n.title}
                  </p>
                  <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1 leading-relaxed break-words">
                    {n.message}
                  </p>
                  <p
                    className="text-[10px] font-medium text-gray-400 dark:text-gray-500 mt-1.5 uppercase tracking-wider"
                    title={new Date(n.created_at).toLocaleString()}
                  >
                    {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="clay-btn inline-flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft size={16} /> Prev
          </button>
          <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages || loading}
            className="clay-btn inline-flex items-center gap-1 rounded-xl px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
