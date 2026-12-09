'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/hooks/useAuth';
import { useLogout } from '@/lib/hooks/useLogout';
import { useProject } from '@/lib/context/ProjectContext';
import { LogOut, Menu, FolderDot, ChevronDown, Search, HelpCircle } from 'lucide-react';
import { NotificationBell } from './notifications/NotificationBell';
import { ThemeDragToggle } from './ThemeDragToggle';

interface NavbarProps {
  onMenuClick?: () => void;
}

/** Quiet clay icon button: flat at rest, raised on hover, pressed on click. */
const ICON_BTN =
  'clay-btn p-2 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

/**
 * Navbar component with user menu — a floating clay bar above the page content.
 */
export const Navbar = ({ onMenuClick }: NavbarProps) => {
  const { user } = useAuth();
  const { projects, activeProject, setActiveProjectId, isLoading } = useProject();
  const handleLogout = useLogout();

  return (
    <div className="sticky top-0 z-20 px-3 pt-3 md:px-6 md:pt-4">
      <nav aria-label="Top navigation" className="clay rounded-2xl transition-colors duration-200">
        <div className="px-2 sm:px-3 py-2 flex items-center justify-between gap-2">
          {/* Left: Menu button (mobile) */}
          <div className="flex items-center">
            <button
              onClick={onMenuClick}
              className={`${ICON_BTN} md:hidden text-gray-800 dark:text-gray-100`}
              aria-label="Toggle menu"
            >
              <Menu size={20} />
            </button>
          </div>

          {/* Center: Centered Search Bar */}
          {/* <div className="hidden md:flex items-center justify-center flex-1 max-w-md mx-8">
            <div className="relative w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Search everything..."
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl py-1.5 pl-10 pr-4 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 dark:focus:border-blue-500 transition-all duration-200"
              />
            </div>
          </div> */}

          {/* Right: User Info and Actions */}
          <div className="flex items-center gap-1 sm:gap-2 ml-auto min-w-0">
            {/* Theme toggle — drag sun ⇄ moon (light / dark) */}
            <ThemeDragToggle />

            {/* Vertical Separator */}
            <span aria-hidden="true" className="hidden sm:block w-px h-6 mx-1 bg-gray-200 dark:bg-white/10" />

            {/* Help Icon */}
            <button className={ICON_BTN} title="Help & Support" aria-label="Help & Support">
              <HelpCircle size={20} />
            </button>

            {/* Notifications */}
            <NotificationBell />

            {/* Vertical Separator */}
            <span aria-hidden="true" className="hidden sm:block w-px h-6 mx-1 bg-gray-200 dark:bg-white/10" />

            {user && (
              <div className="flex items-center gap-2.5 min-w-0 sm:clay-inset sm:rounded-2xl sm:py-1 sm:pl-3 sm:pr-1">
                <div className="hidden sm:block text-right min-w-0">
                  <p className="text-sm font-semibold leading-tight text-gray-900 dark:text-gray-50 truncate max-w-[12rem]">{user.name}</p>
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400 truncate max-w-[12rem]" title={user.role}>{user.role}</p>
                </div>
                <div className="relative shrink-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-500 flex items-center justify-center text-white text-sm font-bold [box-shadow:inset_0_-2px_4px_rgba(0,0,0,0.18),inset_0_2px_2px_rgba(255,255,255,0.35),0_6px_14px_-6px_rgba(79,70,229,0.6)]">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-[var(--clay-surface)]" />
                </div>
              </div>
            )}

            {/* Logout Button */}
            <button
              onClick={() => void handleLogout()}
              className="clay-btn p-2 text-gray-500 hover:text-rose-600 dark:text-gray-400 dark:hover:text-rose-400 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              title="Logout"
              aria-label="Logout"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </nav>
    </div>
  );
};
