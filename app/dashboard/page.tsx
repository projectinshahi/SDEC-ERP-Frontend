'use client';

import { useState, useEffect } from 'react';
import { BarChart3, Users, CheckSquare, TrendingUp, CheckCircle2, AlertCircle, X, Bug, FolderDot, Briefcase, ChevronRight, ShieldCheck, UserCog, Zap } from 'lucide-react';
import { fetchGlobalAnalytics } from '@/lib/api/projects';
import { fetchActivityFeed } from '@/lib/api/activity';
import { ClayStatCard } from '@/components/dashboard/ClayStatCard';
import { ActivityFeed } from '@/components/dashboard/ActivityFeed';
import { FollowUpRemindersWidget } from '@/components/dashboard/FollowUpRemindersWidget';
import { ActivityLog } from '@/lib/api/activity';
import { classNames } from '@/lib/utils';
import { useToast } from '@/lib/hooks/useToast';
import { usePermissions } from '@/lib/hooks/usePermissions';

/** Quick Access shortcuts (destinations unchanged). */
const QUICK_LINKS = [
  { href: '/dashboard/user-management', label: 'User Management', icon: UserCog, accent: 'bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300' },
  { href: '/dashboard/tasks', label: 'View Tasks', icon: CheckSquare, accent: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300' },
  { href: '/dashboard/user-management/roles', label: 'Manage Roles', icon: ShieldCheck, accent: 'bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300' },
];

/**
 * Dashboard page - main overview of the system
 */
export default function DashboardPage() {
  const { toast } = useToast();
  const { hasPermission } = usePermissions();

  // Dashboard Stats
  const [stats, setStats] = useState({
    totalProjects: 0,
    totalTasks: 0,
    activeTasks: 0,
    completedTasks: 0,
    openBugs: 0,
    teamMembers: 0
  });
  const [isStatsLoading, setIsStatsLoading] = useState<boolean>(true);
  const [isStatsError, setIsStatsError] = useState<boolean>(false);

  // Activity Feed States
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [isActivitiesLoading, setIsActivitiesLoading] = useState<boolean>(true);
  const [isActivitiesError, setIsActivitiesError] = useState<boolean>(false);

  // Fetch Dashboard Stats
  const getStatsData = async () => {
    try {
      setIsStatsLoading(true);
      setIsStatsError(false);
      const data = await fetchGlobalAnalytics();
      setStats({
        totalProjects: data?.totalProjects || 0,
        totalTasks: data?.totalTasks || 0,
        activeTasks: data?.activeTasks || 0,
        completedTasks: data?.completedTasks || 0,
        openBugs: data?.openBugs || 0,
        teamMembers: data?.teamMembers || 0
      });
    } catch (error) {
      setIsStatsError(true);
    } finally {
      setIsStatsLoading(false);
    }
  };

  // Fetch Recent Activities
  const getActivitiesData = async () => {
    try {
      setIsActivitiesLoading(true);
      setIsActivitiesError(false);
      const realActivities = await fetchActivityFeed();
      setActivities(Array.isArray(realActivities) ? realActivities : []);
    } catch (error) {
      console.error('Failed to fetch activity feed:', error);
      setIsActivitiesError(true);
    } finally {
      setIsActivitiesLoading(false);
    }
  };

  useEffect(() => {
    let active = true;

    if (active) {
      getStatsData();
      getActivitiesData();
    }

    return () => {
      active = false;
    };
  }, []);

  const statCards = [
    { label: 'Total Projects', value: stats.totalProjects, icon: Briefcase, variant: 'primary' },
    { label: 'Total Tasks', value: stats.totalTasks, icon: BarChart3, variant: 'info' },
    { label: 'Active Tasks', value: stats.activeTasks, icon: CheckSquare, variant: 'success' },
    { label: 'Completed Tasks', value: stats.completedTasks, icon: CheckCircle2, variant: 'warning' },
    { label: 'Open Bugs', value: stats.openBugs, icon: Bug, variant: 'danger' },
    { label: 'Team Members', value: stats.teamMembers, icon: Users, variant: 'primary' },
  ] as const;

  return (
    <>
      {/* Page Header */}
      <section className="mb-6 sm:mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-indigo-600 dark:text-indigo-400">Overview</p>
        <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-50">Global Dashboard</h1>
        <p className="mt-1.5 text-sm sm:text-base text-gray-600 dark:text-gray-400">Here&apos;s an overview across all your projects.</p>
      </section>

      {/* Statistics Cards Grid */}
      <section aria-label="Key metrics" className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5 mb-6 sm:mb-8">
        {statCards.map((card) => (
          <ClayStatCard
            key={card.label}
            label={card.label}
            value={card.value}
            icon={card.icon}
            variant={card.variant}
            isLoading={isStatsLoading}
            isError={isStatsError}
            onRetry={getStatsData}
          />
        ))}
      </section>

      {/* Recent Activity, Follow-up Reminders & Quick Access Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-start">
        <div className="lg:col-span-2 space-y-5 sm:space-y-6 min-w-0">
          <ActivityFeed
            activities={activities}
            isLoading={isActivitiesLoading}
            isError={isActivitiesError}
            onRetry={getActivitiesData}
          />
          {/* Follow-up reminders for users who can view sales (owner-scoped). */}
          {hasPermission('sales.view') && <FollowUpRemindersWidget />}
        </div>

        {/* Quick Links Panel */}
        <section className="clay rounded-3xl p-5 sm:p-6" aria-labelledby="quick-access-title">
          <div className="flex items-center gap-3 mb-5">
            <span className="clay-tile w-9 h-9 rounded-xl flex items-center justify-center bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
              <Zap size={17} aria-hidden="true" />
            </span>
            <h2 id="quick-access-title" className="text-base font-semibold text-gray-900 dark:text-gray-50">Quick Access</h2>
          </div>
          <div className="space-y-3">
            {QUICK_LINKS.map(({ href, label, icon: Icon, accent }) => (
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
      </div>

    </>
  );
}
