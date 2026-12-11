import { useState, useCallback } from 'react';
import { apiClient } from './api-client';

export interface Notification {
  id: number;
  user_id: number;
  type: string;
  title: string;
  message: string;
  entity_type: string;
  entity_id: number;
  /** Target id as text (string ids: projects `prj-…`, Kanban tasks). Prefer over entity_id. */
  entity_key: string | null;
  is_read: boolean;
  created_at: string;
}

/**
 * Same-tab sync between the navbar bell and the /dashboard/notifications page: whoever
 * marks read / mark-all dispatches this, the other re-fetches. `detail` = the sender, so
 * a listener can skip its own events.
 */
export const NOTIFICATIONS_CHANGED_EVENT = 'notifications:changed';

export function notifyNotificationsChanged(source: 'bell' | 'page'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_CHANGED_EVENT, { detail: source }));
  }
}

export const useNotificationsApi = () => {
  const fetchNotifications = useCallback(async (page = 1, limit = 20, filter = 'all') => {
    try {
      const response = await apiClient.get<any>(`/notifications?page=${page}&limit=${limit}&filter=${filter}`);
      return response.data;
    } catch (error) {
      console.error('Error fetching notifications:', error);
      return { notifications: [], pagination: { total: 0, page, limit, totalPages: 0 }, unreadCount: 0 };
    }
  }, []);

  const markAsRead = useCallback(async (id: number) => {
    try {
      const response = await apiClient.patch<any>(`/notifications/${id}/read`);
      return response.data;
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      const response = await apiClient.patch<any>(`/notifications/read-all`);
      return response.data;
    } catch (error) {
      console.error('Error marking all notifications as read:', error);
    }
  }, []);

  return { fetchNotifications, markAsRead, markAllAsRead };
};
