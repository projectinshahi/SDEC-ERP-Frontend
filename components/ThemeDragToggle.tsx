'use client';

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/hooks/useTheme';

/* Geometry (px). The handle and both endpoints share one size; TRAVEL is the
   centre-to-centre distance the handle slides. */
const SLOT = 28;
const GAP = 18;
const TRAVEL = SLOT + GAP;
/** The handle is "on" the target once its centre is inside the target circle. */
const DROP_AT = TRAVEL - SLOT / 2;
const GAP_DOTS = [0.3, 0.5, 0.7];

/**
 * Drag-to-switch theme control (Navbar). Sun = light endpoint (left), moon =
 * dark endpoint (right). The active theme's icon is the handle: drag it onto
 * the opposite icon and release to switch; release short of it and it springs
 * back. Keyboard / assistive tech: Space/Enter toggles, ←/→ (Home/End) pick a
 * side. Reads and writes the one shared theme state (useTheme) — persistence
 * and cross-component sync live there.
 */
export function ThemeDragToggle() {
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark';
  const dir = isDark ? -1 : 1; // light: sun sits left and travels right

  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  // No slide animation until the user interacts, so the initial theme sync on
  // page load snaps the handle into place instead of visibly sliding it.
  const [armed, setArmed] = useState(false);
  const [seenTheme, setSeenTheme] = useState(theme);
  const startX = useRef(0);
  const moved = useRef(false);
  const nudge = useRef<number | undefined>(undefined);

  // Theme changed elsewhere (another tab, a drop, the keyboard) → end any drag.
  if (seenTheme !== theme) {
    setSeenTheme(theme);
    setDragging(false);
    setDx(0);
  }
  useEffect(() => () => window.clearTimeout(nudge.current), []);

  const clamp = (raw: number) =>
    dir === 1 ? Math.min(Math.max(raw, 0), TRAVEL) : Math.max(Math.min(raw, 0), -TRAVEL);
  const toggle = () => {
    setArmed(true);
    setTheme(isDark ? 'light' : 'dark');
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection, no native drag ghost
    e.currentTarget.setPointerCapture(e.pointerId);
    window.clearTimeout(nudge.current);
    startX.current = e.clientX;
    moved.current = false;
    setArmed(true);
    setDragging(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    const raw = e.clientX - startX.current;
    if (Math.abs(raw) > 3) moved.current = true;
    setDx(clamp(raw));
  };

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (!dragging) return;
    const d = clamp(e.clientX - startX.current);
    setDragging(false);
    if (Math.abs(d) >= DROP_AT) {
      // Dropped on the opposite icon: switch; the handle settles there.
      setDx(0);
      toggle();
    } else if (!moved.current) {
      // Plain tap: nudge toward the target as a "drag me" hint; no switch.
      setDx(dir * 8);
      nudge.current = window.setTimeout(() => setDx(0), 170);
    } else {
      setDx(0); // released short of the target: spring back
    }
  };

  const onPointerCancel = () => {
    setDragging(false);
    setDx(0);
  };

  // Keyboard (Enter/Space) and screen-reader activation fire click with
  // detail 0; pointer clicks (detail ≥ 1) never switch — dragging does.
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail === 0) toggle();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const want =
      e.key === 'ArrowRight' || e.key === 'End' ? 'dark'
      : e.key === 'ArrowLeft' || e.key === 'Home' ? 'light'
      : null;
    if (!want) return;
    e.preventDefault();
    if (want !== theme) toggle();
  };

  const progress = Math.abs(dx) / TRAVEL;
  const onTarget = dragging && Math.abs(dx) >= DROP_AT;
  const x = (isDark ? TRAVEL : 0) + dx;
  const hint = isDark
    ? 'Dark mode on. Drag the moon onto the sun for light mode'
    : 'Light mode on. Drag the sun onto the moon for dark mode';

  /** Endpoint circle; the one opposite the handle is the drop target. */
  const endpoint = (side: 'light' | 'dark') => {
    const isTarget = side !== theme;
    const Icon = side === 'light' ? Sun : Moon;
    const accent =
      side === 'light'
        ? 'border-amber-400 bg-amber-400/15 text-amber-500'
        : 'border-indigo-400 bg-indigo-500/15 text-indigo-500 dark:text-indigo-300';
    return (
      <span
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center rounded-full border transition-[border-color,background-color,color,scale] duration-200 ${
          isTarget && onTarget
            ? `scale-110 ${accent}`
            : isTarget && dragging
              ? 'border-dashed border-gray-300 text-gray-500 dark:border-gray-600 dark:text-gray-400'
              : 'border-transparent text-gray-400 dark:text-gray-500'
        }`}
        style={{ width: SLOT, height: SLOT }}
      >
        <Icon size={14} strokeWidth={2.25} />
      </span>
    );
  };

  return (
    <div
      className="inline-flex select-none items-center rounded-full border border-gray-200 bg-gray-100 p-[3px] shadow-inner transition-colors hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-700"
      title={hint}
    >
      <div className="relative flex items-center" style={{ gap: GAP }}>
        {endpoint('light')}

        {/* The gap: dots light up as the handle crosses it. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 flex -translate-y-1/2 items-center justify-evenly"
          style={{ left: SLOT, width: GAP }}
        >
          {GAP_DOTS.map((at) => {
            const lit = dragging && (dir === 1 ? progress >= at : progress >= 1 - at);
            return (
              <span
                key={at}
                className={`h-1 w-1 rounded-full transition-colors duration-150 ${
                  lit
                    ? isDark ? 'bg-amber-400' : 'bg-indigo-400'
                    : 'bg-gray-300 dark:bg-gray-700'
                }`}
              />
            );
          })}
        </span>

        {endpoint('dark')}

        <button
          type="button"
          role="switch"
          aria-checked={isDark}
          aria-label="Dark mode"
          title={hint}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onClick={onClick}
          onKeyDown={onKeyDown}
          className={`absolute left-0 top-0 flex touch-none items-center justify-center rounded-full bg-white text-amber-500 shadow-sm outline-none before:absolute before:-inset-2 before:rounded-full before:content-[''] focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-100 dark:bg-gray-700 dark:text-indigo-200 dark:focus-visible:ring-offset-gray-900 motion-reduce:transition-none ${
            dragging
              ? 'scale-110 cursor-grabbing shadow-lg'
              : 'cursor-grab hover:scale-105 hover:shadow-md'
          } ${
            // Only one ring colour at a time: Tailwind's class order would let a
            // base ring colour override the "on target" accent.
            onTarget ? (isDark ? 'ring-2 ring-amber-400' : 'ring-2 ring-indigo-400') : 'ring-1 ring-black/5'
          } ${
            armed && !dragging
              ? 'transition-[transform,scale,box-shadow,background-color,color] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]'
              : 'transition-[scale,box-shadow] duration-150'
          }`}
          style={{ width: SLOT, height: SLOT, transform: `translateX(${x}px)` }}
        >
          <Sun
            size={16}
            strokeWidth={2.25}
            aria-hidden="true"
            className={`absolute transition-[opacity,rotate,scale] duration-300 ${isDark ? 'rotate-90 scale-50 opacity-0' : 'rotate-0 scale-100 opacity-100'}`}
          />
          <Moon
            size={15}
            strokeWidth={2.25}
            aria-hidden="true"
            className={`absolute transition-[opacity,rotate,scale] duration-300 ${isDark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-50 opacity-0'}`}
          />
        </button>
      </div>
    </div>
  );
}
