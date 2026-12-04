'use client';

import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { updateProjectStatusApi } from '@/lib/api/projects';
import { projectStatusLabel, type ProjectStatus } from '@/lib/projects/projectStatus';
import { useToast } from '@/lib/hooks/useToast';
import { ProjectStatusChangeDialog } from '@/components/projects/ProjectStatusChangeDialog';

const DRAG_TYPE = 'application/x-sdec-project';

export interface ProjectStatusMove<T> {
  draggingId: string | null;
  savingId: string | null;
  /** May the user move this project (to `to`, when given)? Mirrors the server's guards. */
  canMove: (p: T, to?: ProjectStatus) => boolean;
  /** Spread onto a project card / row to make it draggable. */
  dragSource: (p: T) => {
    draggable: boolean;
    onDragStart: (e: DragEvent<HTMLElement>) => void;
    onDragEnd: () => void;
  };
  /**
   * Drop target for one status (a tab or a status card). `valid` = a drag is in
   * progress and this status accepts it (not the project's current status, and
   * allowed); `over` = the drag is hovering it.
   */
  dropTarget: (to: ProjectStatus) => {
    valid: boolean;
    over: boolean;
    props: {
      onDragOver: (e: DragEvent<HTMLElement>) => void;
      onDragEnter: (e: DragEvent<HTMLElement>) => void;
      onDragLeave: (e: DragEvent<HTMLElement>) => void;
      onDrop: (e: DragEvent<HTMLElement>) => void;
    };
  };
  /** The non-drag path (status dropdown): same guards, same confirmation dialog. */
  changeStatus: (p: T, to: ProjectStatus) => void;
  /** The confirmation dialog (null when closed). Render it once on the page. */
  dialog: ReactNode;
}

/**
 * Drag-and-drop (plus a dropdown fallback) for changing a project's SAVED status.
 * Shared by the Development Projects page and the Master Dashboard so both use the
 * same request (PATCH /projects/:id/status), guards, dialog and feedback.
 *
 * - A drop or dropdown change only OPENS a confirmation dialog (project, from → to,
 *   optional reason). Nothing moves until the user confirms; Cancel changes nothing.
 * - One update at a time: while the dialog is open or a request is in flight,
 *   dragging is disabled and further drops/changes are ignored, so repeated events
 *   can't double-send.
 * - On confirm, `apply(p, to)` updates the screen before the request; on failure it
 *   is called with `to = null` to put the original project back (rollback), and the
 *   dialog stays open with the error and the typed reason.
 * - `afterSave` runs once the server has saved (e.g. refetch server-computed counts).
 */
export function useProjectStatusMove<T extends { id: string; name: string }>({
  statusOf,
  canMove,
  apply,
  afterSave,
}: {
  /** The project's current saved-status bucket (projectTabBucket). */
  statusOf: (p: T) => ProjectStatus;
  canMove: (p: T, to?: ProjectStatus) => boolean;
  apply?: (p: T, to: ProjectStatus | null) => void;
  afterSave?: (p: T, to: ProjectStatus) => unknown;
}): ProjectStatusMove<T> {
  const { toast } = useToast();
  const [dragging, setDragging] = useState<T | null>(null);
  const [overStatus, setOverStatus] = useState<ProjectStatus | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ p: T; from: ProjectStatus; to: ProjectStatus } | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Synchronous guards — state updates land a render later, so a fast double drop /
  // double click could otherwise slip through twice.
  const busyRef = useRef(false);   // dialog open or saving
  const savingRef = useRef(false); // request in flight

  const endDrag = () => {
    setDragging(null);
    setOverStatus(null);
  };

  const changeStatus = (p: T, to: ProjectStatus) => {
    if (busyRef.current) return;
    if (statusOf(p) === to) return; // dropping on the current status is a no-op
    if (!canMove(p, to)) {
      toast(`You don't have permission to move "${p.name}" to ${projectStatusLabel(to)}.`, 'error');
      return;
    }
    busyRef.current = true;
    setReason('');
    setError(null);
    setPending({ p, from: statusOf(p), to });
  };

  const cancel = () => {
    if (savingRef.current) return; // in flight: the dialog can't be dismissed
    busyRef.current = false;
    setPending(null);
    setError(null);
  };

  const confirm = async () => {
    if (!pending || savingRef.current) return;
    savingRef.current = true;
    const { p, to } = pending;
    const label = projectStatusLabel(to);
    setSavingId(p.id);
    setError(null);
    apply?.(p, to);
    try {
      await updateProjectStatusApi(p.id, to, reason);
    } catch (err) {
      apply?.(p, null);
      const msg = err instanceof Error && err.message ? err.message : 'Please try again.';
      setError(msg);
      setSavingId(null);
      savingRef.current = false;
      toast(`Couldn't move "${p.name}" to ${label}: ${msg}`, 'error');
      return;
    }
    // Saved. A failed refresh afterwards must not roll back a change the server kept.
    try { await afterSave?.(p, to); } catch { /* the page's own polling catches up */ }
    setSavingId(null);
    setPending(null);
    savingRef.current = false;
    busyRef.current = false;
    toast(`"${p.name}" moved to ${label}.`, 'success');
  };

  const dragSource = (p: T) => {
    const enabled = !savingId && !pending && canMove(p);
    return {
      draggable: enabled,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        if (!enabled) { e.preventDefault(); return; }
        // A custom type (not text/plain) so a stray drop into a text box inserts nothing.
        e.dataTransfer.setData(DRAG_TYPE, p.id);
        e.dataTransfer.effectAllowed = 'move';
        setDragging(p);
      },
      onDragEnd: endDrag,
    };
  };

  const dropTarget = (to: ProjectStatus) => {
    const src = dragging;
    const valid = !!src && !savingId && !pending && statusOf(src) !== to && canMove(src, to);
    return {
      valid,
      over: valid && overStatus === to,
      props: {
        // Not calling preventDefault on an invalid target keeps the browser's
        // "no drop" cursor and means onDrop never fires there.
        onDragOver: (e: DragEvent<HTMLElement>) => {
          if (!valid) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
        },
        onDragEnter: (e: DragEvent<HTMLElement>) => {
          if (!valid) return;
          e.preventDefault();
          setOverStatus(to);
        },
        onDragLeave: (e: DragEvent<HTMLElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) {
            setOverStatus((s) => (s === to ? null : s));
          }
        },
        onDrop: (e: DragEvent<HTMLElement>) => {
          e.preventDefault();
          endDrag();
          if (valid && src) changeStatus(src, to);
        },
      },
    };
  };

  const dialog = pending ? (
    <ProjectStatusChangeDialog
      projectName={pending.p.name}
      from={pending.from}
      to={pending.to}
      reason={reason}
      onReasonChange={setReason}
      saving={!!savingId}
      error={error}
      onCancel={cancel}
      onConfirm={() => void confirm()}
    />
  ) : null;

  return { draggingId: dragging?.id ?? null, savingId, canMove, dragSource, dropTarget, changeStatus, dialog };
}
