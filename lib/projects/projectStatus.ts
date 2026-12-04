/**
 * Project lifecycle status — the single source of truth for the manual status
 * system (Edit Project modal, status badges, tab grouping).
 *
 * Statuses are stored as canonical lowercase hyphen tokens (e.g. 'on-hold',
 * 'at-risk') in projects.status. Display labels and badge colors are derived
 * from these tokens so they stay consistent everywhere in the app.
 */

export type ProjectStatus =
  | 'active'
  | 'delayed'
  | 'on-hold'
  | 'uat'
  | 'completed'
  | 'planning'
  | 'at-risk'
  | 'cancelled';

export interface ProjectStatusMeta {
  value: ProjectStatus;
  label: string;
  /** Short definition shown as a hint in the editor. */
  description: string;
  /** Tailwind classes for the status badge (light + dark). */
  badgeClass: string;
}

// Shared badge tones — mirror the Master Dashboard palette so a status reads the
// same wherever it appears (consistent colors across the application).
const TONE = {
  blue: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
  amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
  rose: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',
  violet: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-400 dark:border-violet-500/20',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20',
  slate: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  teal: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/10 dark:text-teal-400 dark:border-teal-500/20',
} as const;

/**
 * Ordered list — drives the status tabs, dropdowns, the Edit modal and the PDF
 * tiles. "On Track" and "Archived" were retired in Dec 2026; archiving is now a
 * separate flag (is_archived) shown as an "Archived" label, never a status.
 */
export const PROJECT_STATUSES: ProjectStatusMeta[] = [
  { value: 'active', label: 'Active', description: 'Currently being worked on; not completed or cancelled.', badgeClass: TONE.blue },
  { value: 'delayed', label: 'Delayed', description: 'Behind schedule or expected to miss milestones.', badgeClass: TONE.rose },
  { value: 'on-hold', label: 'On Hold', description: 'Temporarily paused (client, budget, resource or dependency blockers).', badgeClass: TONE.violet },
  { value: 'uat', label: 'UAT', description: 'Delivered for user acceptance testing; awaiting client sign-off.', badgeClass: TONE.teal },
  { value: 'completed', label: 'Completed', description: 'All agreed scope delivered and approved.', badgeClass: TONE.emerald },
  { value: 'planning', label: 'Planning', description: 'Approved but execution has not started.', badgeClass: TONE.indigo },
  { value: 'at-risk', label: 'At Risk', description: 'Running but showing warning signs (delays, overruns, resources).', badgeClass: TONE.amber },
  { value: 'cancelled', label: 'Cancelled', description: 'Terminated before completion.', badgeClass: TONE.rose },
];

const BY_VALUE: Record<ProjectStatus, ProjectStatusMeta> = PROJECT_STATUSES.reduce(
  (acc, s) => { acc[s.value] = s; return acc; },
  {} as Record<ProjectStatus, ProjectStatusMeta>,
);

// Maps every stored spelling / legacy synonym onto a canonical status token.
// Retired values (on-track, archived) are deliberately absent: rows not yet
// mapped fall back to Active below, and the server refuses to save them.
const SYNONYMS: Record<string, ProjectStatus> = {
  active: 'active', 'in-progress': 'active', ongoing: 'active', inprogress: 'active',
  delayed: 'delayed', overdue: 'delayed',
  'on-hold': 'on-hold', onhold: 'on-hold', hold: 'on-hold', paused: 'on-hold',
  uat: 'uat', 'user-acceptance-testing': 'uat', 'in-uat': 'uat',
  completed: 'completed', complete: 'completed', done: 'completed', closed: 'completed',
  planning: 'planning', planned: 'planning', new: 'planning', draft: 'planning', backlog: 'planning', todo: 'planning', 'not-started': 'planning',
  'at-risk': 'at-risk', atrisk: 'at-risk', risk: 'at-risk',
  cancelled: 'cancelled', canceled: 'cancelled',
};

/** Normalise any stored/raw status string to a canonical token (defaults to 'active'). */
export function normalizeProjectStatus(raw?: string | null): ProjectStatus {
  const key = String(raw ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  return SYNONYMS[key] ?? (BY_VALUE[key as ProjectStatus] ? (key as ProjectStatus) : 'active');
}

export const projectStatusLabel = (raw?: string | null): string => BY_VALUE[normalizeProjectStatus(raw)].label;
export const projectStatusBadgeClass = (raw?: string | null): string => BY_VALUE[normalizeProjectStatus(raw)].badgeClass;

// ── Project category badges ──────────────────────────────────────────────────
// Categories are DB-managed and admin-extensible, so colors can't be hardcoded
// per name. A deterministic hash maps each category to a stable tone, so the
// same category always renders the same color everywhere in the app.
const CATEGORY_TONES = [TONE.blue, TONE.indigo, TONE.violet, TONE.emerald, TONE.amber, TONE.rose, TONE.slate] as const;

/** Stable badge classes for a category name (empty/null → neutral slate). */
export function projectCategoryBadgeClass(category?: string | null): string {
  const name = (category || '').trim();
  if (!name) return TONE.slate;
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return CATEGORY_TONES[Math.abs(hash) % CATEGORY_TONES.length];
}

/**
 * Status filter tabs: an "All" tab (everything, the default) plus one tab per
 * canonical project status. 'all' is not a status — the caller bypasses bucket
 * filtering for it.
 */
export type ProjectTab = 'all' | ProjectStatus;

/**
 * The status tab a project belongs to: its own normalized SAVED status. The
 * archive flag never changes it — an archived project stays under its real status
 * (with an "Archived" label). Every project maps to exactly one status tab; the
 * All tab is handled by the caller.
 */
export function projectTabBucket(p: { status?: string | null }): ProjectStatus {
  return normalizeProjectStatus(p.status);
}

/**
 * Projects per status tab, from each project's SAVED status (projectTabBucket) —
 * never from dates. The ONE counting rule behind the Development Projects tabs, the
 * Master Dashboard status filter and the Projects Overview PDF. `all` = every
 * project; the eight status buckets are mutually exclusive and sum to it. (The
 * Master Dashboard cards are tallied server-side by countProjectStatuses in the
 * backend's project.controller.ts, which mirrors this rule; its selfcheck compares
 * the two.)
 */
export function countProjectStatuses(
  projects: ReadonlyArray<{ status?: string | null }>,
): Record<ProjectTab, number> {
  const counts = { all: projects.length } as Record<ProjectTab, number>;
  for (const s of PROJECT_STATUSES) counts[s.value] = 0;
  for (const p of projects) counts[projectTabBucket(p)]++;
  return counts;
}
