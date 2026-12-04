'use client';

import { AlertCircle, ArrowRight } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { Button } from '@/components/Button';
import { classNames } from '@/lib/utils';
import { projectStatusBadgeClass, projectStatusLabel, type ProjectStatus } from '@/lib/projects/projectStatus';

/** Max length of a status-change reason (the server enforces the same limit). */
export const STATUS_REASON_MAX = 1000;

/**
 * Confirmation shown before a project's status is saved: project name, from → to,
 * and an OPTIONAL reason. Used for both drag-and-drop and the status dropdown
 * (via useProjectStatusMove). While saving it can't be dismissed; on failure it
 * stays open with the error and the typed reason, so nothing is lost.
 */
export function ProjectStatusChangeDialog({
  projectName,
  from,
  to,
  reason,
  onReasonChange,
  saving,
  error,
  onCancel,
  onConfirm,
}: {
  projectName: string;
  from: ProjectStatus;
  to: ProjectStatus;
  reason: string;
  onReasonChange: (v: string) => void;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const badge = (s: ProjectStatus) =>
    classNames('inline-flex items-center px-2.5 py-1 rounded-lg border text-sm font-semibold', projectStatusBadgeClass(s));
  return (
    <Modal isOpen onClose={onCancel} title="Change project status" size="md" busy={saving} describedBy="project-status-change-summary">
      <form
        onSubmit={(e) => { e.preventDefault(); onConfirm(); }}
        className="space-y-5"
      >
        <div id="project-status-change-summary" className="space-y-3">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Project <span className="font-semibold text-gray-900 dark:text-gray-100 break-words">{projectName}</span>
          </p>
          <div className="flex items-center gap-3 flex-wrap" aria-label={`From ${projectStatusLabel(from)} to ${projectStatusLabel(to)}`}>
            <span className={badge(from)}>{projectStatusLabel(from)}</span>
            <ArrowRight className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
            <span className={badge(to)}>{projectStatusLabel(to)}</span>
          </div>
        </div>

        {/* Plain textarea (not TextareaField, which has no dark-mode styles); same
            markup as the Edit Project modal's reason box. */}
        <div>
          <div className="flex justify-between items-baseline mb-1.5">
            <label htmlFor="project-status-change-reason" className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              Reason <span className="font-normal text-gray-400 dark:text-gray-500">(optional)</span>
            </label>
            <span className="text-[11px] text-gray-400 dark:text-gray-500">{reason.length}/{STATUS_REASON_MAX}</span>
          </div>
          <textarea
            id="project-status-change-reason"
            rows={4}
            maxLength={STATUS_REASON_MAX}
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            disabled={saving}
            autoFocus
            placeholder="e.g. Waiting for client approval."
            className="w-full px-3.5 py-2 border rounded-lg text-sm resize-none bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all duration-200 border-gray-300/80 dark:border-gray-700/60 focus:border-blue-500 dark:focus:border-blue-400 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>The status was not changed: {error}</span>
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-700">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button type="submit" isLoading={saving}>{error ? 'Try again' : 'Change status'}</Button>
        </div>
      </form>
    </Modal>
  );
}
