/**
 * Top-level module isolation.
 *
 * The ERP is split into separate "products": Development, Sales, User Management
 * and (SuperAdmin only) the Master Dashboard. This module is the single source of
 * truth for:
 *   • which top-level modules a user may access (role + RBAC permissions), and
 *   • which top-level module a route / sidebar item belongs to.
 *
 * Used by the role-based entry screen (/modules), the dashboard layout guard, and
 * the module-aware sidebar so navigation, routes and menus never overlap.
 */

import type { ModuleName } from './permission.types';

export type TopModule = 'development' | 'sales' | 'user' | 'master' | 'hr' | 'finance' | 'marketing';

export interface ModuleAccessUser {
  roleName?: string;
  role?: string;
  permissions?: string[];
}

export const MODULE_LABELS: Record<TopModule, string> = {
  development: 'Development',
  sales: 'Sales',
  user: 'User Management',
  master: 'Master Dashboard',
  hr: 'HR',
  finance: 'Finance',
  marketing: 'Marketing',
};

/**
 * Each module's own dashboard — where "Dashboard"/"Home" navigation inside that
 * module must land. `/dashboard` is the DEVELOPMENT dashboard, so linking to it
 * from a Sales page drops the user into another module (the bug this fixes).
 * Pair with `moduleForPath` to resolve it from the current route.
 */
export const MODULE_HOME: Record<TopModule, string> = {
  development: '/dashboard',
  sales: '/dashboard/sales',
  user: '/dashboard/user-management',
  master: '/master-dashboard',
  hr: '/dashboard/hr',
  finance: '/dashboard/finance',
  marketing: '/dashboard/marketing',
};

/** Lower-cases and strips spaces/underscores/hyphens so "Super Admin" === "superadmin". */
export function normalizeRole(value?: string | null): string {
  return (value || '').toLowerCase().replace(/[\s_-]/g, '');
}

/**
 * DATA-DRIVEN module registry — the single source of truth for which modules
 * exist and which permission prefix(es) make each one visible. The Modules page
 * and the route-level `getModuleAccess` BOTH derive from this list, so adding a
 * future module (HR, Finance, CRM, Inventory, …) is a one-line registry change
 * with NO hardcoded visibility logic anywhere else.
 *
 * Visibility rule (see `isModuleVisible`): a module is shown iff the user holds
 * AT LEAST ONE permission whose key starts with one of `prefixes`. SuperAdmin
 * sees every module; the global-admin bypass covers the live core modules.
 */
export interface AppModuleDef {
  /** Stable key. Core modules reuse the TopModule names; future ones add new keys. */
  key: TopModule | 'hr' | 'finance' | 'crm' | 'inventory' | 'mytasks';
  title: string;
  description: string;
  /** lucide-react icon name, resolved to a component on the Modules page. */
  icon: string;
  accent: 'indigo' | 'emerald' | 'blue' | 'violet' | 'amber' | 'rose' | 'cyan';
  /** Permission key prefixes; holding ANY permission under one makes it visible. */
  prefixes: string[];
  /** Master Dashboard: visible to SuperAdmin only, never via prefixes. */
  superAdminOnly?: boolean;
  /** The route-guard TopModule + landing fallback (omitted for not-yet-built modules). */
  topModule?: TopModule;
  fallbackHref?: string;
  /** Built but not yet routed → card shows "Coming soon" and is non-navigable. */
  future?: boolean;
  /**
   * GLOBAL utility module — available to EVERY authenticated user, exactly like the
   * `global: true` sidebar items (My Tasks / Notice / My Attendance). Visibility is
   * not permission-prefix driven, and it is NOT part of any module's sidebar tree,
   * so it routes straight to `fallbackHref`. Data inside stays permission-scoped.
   */
  global?: boolean;
}

export const APP_MODULES: AppModuleDef[] = [
  {
    key: 'master', title: 'Master Dashboard', icon: 'ShieldCheck', accent: 'indigo',
    description: 'Enterprise-wide analytics, oversight, reporting & admin controls.',
    prefixes: [], superAdminOnly: true, topModule: 'master', fallbackHref: '/master-dashboard',
  },
  {
    key: 'sales', title: 'Sales', icon: 'Briefcase', accent: 'emerald',
    description: 'Leads, pipeline, deals & CRM.',
    prefixes: ['sales.'], topModule: 'sales', fallbackHref: '/dashboard/sales',
  },
  {
    key: 'development', title: 'Development', icon: 'Code2', accent: 'blue',
    description: 'Projects, boards, tasks & sprints.',
    prefixes: ['dashboard.', 'project.', 'task.', 'sprints.', 'bugs.', 'blockers.', 'meetings.', 'tickets.'],
    topModule: 'development', fallbackHref: '/dashboard',
  },
  {
    key: 'user', title: 'User Management', icon: 'Users', accent: 'violet',
    description: 'Users, roles & permissions.',
    prefixes: ['user.', 'role.'], topModule: 'user', fallbackHref: '/dashboard/user-management',
  },
  // Future modules — visible once a role is granted any of their permissions.
{
  key: 'hr',
  title: 'HR',
  icon: 'UserCog',
  accent: 'amber',
  description: 'Employees, leave & attendance.',
  prefixes: ['hr.'],
  topModule: 'hr',
  // HR module home. The actual landing is permission-aware via firstAccessibleHref:
  // users with dashboard access open /dashboard/hr; others land on their first
  // permitted tab (e.g. Leave). Matches the Sales/Development pattern.
  fallbackHref: '/dashboard/hr',
},
  {
    // Finance is a first-class, independent ERP module (same architecture as
    // Sales / Development): visible when the user holds ANY `finance.*` permission
    // (SuperAdmin/Admin bypass), and it opens on its own /dashboard/finance route.
    key: 'finance', title: 'Finance', icon: 'Wallet', accent: 'rose',
    description: 'Invoices, billing & expenses.',
    prefixes: ['finance.'], topModule: 'finance', fallbackHref: '/dashboard/finance',
  },
  {
    // Marketing is a first-class ERP module (same architecture as Sales/Finance):
    // visible when the user holds ANY `marketing.*` permission (SuperAdmin/Admin
    // bypass), opening on its own /dashboard/marketing route.
    key: 'marketing', title: 'Marketing', icon: 'Megaphone', accent: 'cyan',
    description: 'Campaigns, leads, content & analytics.',
    prefixes: ['marketing.'], topModule: 'marketing', fallbackHref: '/dashboard/marketing',
  },
  {
    // My Tasks — the standalone personal-task workspace. Mirrors its EXISTING
    // sidebar registration (module: null + global: true + no permission), so the
    // card is offered to every authenticated user and can never be hidden by a
    // missing permission. No `topModule`: it is not part of any module's sidebar
    // tree, so it opens directly on its own existing route.
    key: 'mytasks', title: 'My Tasks', icon: 'ListTodo', accent: 'indigo',
    description: 'Your personal tasks, discussions & attachments.',
    prefixes: ['mytasks.'], global: true, fallbackHref: '/dashboard/my-tasks',
  },
];

/**
 * Is a single registry module visible to this user?
 *   • SuperAdmin            → every module.
 *   • superAdminOnly module → only SuperAdmin.
 *   • global Admin          → every LIVE core module (mirrors backend isGlobalAdmin;
 *                             future modules still require an explicit permission).
 *   • everyone else         → holds ≥1 permission under the module's prefixes.
 */
export function isModuleVisible(user: ModuleAccessUser | null | undefined, m: AppModuleDef): boolean {
  const perms = user?.permissions ?? [];
  const r = normalizeRole(user?.roleName) || normalizeRole(user?.role);
  const isSuper = r === 'superadmin';
  if (isSuper) return true;
  if (m.superAdminOnly) return false;
  if (m.global) return true; // global utility (My Tasks): every authenticated user
  if ((r === 'admin') && !m.future) return true; // global admin bypass for live core modules
  return m.prefixes.some((pre) => perms.some((p) => p.startsWith(pre)));
}

/** Every module (core + future) the user may see — used by the Modules entry page. */
export function visibleModules(user: ModuleAccessUser | null | undefined): AppModuleDef[] {
  return APP_MODULES.filter((m) => isModuleVisible(user, m));
}

/**
 * The four top-level route-guard booleans, DERIVED from the registry so the
 * route guards and the Modules page can never drift. Behaviour is identical to
 * the previous hand-written version (SuperAdmin → master; global admin → all
 * core; otherwise permission-prefix driven).
 */
export function getModuleAccess(user: ModuleAccessUser | null | undefined): Record<TopModule, boolean> {
  const perms = user?.permissions ?? [];
  const isEmpSelfService = perms.includes('hr.leave.self') && !perms.includes('hr.view');

  if (isEmpSelfService) {
    return {
      master: false,
      sales: false,
      development: false,
      user: false,
      hr: true,
      finance: false,
      marketing: false,
    };
  }

  const result = {} as Record<TopModule, boolean>;
  for (const m of APP_MODULES) {
    // Global utility modules have no TopModule route guard — skip them so they
    // never add a stray key to this Record.
    if (!m.topModule) continue;
    if (m.key in result) continue; // skip duplicate keys (e.g. 'hr' appears in TopModule union)
    result[m.key as TopModule] = isModuleVisible(user, m);
  }
  // Ensure every TopModule key exists even if no registry entry matched
  for (const k of ['master', 'development', 'sales', 'user', 'hr', 'finance', 'marketing'] as TopModule[]) {
    if (!(k in result)) result[k] = false;
  }
  return result;
}

/** The first module (in priority order) the user can access — used as a landing fallback. */
/**
 * Does this user take part in the effort-points system (My Task estimated points,
 * assigned/completed points)? Points are a Development-side concept, so the answer
 * is simply "can they reach the Development module" — reusing the existing access
 * map rather than matching role strings, so a renamed role can't silently break it.
 * A Sales-only user gets false and never sees points anywhere.
 */
export function usesTaskPoints(user: ModuleAccessUser | null | undefined): boolean {
  return getModuleAccess(user).development;
}

export function primaryModule(access: Record<TopModule, boolean>): TopModule | null {
  return (['master', 'development', 'sales', 'user', 'hr', 'finance'] as TopModule[]).find((m) => access[m]) ?? null;
}

/** Routes that are shared across modules and must NOT be module-gated. */
const SHARED_PREFIXES = ['/dashboard/profile', '/change-password', '/dashboard/my-tasks', '/dashboard/notice', '/dashboard/my-attendance', '/dashboard/notifications'];
export function isSharedPath(pathname: string): boolean {
  return SHARED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

/** The top-level module that owns a given route. */
export function moduleForPath(pathname: string): TopModule {
  if (pathname.startsWith('/master-dashboard')) return 'master';
  if (pathname.startsWith('/dashboard/user-management')) return 'user';
  if (pathname.startsWith('/dashboard/sales')) return 'sales';
  if (pathname.startsWith('/dashboard/hr')) return 'hr';
  if (pathname.startsWith('/dashboard/finance')) return 'finance';
  if (pathname.startsWith('/dashboard/marketing')) return 'marketing';
  return 'development';
}

/** The top-level module a sidebar item belongs to (for isolation). */
export function groupForModule(module?: ModuleName | null): TopModule {
  if (module === 'sales') return 'sales';
  if (module === 'user' || module === 'role') return 'user';
  if (module === 'hr') return 'hr';
  if (module === 'finance') return 'finance';
  if (module === 'marketing') return 'marketing';
  return 'development';
}

/**
 * The module context a route should render in — used by the layout shell, sidebar
 * and breadcrumb. A SHARED page (My Tasks, Notice) belongs to no module by its path,
 * so without help it always defaulted to the user's PRIMARY module — which is why
 * clicking "My Tasks" from Sales dropped a dev-primary user into Development. The
 * origin module now travels in the `?module=` query param (added by the links that
 * navigate to shared pages); we honor it only when the user genuinely has access to
 * that module, else fall back to their primary module. Non-shared routes still
 * resolve purely by path prefix.
 */
export function resolveModule(
  pathname: string,
  moduleParam: string | null | undefined,
  access: Record<TopModule, boolean>,
): TopModule {
  if (isSharedPath(pathname)) {
    if (moduleParam && Object.prototype.hasOwnProperty.call(MODULE_LABELS, moduleParam) && access[moduleParam as TopModule]) {
      return moduleParam as TopModule;
    }
    return primaryModule(access) ?? 'development';
  }
  return moduleForPath(pathname);
}

/** Append the origin module to a shared-route href so navigation preserves context. */
export function withModuleContext(href: string, module: TopModule): string {
  return `${href}${href.includes('?') ? '&' : '?'}module=${module}`;
}
