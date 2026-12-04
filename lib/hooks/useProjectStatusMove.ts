'use client';

import { useRef, useState, type DragEvent } from 'react';
import { updateProjectStatusApi } from '@/lib/api/projects';
import { projectStatusLabel, type ProjectStatus } from '@/lib/projects/projectStatus';
import { useToast } from '@/lib/hooks/useToast';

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
  /** The non-drag path (status dropdown) — same guards, same request. */
  changeStatus: (p: T, to: ProjectStatus) => Promise<void>;
}

/**
 * Drag-and-drop (plus a dropdown fallback) for changing a project's SAVED status.
 * Shared by the Development Projects page and the Master Dashboard so both use the
 * same request (PATCH /projects/:id/status), guards and feedback.
 *
 * - One update at a time: while a request is in flight, dragging is disabled and
 *   any further drop/change is ignored, so repeated drag events can't double-send.
 * - `apply(p, to)` updates the screen before the request; on failure it is called
 *   with `to = null` to put the original project back (rollback).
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
  const savingRef = useRef(false); // synchronous guard — state updates land a render later

  const endDrag = () => {
    setDragging(null);
    setOverStatus(null);
  };

  const changeStatus = async (p: T, to: ProjectStatus) => {
    if (savingRef.current) return;
    const label = projectStatusLabel(to);
    if (statusOf(p) === to) return; // dropping on the current status is a no-op
    if (!canMove(p, to)) {
      toast(`You don't have permission to move "${p.name}" to ${label}.`, 'error');
      return;
    }
    savingRef.current = true;
    setSavingId(p.id);
    apply?.(p, to);
    try {
      await updateProjectStatusApi(p.id, to);
      await afterSave?.(p, to);
      toast(`"${p.name}" moved to ${label}.`, 'success');
    } catch (err) {
      apply?.(p, null);
      const reason = err instanceof Error && err.message ? err.message : 'Please try again.';
      toast(`Couldn't move "${p.name}" to ${label}: ${reason}`, 'error');
    } finally {
      savingRef.current = false;
      setSavingId(null);
    }
  };

  const dragSource = (p: T) => {
    const enabled = !savingId && canMove(p);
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
    const valid = !!src && !savingId && statusOf(src) !== to && canMove(src, to);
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
          if (valid && src) void changeStatus(src, to);
        },
      },
    };
  };

  return { draggingId: dragging?.id ?? null, savingId, canMove, dragSource, dropTarget, changeStatus };
}
