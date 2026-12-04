'use client';

import type { SyntheticEvent } from 'react';
import { Archive, ChevronDown, Loader2 } from 'lucide-react';
import { classNames } from '@/lib/utils';
import {
  PROJECT_STATUSES,
  projectStatusBadgeClass,
  projectStatusLabel,
  type ProjectStatus,
} from '@/lib/projects/projectStatus';

/**
 * A project's status badge. When the user may change the status it is a native
 * <select> styled as the same badge — the keyboard, screen-reader and touch
 * alternative to dragging the project onto a status tab. Otherwise it is the plain
 * read-only badge. Safe inside clickable cards/rows: its clicks and keys never
 * reach the card's navigation. An archived project (archive FLAG — not a status)
 * keeps its real status and gets an "Archived" label under it (stacked, so the
 * control is no wider than the status alone: cards' title space is unchanged).
 */
export function ProjectStatusSelect({
  archived = false,
  ...props
}: Parameters<typeof StatusControl>[0] & { archived?: boolean | null }) {
  if (!archived) return <StatusControl {...props} />;
  return (
    <span className="inline-flex shrink-0 flex-col items-end gap-1">
      <StatusControl {...props} />
      <span
        title="This project is archived (it keeps its status)"
        className="inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
      >
        <Archive size={10} aria-hidden="true" />
        Archived
      </span>
    </span>
  );
}

function StatusControl({
  value,
  projectName,
  className,
  editable,
  saving = false,
  isAllowed,
  onChange,
}: {
  /** Current saved-status bucket (projectTabBucket). */
  value: ProjectStatus;
  projectName: string;
  /** Badge size/typography classes (each surface keeps its own badge size). */
  className: string;
  editable: boolean;
  saving?: boolean;
  /** Statuses the user may move this project to (others are listed but disabled). */
  isAllowed?: (to: ProjectStatus) => boolean;
  onChange?: (to: ProjectStatus) => void;
}) {
  const badge = classNames('inline-flex shrink-0 items-center rounded-md border whitespace-nowrap', className, projectStatusBadgeClass(value));
  if (!editable || !onChange) return <span className={badge}>{projectStatusLabel(value)}</span>;

  const stop = (e: SyntheticEvent) => e.stopPropagation();
  return (
    <span
      className="relative inline-flex shrink-0"
      // The card is a link / clickable row: keep this control's clicks from navigating.
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <select
        value={value}
        disabled={saving}
        draggable={false}
        aria-label={`Status of ${projectName}`}
        title="Change status"
        onMouseDown={stop}
        onKeyDown={stop}
        onChange={(e) => {
          const to = e.target.value as ProjectStatus;
          if (to !== value) onChange(to);
        }}
        style={{ paddingRight: 18 }}
        className={classNames(
          badge,
          'appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 disabled:cursor-wait disabled:opacity-70',
          '[&>option]:bg-white [&>option]:text-gray-900 dark:[&>option]:bg-gray-800 dark:[&>option]:text-gray-100',
        )}
      >
        {PROJECT_STATUSES.map((s) => (
          <option key={s.value} value={s.value} disabled={s.value !== value && !!isAllowed && !isAllowed(s.value)}>
            {s.label}
          </option>
        ))}
      </select>
      {saving ? (
        <Loader2 size={10} className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 animate-spin" />
      ) : (
        <ChevronDown size={10} className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 opacity-70" />
      )}
    </span>
  );
}
