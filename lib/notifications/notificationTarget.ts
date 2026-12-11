import type { Notification } from '@/lib/api/notifications';
import {
  getModuleAccess, isSharedPath, moduleForPath, resolveModule, withModuleContext,
  type ModuleAccessUser,
} from '@/lib/permissions/moduleAccess';
import { hasAnyPermission, isSuperAdmin } from '@/lib/permissions/permission.utils';
import { permissionsForPath } from '@/lib/sidebar/sidebar.config';

/**
 * Can this user open `href`? The SAME rule the dashboard shell enforces
 * (components/Layout.tsx): module isolation (shared routes exempt) AND the route's
 * sidebar permission from permissionsForPath (SuperAdmin/Admin bypass). For shared
 * routes the permission also applies, exactly like the sidebar's global items and the
 * Notice page guard. No notification-specific permission rules.
 */
export function canAccessPath(user: ModuleAccessUser | null | undefined, href: string): boolean {
  if (!user) return false;
  const path = href.split('?')[0];
  const perms = permissionsForPath(path);
  const permitted = perms.length === 0 || isSuperAdmin(user.roleName ?? '') || hasAnyPermission(user.permissions ?? [], perms);
  return permitted && (isSharedPath(path) || getModuleAccess(user)[moduleForPath(path)]);
}

/** Append the module the user is currently in, so a shared route keeps that sidebar. Client-only. */
export function withCurrentModule(href: string, user: ModuleAccessUser | null | undefined): string {
  const mod = resolveModule(window.location.pathname, new URLSearchParams(window.location.search).get('module'), getModuleAccess(user));
  return withModuleContext(href, mod);
}

export interface NotificationTarget {
  href: string;
  /** false → the user can't open it: don't navigate, tell them instead. */
  allowed: boolean;
}

/** First accessible candidate; when none is, the first one with allowed=false. */
function pick(user: ModuleAccessUser | null | undefined, ...hrefs: string[]): NotificationTarget {
  const ok = hrefs.find((h) => canAccessPath(user, h));
  return { href: ok ?? hrefs[0], allowed: !!ok };
}

/**
 * Where a notification's click should go, driven by its OWN entity_type + target id
 * (`entity_key` — text, covers string ids like Projects `prj-…` and Kanban tasks —
 * falling back to the numeric `entity_id`; 0 means "no target"). null = no navigation
 * (no usable id, legacy `discussion`, or an unmapped type). Client-only (my_task reads
 * the current location to keep the module context).
 */
export function notificationTarget(
  notif: Pick<Notification, 'entity_type' | 'entity_id' | 'entity_key'>,
  user: ModuleAccessUser | null | undefined,
): NotificationTarget | null {
  const raw = notif.entity_key ?? (notif.entity_id ? String(notif.entity_id) : null);
  const key = raw ? encodeURIComponent(raw) : null;
  switch (notif.entity_type) {
    case 'blocker':
      return pick(user, key ? `/dashboard/blockers?blockerId=${key}` : '/dashboard/blockers');
    case 'bug':
      return pick(user, key ? `/dashboard/bugs?bugId=${key}` : '/dashboard/bugs');
    case 'my_task':
      return pick(user, withCurrentModule(key ? `/dashboard/my-tasks?taskId=${key}` : '/dashboard/my-tasks', user));
    case 'lead':
      // Reminder / lead notifications open the Opportunity they belong to.
      return key ? pick(user, `/dashboard/sales/pipeline/${key}`) : null;
    case 'deal':
      return key ? pick(user, `/dashboard/sales/deals/${key}`) : null;
    case 'marketing_content':
      return key ? pick(user, `/dashboard/marketing/content/${key}`) : null;
    case 'target':
      return key ? pick(user, `/dashboard/sales/targets/${key}`) : null;
    case 'project':
      // Legacy rows carry entity_id 0 and no key → the list, never /projects/0.
      return pick(user, key ? `/dashboard/projects/${key}` : '/dashboard/projects');
    case 'ticket':
      // One tickets table serves Development and Sales and the notification has no
      // module discriminator, so open whichever Tickets page the user can reach.
      // Neither page supports a ticket deep-link.
      return pick(user, '/dashboard/tickets', '/dashboard/sales/tickets');
    case 'task':
      // Development Kanban task: the board page has no task deep-link (only boardId).
      return pick(user, '/dashboard/tasks');
    case 'leave':
      return pick(user, '/dashboard/hr/leave');
    case 'finance_expense':
      return pick(user, key ? `/dashboard/marketing/expenses?expense=${key}` : '/dashboard/marketing/expenses');
    case 'marketing_asset_request':
      return pick(user, '/dashboard/marketing/assets');
    case 'report':
      // Scheduled-report notifications (entity_id = schedule id).
      return pick(user, '/dashboard/sales/reports/scheduler');
    case 'meeting':
      return pick(user, '/dashboard/meetings');
    case 'team':
      return pick(user, '/dashboard/sales/teams');
    case 'incentive':
      return pick(user, '/dashboard/sales/incentives');
    case 'discussion':
      return null; // legacy rows, entity_id 0 — nothing to open
    default:
      // Unknown/legacy type: don't navigate to a guessed route, but surface it.
      console.warn('[notifications] No route mapped for entity_type:', notif.entity_type);
      return null;
  }
}
