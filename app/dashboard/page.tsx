'use client';

import { useState, useEffect } from 'react';
import { BarChart3, Users, CheckSquare, CheckCircle2, Bug, Briefcase, ChevronRight, LayoutDashboard, ShieldCheck, UserCog, Zap } from 'lucide-react';
import { fetchGlobalAnalytics } from '@/lib/api/projects';
import { fetchActivityFeed } from '@/lib/api/activity';
import { ClayStatCard } from '@/components/dashboard/ClayStatCard';
import { ActivityFeed } from '@/components/dashboard/ActivityFeed';
import { FollowUpRemindersWidget } from '@/components/dashboard/FollowUpRemindersWidget';
import { AttendanceTodayPanel, FinanceSummaryPanel } from '@/components/dashboard/ModuleSummaryPanels';
import { ActivityLog } from '@/lib/api/activity';
import { usePermissions } from '@/lib/hooks/usePermissions';
import { useAuth } from '@/lib/hooks/useAuth';
import { permissionsForPath } from '@/lib/sidebar/sidebar.config';
import type { PermissionKey } from '@/lib/permissions/permission.types';

/**
 * Dashboard Home widget → permission map. Every key is the one the widget's own
 * API enforces server-side, so a widget is shown exactly when its data is
 * readable, and a user without the key never requests or renders that data.
 *   Total Projects, Team Members ........ project.view   (GET /projects/global/analytics, per metric)
 *   Total / Active / Completed Tasks .... task.read      (same endpoint)
 *   Open Bugs ........................... bugs.read      (same endpoint)
 *   Attendance today .................... hr.attendance.view  (GET /hr/attendance/summary)
 *   Finance ............................. finance.dashboard.view | finance.reports.view | finance.view (GET /finance/overview)
 *       — not interchangeable keys, but each explicitly grants these totals: the route
 *       names all three, Reports shows the same Income/Expenses/Net totals, and
 *       finance.view ⇒ finance.*.view. Other finance keys (income/expenses/
 *       transactions/settings) do NOT, and the route rejects them.
 *   Follow-up Reminders ................. sales.followups.view (GET /sales/follow-ups/my)
 *   Recent Activity ..................... per row, filtered server-side by its module's key
 *   Quick Access links .................. the destination's read key
 */
const FINANCE_KEYS: PermissionKey[] = ['finance.dashboard.view', 'finance.reports.view', 'finance.view'];

const QUICK_LINKS: { href: string; label: string; icon: typeof UserCog; accent: string; perms: PermissionKey[] }[] = [
  { href: '/dashboard/user-management', label: 'User Management', icon: UserCog, accent: 'bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300', perms: ['user.read', 'role.read'] },
  { href: '/dashboard/tasks', label: 'View Tasks', icon: CheckSquare, accent: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300', perms: ['task.read'] },
  { href: '/dashboard/user-management/roles', label: 'Manage Roles', icon: ShieldCheck, accent: 'bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300', perms: ['role.read'] },
];

const STAT_CARDS = [
  { key: 'totalProjects', label: 'Total Projects', icon: Briefcase, variant: 'primary', perm: 'project.view' },
  { key: 'totalTasks', label: 'Total Tasks', icon: BarChart3, variant: 'info', perm: 'task.read' },
  { key: 'activeTasks', label: 'Active Tasks', icon: CheckSquare, variant: 'success', perm: 'task.read' },
  { key: 'completedTasks', label: 'Completed Tasks', icon: CheckCircle2, variant: 'warning', perm: 'task.read' },
  { key: 'openBugs', label: 'Open Bugs', icon: Bug, variant: 'danger', perm: 'bugs.read' },
  { key: 'teamMembers', label: 'Team Members', icon: Users, variant: 'primary', perm: 'project.view' },
] as const;

/**
 * Dashboard page - main overview of the system
 */
export default function DashboardPage() {
  const { hasPermission: cachedHas, hasAnyPermission: cachedHasAny, isSuperAdmin } = usePermissions();
  // Decide module widgets only on permissions /auth/me has confirmed this load, so a
  // permission revoked since the last visit never flashes its widget or calls its API.
  const { permissionsVerified, user } = useAuth();
  const hasPermission = (key: PermissionKey) => permissionsVerified && cachedHas(key);
  const hasAnyPermission = (keys: PermissionKey[]) => permissionsVerified && cachedHasAny(keys);

  const statCards = STAT_CARDS.filter((c) => hasPermission(c.perm));
  const canStats = statCards.length > 0;
  const canAttendance = hasPermission('hr.attendance.view');
  const canFinance = hasAnyPermission(FINANCE_KEYS);
  const canFollowUps = hasPermission('sales.followups.view');
  const quickLinks = QUICK_LINKS.filter((l) => hasAnyPermission(l.perms));
  const hasAnalytics = canStats || canAttendance || canFinance;

  // Module-page links on the panels, only where the user can open the page.
  const canOpen = (href: string) => {
    const perms = permissionsForPath(href);
    return perms.length === 0 || hasAnyPermission(perms);
  };
  const financeHref = canOpen('/dashboard/finance') ? '/dashboard/finance'
    : canOpen('/dashboard/finance/reports') ? '/dashboard/finance/reports' : undefined;

  // Dashboard Stats (only the metric keys the server returned for this user)
  const [stats, setStats] = useState<Record<string, number>>({});
  const [isStatsLoading, setIsStatsLoading] = useState<boolean>(true);
  const [isStatsError, setIsStatsError] = useState<boolean>(false);

  // Activity Feed States. Rows are tagged with the verified access (role + permissions)
  // they were fetched under and shown only while that access still holds: a change —
  // e.g. a revoke picked up on window focus — hides them at once and refetches.
  const accessKey = permissionsVerified ? `${user?.roleName ?? ''}|${(user?.permissions ?? []).join(',')}` : '';
  const [activities, setActivities] = useState<{ key: string; rows: ActivityLog[] }>({ key: '', rows: [] });
  const [isActivitiesLoading, setIsActivitiesLoading] = useState<boolean>(true);
  const [isActivitiesError, setIsActivitiesError] = useState<boolean>(false);

  // Fetch Dashboard Stats (retry)
  const getStatsData = async () => {
    try {
      setIsStatsLoading(true);
      setIsStatsError(false);
      setStats((await fetchGlobalAnalytics()) || {});
    } catch (error) {
      setIsStatsError(true);
    } finally {
      setIsStatsLoading(false);
    }
  };

  // Fetch Recent Activities
  const getActivitiesData = async () => {
    const key = accessKey;
    try {
      setIsActivitiesLoading(true);
      setIsActivitiesError(false);
      const realActivities = await fetchActivityFeed();
      setActivities({ key, rows: Array.isArray(realActivities) ? realActivities : [] });
    } catch (error) {
      console.error('Failed to fetch activity feed:', error);
      setIsActivitiesError(true);
    } finally {
      setIsActivitiesLoading(false);
    }
  };

  useEffect(() => {
    if (!accessKey) return;
    let live = true;
    fetchActivityFeed()
      .then(
        (rows) => live && setActivities({ key: accessKey, rows: Array.isArray(rows) ? rows : [] }),
        () => live && setIsActivitiesError(true),
      )
      .finally(() => live && setIsActivitiesLoading(false));
    return () => {
      live = false;
    };
  }, [accessKey]);

  // Stats are requested only by a user who may see at least one metric.
  useEffect(() => {
    if (!canStats) return;
    let live = true;
    fetchGlobalAnalytics()
      .then((data) => live && setStats(data || {}), () => live && setIsStatsError(true))
      .finally(() => live && setIsStatsLoading(false));
    return () => {
      live = false;
    };
  }, [canStats]);

  // Fill rows without holes: 3-up on desktop, 2×2 for four, odd last card spans.
  const lgBasis = statCards.length === 4 ? 'lg:basis-[calc(50%-0.625rem)]' : 'lg:basis-[calc(33.333%-0.834rem)]';

  return (
    <>
      {/* Page Header */}
      <section className="mb-6 sm:mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600 dark:text-indigo-400">Overview</p>
        <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-50">Global Dashboard</h1>
        <p className="mt-1.5 text-sm sm:text-base text-gray-600 dark:text-gray-400">Here&apos;s an overview of the modules you can access.</p>
      </section>

      {!permissionsVerified ? (
        // Neutral placeholder while permissions are confirmed (no module names).
        <div aria-busy="true" className="flex flex-wrap gap-3 sm:gap-5 mb-6 sm:mb-8">
          {[0, 1, 2].map((i) => (
            <div key={i} className="grow min-w-0 basis-[calc(50%-0.375rem)] sm:basis-[calc(50%-0.625rem)] lg:basis-[calc(33.333%-0.834rem)]">
              <ClayStatCard label="" value={0} icon={LayoutDashboard} isLoading />
            </div>
          ))}
        </div>
      ) : hasAnalytics ? (
        <>
          {/* Statistics Cards */}
          {canStats && (
            <section aria-label="Key metrics" className="flex flex-wrap gap-3 sm:gap-5 mb-6 sm:mb-8">
              {statCards.map((card) => (
                <div key={card.key} className={`grow min-w-0 basis-[calc(50%-0.375rem)] sm:basis-[calc(50%-0.625rem)] ${lgBasis}`}>
                  <ClayStatCard
                    label={card.label}
                    value={stats[card.key] ?? 0}
                    icon={card.icon}
                    variant={card.variant}
                    isLoading={isStatsLoading}
                    isError={isStatsError}
                    onRetry={getStatsData}
                  />
                </div>
              ))}
            </section>
          )}

          {/* Module panels — side by side from xl (room for ₹ amounts); a lone panel takes the full row */}
          {(canAttendance || canFinance) && (
            <div className="flex flex-wrap gap-5 sm:gap-6 mb-6 sm:mb-8">
              {canAttendance && (
                <div className="grow basis-full xl:basis-[calc(50%-0.75rem)] min-w-0">
                  <AttendanceTodayPanel href="/dashboard/hr/attendance" />
                </div>
              )}
              {canFinance && (
                <div className="grow basis-full xl:basis-[calc(50%-0.75rem)] min-w-0">
                  <FinanceSummaryPanel href={financeHref} />
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <section className="clay rounded-3xl px-6 py-10 sm:py-12 mb-6 sm:mb-8 text-center" aria-labelledby="no-analytics-title">
          <span className="clay-inset mx-auto w-12 h-12 rounded-2xl flex items-center justify-center text-gray-400 dark:text-gray-500">
            <LayoutDashboard size={22} aria-hidden="true" />
          </span>
          <h2 id="no-analytics-title" className="mt-4 text-base font-semibold text-gray-900 dark:text-gray-50">No analytics to show yet</h2>
          <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
            Your dashboard shows analytics for the modules you have access to. Ask an administrator if you need access to more.
          </p>
        </section>
      )}

      {/* Recent Activity, Follow-up Reminders & Quick Access Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-start">
        <div className={`${quickLinks.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3'} space-y-5 sm:space-y-6 min-w-0`}>
          <ActivityFeed
            activities={activities.key === accessKey ? activities.rows : []}
            isLoading={isActivitiesLoading || (!isActivitiesError && activities.key !== accessKey)}
            isError={isActivitiesError}
            onRetry={getActivitiesData}
            // Admins (Founder / Super Admin) keep their curated list; everyone else sees
            // every row the server's permission filter returned (password changes, Sales,
            // Marketing …). Same role check as the backend's admin feed path.
            showAllTypes={!isSuperAdmin}
          />
          {/* Same key GET /sales/follow-ups/my enforces (owner-scoped). */}
          {canFollowUps && <FollowUpRemindersWidget />}
        </div>

        {/* Quick Links Panel */}
        {quickLinks.length > 0 && (
          <section className="clay rounded-3xl p-5 sm:p-6" aria-labelledby="quick-access-title">
            <div className="flex items-center gap-3 mb-5">
              <span className="clay-tile w-9 h-9 rounded-xl flex items-center justify-center bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
                <Zap size={17} aria-hidden="true" />
              </span>
              <h2 id="quick-access-title" className="text-base font-semibold text-gray-900 dark:text-gray-50">Quick Access</h2>
            </div>
            <div className="space-y-3">
              {quickLinks.map(({ href, label, icon: Icon, accent }) => (
                <a
                  key={href}
                  href={href}
                  className="clay-sm group flex items-center gap-3 rounded-2xl p-3 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 active:translate-y-0 active:[box-shadow:var(--clay-shadow-pressed)] outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                  <span className={`clay-tile w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${accent}`}>
                    <Icon size={17} aria-hidden="true" />
                  </span>
                  <span className="flex-1 text-sm font-semibold text-gray-800 dark:text-gray-100">{label}</span>
                  <ChevronRight size={16} aria-hidden="true" className="text-gray-400 dark:text-gray-500 transition-transform group-hover:translate-x-0.5" />
                </a>
              ))}
            </div>
          </section>
        )}
      </div>

    </>
  );
}
