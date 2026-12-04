'use client';

import { useState, useEffect } from 'react';
import { Breadcrumb } from '@/components/Breadcrumb';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Skeleton, TableSkeleton } from '@/components/Skeleton';
import { Modal } from '@/components/Modal';
import { ROUTES } from '@/lib/constants';
import { 
  Plus, 
  Search, 
  RotateCw, 
  AlertCircle, 
  CheckCircle2, 
  Info, 
  X, 
  FolderOpen,
  Briefcase
} from 'lucide-react';
import { classNames } from '@/lib/utils';
import { useToast } from '@/lib/hooks/useToast';
import { PermissionGuard } from '@/components/permissions/PermissionGuard';
import { DownloadProjectsReportButton } from '@/components/projects/DownloadProjectsReportButton';
import { PermissionPageGuard } from '@/components/permissions/PermissionPageGuard';
import { ViewToggle } from '@/components/ViewToggle';
import { useViewMode } from '@/lib/hooks/useViewMode';
import { ProjectCard, Project } from '@/components/projects/ProjectCard';
import { ProjectList } from '@/components/projects/ProjectList';
import { CreateProjectModal, ProjectFormData } from '@/components/projects/CreateProjectModal';
import { fetchProjects, createProjectApi, updateProjectApi, archiveProjectApi, restoreProjectApi, deleteProjectApi } from '@/lib/api/projects';
import { projectTabBucket, countProjectStatuses, PROJECT_STATUSES, type ProjectStatus, type ProjectTab } from '@/lib/projects/projectStatus';
import { useProjectStatusMove } from '@/lib/hooks/useProjectStatusMove';
import { usePermissions } from '@/lib/hooks/usePermissions';
import { useAuth } from '@/lib/hooks/useAuth';
import { isSuperAdmin as isGlobalAdminRole } from '@/lib/permissions/permission.utils';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [viewMode, setViewMode] = useViewMode('projects');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modal & submission states
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null);
  const [activeTab, setActiveTab] = useState<ProjectTab>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [projectToArchive, setProjectToArchive] = useState<Project | null>(null);
  const [isArchiving, setIsArchiving] = useState<boolean>(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const { toast } = useToast();
  const { user } = useAuth();
  const { hasPermission, isSuperAdmin } = usePermissions();

  // Drag a project onto a status tab (or use its status dropdown) to change its
  // SAVED status; a confirmation dialog (optional reason) opens first. Who may do it
  // mirrors the server (PATCH /projects/:id/status, same guards as Edit):
  // project.edit + project role admin/editor, global admins bypass. Archiving is a
  // separate flag (Archive / Restore buttons), never a status. The server stays the
  // authority (403 → rollback).
  const canEditProjects = hasPermission('project.edit');
  const globalAdmin = isSuperAdmin || String(user?.role ?? '').split(',').some((r) => isGlobalAdminRole(r));
  const statusMove = useProjectStatusMove<Project>({
    statusOf: projectTabBucket,
    canMove: (p) =>
      canEditProjects &&
      (globalAdmin || !!p.memberDetails?.some((m) => String(m.userId) === String(user?.id) && (m.role === 'admin' || m.role === 'editor'))),
    // Optimistic once confirmed: tabs, counts and badges move at once; `null` puts the original back.
    apply: (p, to) =>
      setProjects((ps) => ps.map((x) => (x.id !== p.id ? x : { ...x, status: to ?? p.status }))),
  });
  const draggedProject = projects.find((p) => p.id === statusMove.draggingId);

  const loadProjects = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchProjects();
      setProjects(data);
    } catch (err: any) {
      console.error('Failed to load projects:', err);
      setError(err.message || 'Failed to fetch projects from the ERP backend server.');
      toast('Failed to sync projects from server', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  const handleOpenCreateModal = () => {
    setProjectToEdit(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (project: Project, e: React.MouseEvent) => {
    setProjectToEdit(project);
    setIsModalOpen(true);
  };

  const handleOpenArchiveModal = (project: Project, e: React.MouseEvent) => {
    setProjectToArchive(project);
  };

  const handleArchiveConfirm = async () => {
    if (!projectToArchive) return;
    setIsArchiving(true);
    try {
      await archiveProjectApi(projectToArchive.id);
      toast(`Project "${projectToArchive.name}" has been successfully archived!`, 'info');
      setProjectToArchive(null);
      loadProjects(); // Refresh listing
    } catch (err: any) {
      console.error('Failed to archive project:', err);
      toast(err.message || 'Failed to archive project. Try again.', 'error');
    } finally {
      setIsArchiving(false);
    }
  };

  const handleRestoreClick = async (project: Project, e: React.MouseEvent) => {
    try {
      await restoreProjectApi(project.id);
      toast(`Project "${project.name}" has been successfully restored!`, 'success');
      loadProjects(); // Refresh listing
    } catch (err: any) {
      console.error('Failed to restore project:', err);
      toast(err.message || 'Failed to restore project. Try again.', 'error');
    }
  };

  const handleOpenDeleteModal = (project: Project, e: React.MouseEvent) => {
    setProjectToDelete(project);
  };

  const handleDeleteConfirm = async () => {
    if (!projectToDelete) return;
    setIsDeleting(true);
    try {
      await deleteProjectApi(projectToDelete.id);
      toast(`Project "${projectToDelete.name}" has been permanently deleted.`, 'info');
      setProjectToDelete(null);
      loadProjects(); // Refresh listing
    } catch (err: any) {
      console.error('Failed to permanently delete project:', err);
      toast(err.message || 'Failed to delete project. Try again.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCreateProjectSubmit = async (formData: ProjectFormData) => {
    setIsSubmitting(true);
    try {
      if (projectToEdit) {
        // Edit Project submission
        await updateProjectApi(projectToEdit.id, formData);
        toast(`Project "${formData.name}" was successfully updated!`, 'success');
      } else {
        // Create Project submission
        await createProjectApi(formData);
        toast(`Project "${formData.name}" was successfully created!`, 'success');
      }
      setIsModalOpen(false);
      setProjectToEdit(null);
      loadProjects(); // Refresh project list from backend
    } catch (err: any) {
      console.error('Failed to save project:', err);
      toast(err.message || 'Failed to save project. Try again.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Real-time filtering logic based on project name
  const filteredProjects = projects.filter((project) =>
    project.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  // Live tab counts. "All" = every project; each status tab counts its own bucket.
  const tabCounts = countProjectStatuses(projects);

  // Distinct categories present in the loaded projects (live) for the filter.
  const categoryOptions = Array.from(
    new Set(projects.map((p) => (p.category || '').trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  // Tab + category filters compose with the search (filteredProjects) above.
  // The All tab shows every status; the others narrow to their bucket.
  const displayedProjects = filteredProjects.filter(
    (project) =>
      (activeTab === 'all' || projectTabBucket(project) === activeTab) &&
      (selectedCategory === 'all' || (project.category || '') === selectedCategory),
  );

  // Label for the active tab — drives the empty-state copy.
  const activeTabLabel = activeTab === 'all'
    ? 'All'
    : (PROJECT_STATUSES.find((s) => s.value === activeTab)?.label ?? '');

  return (
    <PermissionPageGuard require="project.view" module="project">
      {/* Breadcrumb Navigation */}
      <div className="mb-6">
        <Breadcrumb
          items={[
            { label: 'Dashboard', href: ROUTES.DASHBOARD },
            { label: 'Projects' },
          ]}
        />
      </div>

      {/* Page Header */}
      <section className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-900 dark:text-gray-100 tracking-tight flex items-center gap-2.5">
            <Briefcase className="text-blue-500 w-8 h-8" />
            My Projects
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm max-w-xl leading-relaxed">
            Manage your teams, view active workloads, and track project lifecycle deliverables at a glance.
          </p>
        </div>
        <div className="flex flex-wrap items-stretch gap-3 self-start sm:self-center">
          {/* One consolidated PDF of ALL the user's projects — ignores the search/tab/category filters below. */}
          <DownloadProjectsReportButton />
          <PermissionGuard require="project.create">
            <Button
              variant="primary"
              size="lg"
              onClick={handleOpenCreateModal}
              className="shadow-sm shadow-blue-500/10 cursor-pointer"
            >
              <Plus size={18} className="stroke-[2.5]" />
              Create Project
            </Button>
          </PermissionGuard>
        </div>
      </section>

      {/* Search & View Mode Filters Bar */}
      <section className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
        {/* Search input with prefix search icon */}
        <div className="relative w-full sm:max-w-md">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
            <Search size={16} />
          </span>
          <input
            type="text"
            placeholder="Search by project name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300/80 dark:border-gray-700/60 rounded-xl text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 dark:focus:border-blue-400 transition-all placeholder:text-gray-400 dark:placeholder:text-gray-500 shadow-sm"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Category filter + View Toggle */}
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter by category"
            className="flex-1 sm:flex-none px-3 py-2 border border-gray-300/80 dark:border-gray-700/60 rounded-xl text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 dark:focus:border-blue-400 transition-all shadow-sm cursor-pointer"
          >
            <option value="all">All Categories</option>
            {categoryOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <ViewToggle viewMode={viewMode} onViewModeChange={setViewMode} />
        </div>
      </section>

      {/* Status tabs — All (default) + one per status, with live counts. Sticky: they
          stay pinned under the navbar while a long list scrolls (the shell's <main>
          is the scroll container), so they are always reachable as drop targets.
          The opaque full-bleed backdrop keeps scrolled cards from showing through. */}
      <div className="sticky top-0 z-10 -mx-4 md:-mx-6 px-4 md:px-6 pt-2 mb-6 bg-gray-50/95 dark:bg-gray-950/95 backdrop-blur-md" data-testid="project-status-tabs">
      <div className="flex border-b border-gray-200 dark:border-gray-700/60 p-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {([{ key: 'all', label: 'All' }, ...PROJECT_STATUSES.map((s) => ({ key: s.value, label: s.label }))] as { key: ProjectTab; label: string }[]).map((tab) => {
          const selected = activeTab === tab.key;
          const count = tabCounts[tab.key] || 0;
          const drop = tab.key === 'all' ? null : statusMove.dropTarget(tab.key as ProjectStatus);
          return (
            <button
              key={tab.key}
              {...drop?.props}
              onClick={() => setActiveTab(tab.key)}
              className={classNames(
                'shrink-0 px-5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-all cursor-pointer flex items-center gap-2 select-none focus:outline-none whitespace-nowrap',
                selected
                  ? 'border-blue-600 text-blue-600 dark:border-blue-500 dark:text-blue-400 font-bold bg-white dark:bg-gray-800/40 rounded-t-lg'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200',
                // While dragging: every status that accepts the drop is outlined; the one under the pointer is filled.
                drop?.over
                  ? 'ring-2 ring-inset ring-blue-500 bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-200 rounded-t-lg'
                  : drop?.valid && 'outline-dashed outline-1 -outline-offset-4 outline-blue-400 rounded-t-lg',
              )}
            >
              <span>{tab.label}</span>
              <span className={classNames(
                'text-[10px] px-1.5 py-0.5 rounded-full font-bold',
                selected
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400'
                  : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
              )}>
                {count}
              </span>
            </button>
          );
        })}
      </div>
      </div>
      <p aria-live="polite" className="sr-only">
        {draggedProject ? `Moving ${draggedProject.name}. Drop it on a status tab to change its status.` : ''}
      </p>

      {/* Main Content Displays & UI States */}
      <div className="min-h-[400px]">
        {isLoading ? (
          /* LOADING STATE: Custom skeleton grids or lists */
          viewMode === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 md:gap-5">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700/60 p-5 shadow-sm space-y-4">
                  <div className="flex justify-between items-center">
                    <Skeleton className="h-5 w-1/2" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <div className="space-y-2">
                    <Skeleton className="h-3.5 w-full" />
                    <Skeleton className="h-3.5 w-5/6" />
                    <Skeleton className="h-3.5 w-2/3" />
                  </div>
                  <div className="flex justify-between items-center pt-4 border-t border-gray-50 dark:border-gray-700/40 mt-4">
                    <div className="flex items-center gap-2">
                      <div className="flex -space-x-1.5">
                        <Skeleton className="w-6 h-6 rounded-full" />
                        <Skeleton className="w-6 h-6 rounded-full" />
                      </div>
                      <Skeleton className="h-3 w-12" />
                    </div>
                    <Skeleton className="h-3 w-20" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <TableSkeleton />
          )
        ) : error ? (
          /* ERROR STATE: Failed to load message with reconnect CTA */
          <div className="flex flex-col items-center justify-center text-center py-16 bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700/60 p-6 shadow-sm">
            <div className="w-14 h-14 rounded-full bg-rose-50 dark:bg-rose-950/20 flex items-center justify-center text-rose-500 border border-rose-100 dark:border-rose-900/30 mb-4 shadow-sm animate-pulse">
              <AlertCircle size={26} />
            </div>
            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">Failed to load projects</h3>
            <p className="text-gray-400 dark:text-gray-500 text-xs mt-1.5 max-w-sm mb-6 leading-relaxed">
              {error}
            </p>
            <Button variant="primary" size="md" onClick={loadProjects}>
              <RotateCw size={16} className="mr-2 animate-spin-hover" />
              Retry Connection
            </Button>
          </div>
        ) : displayedProjects.length === 0 ? (
          /* EMPTY STATE: Nice icon placeholder with appropriate instructions */
          <div className="flex flex-col items-center justify-center text-center py-16 bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700/60 p-6 shadow-sm">
            <div className="w-14 h-14 rounded-full bg-gray-50 dark:bg-gray-900/60 flex items-center justify-center text-gray-400 dark:text-gray-500 border border-gray-100 dark:border-gray-700/50 mb-4 shadow-sm">
              <FolderOpen size={26} />
            </div>
            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200">
              {searchQuery
                ? 'No matching projects'
                : projects.length === 0
                  ? 'No projects yet'
                  : activeTab === 'all'
                    ? 'No projects found'
                    : `No ${activeTabLabel} projects`}
            </h3>
            <p className="text-gray-400 dark:text-gray-500 text-xs mt-1.5 max-w-sm mb-6 leading-relaxed">
              {searchQuery
                ? `We couldn't find any projects matching "${searchQuery}". Try editing your keywords.`
                : projects.length === 0
                  ? 'Get started by creating your first project.'
                  : activeTab === 'all'
                    ? 'No projects match the current filters.'
                    : `There are no ${activeTabLabel.toLowerCase()} projects right now. Try another tab or filter.`}
            </p>
            {!searchQuery && projects.length === 0 && (
              <Button variant="primary" size="md" onClick={handleOpenCreateModal}>
                <Plus size={16} className="mr-1.5 stroke-[2.5]" />
                Create your first project
              </Button>
            )}
            {searchQuery && (
              <Button variant="secondary" size="sm" onClick={() => setSearchQuery('')}>
                Clear Search
              </Button>
            )}
          </div>
        ) : (
          /* SUCCESS STATE: Display grid or list */
          <div className="animate-fade-in">
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 md:gap-5">
                {displayedProjects.map((project) => (
                  <ProjectCard 
                    key={project.id} 
                    project={project} 
                    onEdit={handleOpenEditModal} 
                    onArchive={handleOpenArchiveModal}
                    onRestore={handleRestoreClick}
                    onDelete={handleOpenDeleteModal}
                    statusMove={statusMove}
                  />
                ))}
              </div>
            ) : (
              <ProjectList 
                projects={displayedProjects} 
                onEdit={handleOpenEditModal} 
                onArchive={handleOpenArchiveModal}
                onRestore={handleRestoreClick}
                onDelete={handleOpenDeleteModal}
                statusMove={statusMove}
              />
            )}
          </div>
        )}
      </div>

      {/* Create Project Modal popup */}
      <CreateProjectModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setProjectToEdit(null);
        }}
        onSubmit={handleCreateProjectSubmit}
        isSubmitting={isSubmitting}
        projectToEdit={projectToEdit}
      />

      {/* Status-change confirmation (optional reason) — opened by a drop or a status dropdown. */}
      {statusMove.dialog}

      {/* Archive Project Confirmation Dialog Modal */}
      <Modal
        isOpen={!!projectToArchive}
        onClose={() => setProjectToArchive(null)}
        busy={isArchiving}
        title="Archive Project"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed font-semibold">
            Are you sure you want to archive this project?
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            It keeps its current status and shows an Archived label. You can restore it at any time.
          </p>
          <div className="flex gap-3 pt-5 border-t border-gray-100 dark:border-gray-700/50 mt-6">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setProjectToArchive(null)}
              disabled={isArchiving}
              fullWidth
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleArchiveConfirm}
              isLoading={isArchiving}
              disabled={isArchiving}
              fullWidth
            >
              Archive
            </Button>
          </div>
        </div>
      </Modal>

      {/* Permanent Delete Confirmation Dialog Modal */}
      <Modal
        isOpen={!!projectToDelete}
        onClose={() => setProjectToDelete(null)}
        busy={isDeleting}
        title="Permanently Delete Project"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed font-semibold">
            Are you sure you want to permanently delete this project?
          </p>
          <p className="text-xs text-rose-500 dark:text-rose-400 leading-relaxed font-medium">
            This action is irreversible and will permanently delete all project workload details.
          </p>
          <div className="flex gap-3 pt-5 border-t border-gray-100 dark:border-gray-700/50 mt-6">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setProjectToDelete(null)}
              disabled={isDeleting}
              fullWidth
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleDeleteConfirm}
              isLoading={isDeleting}
              disabled={isDeleting}
              fullWidth
            >
              Delete Permanently
            </Button>
          </div>
        </div>
      </Modal>

    </PermissionPageGuard>
  );
}
