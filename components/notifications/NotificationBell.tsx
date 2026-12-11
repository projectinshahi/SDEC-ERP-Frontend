'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Bell, Check, Circle, AlertCircle, MessageSquare, Paperclip, UserPlus, FileText } from 'lucide-react';
import {
  useNotificationsApi, notifyNotificationsChanged, NOTIFICATIONS_CHANGED_EVENT,
  type Notification as AppNotification,
} from '@/lib/api/notifications';
import { useAuth } from '@/lib/hooks/useAuth';
import { useToast } from '@/lib/hooks/useToast';
import { useRouter } from 'next/navigation';
import { notificationTarget, withCurrentModule } from '@/lib/notifications/notificationTarget';
import { formatDistanceToNow } from 'date-fns';
import { io, Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:3001';

/** Per-type icon — shared with the /dashboard/notifications page. */
export function notificationIcon(type: string) {
  switch (type) {
    case 'assignment':
    case 'reassignment':
      return <UserPlus size={16} className="text-blue-500" />;
    case 'status_change':
      return <Circle size={16} className="text-emerald-500" />;
    case 'escalation':
      return <AlertCircle size={16} className="text-rose-500" />;
    case 'discussion':
    case 'mention':
      return <MessageSquare size={16} className="text-amber-500" />;
    case 'attachment':
      return <Paperclip size={16} className="text-gray-500" />;
    default:
      return <FileText size={16} className="text-indigo-500" />;
  }
}

export const NotificationBell = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState('all');

  const { fetchNotifications, markAsRead, markAllAsRead } = useNotificationsApi();
  const { user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);
  // Bumped per load and on user change; a response whose seq is stale is dropped.
  const loadSeqRef = useRef(0);
  const userId = user?.id;

  // Signed-in user changed (logout / login as someone else): drop the previous user's
  // list + count at once and invalidate any request still in flight for them.
  useEffect(() => {
    loadSeqRef.current++;
    setNotifications([]);
    setUnreadCount(0);
  }, [userId]);

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;

    if (user && token) {
      // The list itself is loaded by the [filter, user] effect below (mount + filter
      // change) — loading it here too issued the same request twice on every page.

      // Setup socket connection
      if (!socketRef.current) {
        console.log('[NotificationBell] Connecting to Socket:', SOCKET_URL);
        socketRef.current = io(SOCKET_URL, {
          auth: { token }
        });

        socketRef.current.on('connect', () => {
          console.log('[NotificationBell] Connected to socket server');
        });

        socketRef.current.on('connect_error', (err) => {
          console.error('[NotificationBell] Socket connection error:', err.message);
        });

        socketRef.current.on('new_notification', (newNotif: AppNotification) => {
          console.log('[NotificationBell] Received new notification:', newNotif);
          setNotifications(prev => [newNotif, ...prev]);
          setUnreadCount(prev => prev + 1);
          notifyNotificationsChanged('bell'); // an open Notifications page picks it up too
        });
      }
    }

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [user]);

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
    if (!user || !token) return;
    loadNotifications();
    // The Notifications page marked something read → re-fetch so list + badge match.
    const onChanged = (e: Event) => {
      if ((e as CustomEvent).detail !== 'bell') loadNotifications();
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
  }, [filter, userId]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadNotifications = async () => {
    const seq = ++loadSeqRef.current;
    const data = await fetchNotifications(1, 20, filter);
    if (seq !== loadSeqRef.current) return; // superseded (newer filter/load or user changed)
    setNotifications(data.notifications || []);
    setUnreadCount(data.unreadCount || 0);
  };

  const handleNotificationClick = async (notif: AppNotification) => {
    if (!notif.is_read) {
      await markAsRead(notif.id);
      setNotifications(prev =>
        prev.map(n => n.id === notif.id ? { ...n, is_read: true } : n)
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
      notifyNotificationsChanged('bell');
    }
    setIsOpen(false);

    // Related-card routing (shared with the Notifications page). Navigates only when
    // the user can open the target module/route — the same rule as the route guard.
    const target = notificationTarget(notif, user);
    if (!target) return;
    if (!target.allowed) {
      toast("You don't have access to this item.", 'warning');
      return;
    }
    router.push(target.href);
  };

  const handleMarkAllRead = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await markAllAsRead();
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    setUnreadCount(0);
    notifyNotificationsChanged('bell');
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="clay-btn p-2 relative text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        aria-label="Notifications"
        aria-expanded={isOpen}
      >
        <Bell size={20} />
        {/* Unread COUNT badge. This was previously a bare dot, so the bell showed
            *that* there were unread notifications but never how many. `unreadCount`
            is the backend's true total for this user (a dedicated COUNT query, not
            the length of the loaded page), so it stays correct with pagination.
            "99+" matches the existing badge convention used elsewhere in the app. */}
        {unreadCount > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[var(--clay-surface)]"
            aria-label={`${unreadCount} unread notifications`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        // Phones: pinned under the floating navbar, full width minus a margin, so it
        // can never run off the left edge; sm+: anchored to the bell as before.
        <div className="clay fixed inset-x-3 top-[4.75rem] sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-3 sm:w-96 rounded-2xl z-50 overflow-hidden flex flex-col max-h-[80vh] sm:max-h-[85vh]">
          {/* Header */}
          <div className="shrink-0 px-4 py-3 border-b border-gray-100 dark:border-white/5 flex items-center justify-between bg-[var(--clay-surface-muted)]">
            <h3 className="font-semibold text-gray-900 dark:text-white">Notifications</h3>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 font-medium flex items-center gap-1 transition-colors"
              >
                <Check size={14} />
                Mark all read
              </button>
            )}
          </div>

          {/* Filters */}
          {/* shrink-0: an overflow-x row in a height-capped flex column otherwise collapses */}
          <div className="shrink-0 flex px-4 py-2 gap-2 border-b border-gray-100 dark:border-gray-700/60 overflow-x-auto scrollbar-hide">
            {['all', 'unread', 'assignments', 'status updates'].map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`text-xs px-2.5 py-1.5 rounded-full whitespace-nowrap transition-colors ${filter === f
                  ? 'bg-blue-100 text-blue-700 font-medium dark:bg-blue-900/30 dark:text-blue-400'
                  : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
                  }`}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          {/* List */}
          <div className="overflow-y-auto flex-1">
            {notifications.length === 0 ? (
              <div className="px-4 py-12 text-center text-gray-500 dark:text-gray-400 flex flex-col items-center">
                <Bell size={24} className="mb-2 opacity-50" />
                <p className="text-sm">{filter === 'unread' ? "You're all caught up" : 'No notifications yet'}</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-50 dark:divide-gray-700/50">
                {notifications.map((notif) => (
                  <button
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors flex gap-3 relative ${!notif.is_read ? 'bg-blue-50/30 dark:bg-blue-900/10' : ''
                      }`}
                  >
                    {!notif.is_read && (
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-blue-500 rounded-full" />
                    )}
                    <div className="flex-shrink-0 mt-0.5 w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                      {notificationIcon(notif.type)}
                    </div>
                    <div className="flex-1 min-w-0 pr-2">
                      <p className={`text-sm ${!notif.is_read ? 'font-semibold text-gray-900 dark:text-white' : 'font-medium text-gray-700 dark:text-gray-200'}`}>
                        {notif.title}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2 leading-relaxed">
                        {notif.message}
                      </p>
                      <p className="text-[10px] font-medium text-gray-400 dark:text-gray-500 mt-1.5 uppercase tracking-wider">
                        {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 border-t border-gray-100 dark:border-white/5 bg-[var(--clay-surface-muted)]">
            <button
              onClick={() => {
                setIsOpen(false);
                router.push(withCurrentModule('/dashboard/notifications', user));
              }}
              className="w-full px-4 py-2.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 transition-colors"
            >
              View all
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
