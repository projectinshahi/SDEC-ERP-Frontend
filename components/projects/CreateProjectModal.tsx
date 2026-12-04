'use client';

import { useState, useEffect, useRef } from 'react';
import { Modal } from '@/components/Modal';
import { Button } from '@/components/Button';
import { Loader2 } from 'lucide-react';
import { InputField } from './InputField';
import { TextareaField } from './TextareaField';
import { ProjectMemberTable, MemberDetail } from './ProjectMemberTable';
import { SingleSelectMember } from './SingleSelectMember';
import { Project } from './ProjectCard';
import { fetchUsers } from '@/lib/api/users';
import { fetchProjectCategories } from '@/lib/api/projects';
import { PROJECT_STATUSES, ProjectStatus, normalizeProjectStatus } from '@/lib/projects/projectStatus';
import { STATUS_REASON_MAX } from '@/components/projects/ProjectStatusChangeDialog';

// Fallback list shown if the live category endpoint is unreachable (mirrors the
// DB seed). The live list is the source of truth whenever it loads.
const DEFAULT_CATEGORIES = ['ERP', 'E-Commerce', 'Website', 'Internal', 'CRM', 'Mobile App', 'Web App'];

export interface ProjectFormData {
  name: string;
  description: string;
  startDate: string;
  endDate?: string;
  memberDetails: MemberDetail[];
  owner_id: number | null;
  /** Business classification (category NAME) — required, DB-managed list. */
  category: string;
  /** Manual lifecycle status — managed from the Edit Project modal. */
  status?: ProjectStatus;
  /** Optional reason, sent only when the Edit modal changes the status (stored with that transition). */
  statusReason?: string;
}

interface CreateProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: ProjectFormData) => void;
  isSubmitting?: boolean;
  projectToEdit?: Project | null;
}

// Local helper to get today's date in YYYY-MM-DD in local time
const getTodayDateString = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export function CreateProjectModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
  projectToEdit = null,
}: CreateProjectModalProps) {
  const isEditMode = !!projectToEdit;

  const initialFormState = (): ProjectFormData => ({
    name: '',
    description: '',
    startDate: getTodayDateString(),
    endDate: '',
    memberDetails: [],
    owner_id: null,
    category: '',
  });

  const [formData, setFormData] = useState<ProjectFormData>(initialFormState());
  const [errors, setErrors] = useState<Partial<Record<keyof ProjectFormData, string>>>({});
  const [isResolvingMembers, setIsResolvingMembers] = useState<boolean>(false);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Load the live, DB-managed category list whenever the modal opens. Falls back
  // to the seeded defaults if the endpoint is unreachable.
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchProjectCategories()
      .then((cats) => { if (active && cats.length) setCategories(cats.map((c) => c.name)); })
      .catch((err) => {
        console.warn('Failed to load project categories; using seeded defaults:', err);
        if (active) setCategories(DEFAULT_CATEGORIES);
      });
    return () => { active = false; };
  }, [isOpen]);

  // Focus and pre-fill form when modal state changes
  useEffect(() => {
    if (!isOpen) return;

    const initializeForm = async () => {
      setErrors({});

      if (projectToEdit) {
        setIsResolvingMembers(true);
        let resolvedIds: number[] = [];

        try {
          // Load users to resolve project's member name strings back to their numeric IDs
          const allUsers = await fetchUsers();
          resolvedIds = projectToEdit.members
            .map((name) => allUsers.find((u) => u.name.toLowerCase() === name.toLowerCase())?.id)
            .filter((id): id is number => id !== undefined);
        } catch (err) {
          console.warn('Failed to fetch system users for mapping names in CreateProjectModal, using mock fallbacks:', err);
          // High-fidelity fallback mapping index
          const mockUsers: Record<string, number> = {
            'John Doe': 1,
            'Jane Smith': 2,
            'Alice Cooper': 3,
            'Bob Johnson': 4,
            'Charlie Brown': 5,
            'Diana Prince': 6
          };
          resolvedIds = projectToEdit.members
            .map((name) => mockUsers[name])
            .filter((id): id is number => id !== undefined);
        } finally {
          setIsResolvingMembers(false);
        }

        const prefilledMemberDetails = projectToEdit.memberDetails || resolvedIds.map(id => ({ userId: id, role: 'viewer', capacityPoints: 0 }));

        setFormData({
          name: projectToEdit.name,
          description: projectToEdit.description || '',
          startDate: projectToEdit.startDate || getTodayDateString(),
          endDate: projectToEdit.endDate || '',
          memberDetails: prefilledMemberDetails,
          owner_id: projectToEdit.owner_id || null,
          category: projectToEdit.category || '',
          status: normalizeProjectStatus(projectToEdit.status),
        });
      } else {
        setFormData(initialFormState());
      }

      // Small timeout to allow visual transition animation to complete
      setTimeout(() => {
        nameInputRef.current?.focus();
      }, 150);
    };

    initializeForm();
  }, [isOpen, projectToEdit]);

  // Validation function enforcing correct bounds and required inputs
  const validateForm = (data: ProjectFormData) => {
    const tempErrors: Partial<Record<keyof ProjectFormData, string>> = {};

    if (!data.name.trim()) {
      tempErrors.name = 'Project name is required';
    } else if (data.name.length > 50) {
      tempErrors.name = 'Project name must be 50 characters or less';
    }

    if (data.description && data.description.length > 300) {
      tempErrors.description = 'Description must be 300 characters or less';
    }

    if (!data.startDate) {
      tempErrors.startDate = 'Start date is required';
    }

    // Project category is OPTIONAL — no validation. Empty is stored as null.

    // End date validation: must be on or after start date
    // if (data.startDate && data.endDate) {
    //   const start = new Date(data.startDate);
    //   const end = new Date(data.endDate);
    //   if (end < start) {
    //     tempErrors.endDate = 'End date must be on or after start date';
    //   }
    // }
    if (data.startDate && data.endDate) {
  const start = new Date(data.startDate);
  const end = new Date(data.endDate);

  if (end <= start) {
    tempErrors.endDate =
      'End date must be greater than the start date';
  }
}

    if (data.memberDetails.length === 0) {
      tempErrors.memberDetails = 'At least one team member must be assigned';
    } else if (data.memberDetails.some(m => !m.userId)) {
      tempErrors.memberDetails = 'Please select a user for all member rows';
    }

    return tempErrors;
  };

  // Run validation triggers on form modifications
  useEffect(() => {
    if (formData.name || formData.memberDetails.length > 0 || formData.endDate) {
      const formErrors = validateForm(formData);
      setErrors(formErrors);
    }
  }, [formData]);

  // Edit mode: is the selected status different from the saved one?
  const statusChanged = isEditMode && !!projectToEdit && !!formData.status
    && formData.status !== normalizeProjectStatus(projectToEdit.status);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const formErrors = validateForm(formData);
    if (Object.keys(formErrors).length > 0) {
      setErrors(formErrors);
      return;
    }

    // The reason belongs to a status change; with no change there is nothing to attach it to.
    const { statusReason, ...rest } = formData;
    onSubmit(statusChanged ? { ...rest, statusReason: statusReason?.trim() || undefined } : rest);
  };

  const handleClose = () => {
    if (isSubmitting || isResolvingMembers) return;
    setFormData(initialFormState());
    setErrors({});
    onClose();
  };

  // Enforce submit-disable if form has active validation errors
  const validationErrors = validateForm(formData);
  const isValid = Object.keys(validationErrors).length === 0;

  return (
    <Modal
      confirmDiscard
      isOpen={isOpen}
      onClose={handleClose}
      title={isEditMode ? 'Edit Project' : 'Create New Project'}
      size="md"
    >
      <form onSubmit={handleSubmit} className="flex flex-col h-full max-h-[80vh]">
        {/* Scrollable Input Drawer */}
        <div className="space-y-5 pr-1 overflow-y-auto max-h-[50vh] pb-4">
          {/* Project Name */}
          <InputField
            ref={nameInputRef}
            label="Project Name"
            id="project-name"
            required
            disabled={isSubmitting || isResolvingMembers}
            placeholder="Enter project name"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            error={errors.name}
          />

          {/* Description */}
          <TextareaField
            label="Description"
            id="project-desc"
            disabled={isSubmitting || isResolvingMembers}
            placeholder="Enter project description"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            error={errors.description}
            rows={3}
          />

          {/* Start and End Dates Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InputField
              type="date"
              label="Start Date"
              id="project-start-date"
              required
              disabled={isSubmitting || isResolvingMembers}
              value={formData.startDate}
              onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
              error={errors.startDate}
            />

            {/* <InputField
              type="date"
              label="End Date (Optional)"
              id="project-end-date"
              disabled={isSubmitting || isResolvingMembers}
              value={formData.endDate || ''}
              onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
              error={errors.endDate}
            /> */}
            <InputField
  type="date"
  label="End Date (Optional)"
  id="project-end-date"
  disabled={isSubmitting || isResolvingMembers}
  value={formData.endDate || ''}
  min={
    formData.startDate
      ? new Date(
          new Date(formData.startDate).getTime() + 86400000
        )
          .toISOString()
          .split('T')[0]
      : undefined
  }
  onChange={(e) =>
    setFormData({ ...formData, endDate: e.target.value })
  }
  error={errors.endDate}
/>
          </div>

          {/* Project Category — optional classification (live, DB-managed list) */}
          <div className="w-full">
            <label
              htmlFor="project-category"
              className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5"
            >
              Project Category <span className="text-gray-400 font-normal">(Optional)</span>
            </label>
            <select
              id="project-category"
              disabled={isSubmitting || isResolvingMembers}
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className="w-full px-3.5 py-2 border rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all duration-200 leading-normal border-gray-300/80 dark:border-gray-700/60 focus:border-blue-500 dark:focus:border-blue-400"
            >
              <option value="">No category</option>
              {(formData.category && !categories.includes(formData.category)
                ? [formData.category, ...categories]
                : categories
              ).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Project Status — manual lifecycle management (Edit mode only) */}
          {isEditMode && (
            <div className="w-full">
              <label
                htmlFor="project-status"
                className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5"
              >
                Project Status <span className="text-rose-500" aria-hidden="true">*</span>
              </label>
              <select
                id="project-status"
                required
                disabled={isSubmitting || isResolvingMembers}
                value={formData.status ?? 'active'}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as ProjectStatus })}
                className="w-full px-3.5 py-2 border rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all duration-200 leading-normal border-gray-300/80 dark:border-gray-700/60 focus:border-blue-500 dark:focus:border-blue-400"
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
              {formData.status && (
                <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1.5 leading-snug">
                  {PROJECT_STATUSES.find((s) => s.value === formData.status)?.description}
                </p>
              )}
              {/* Optional reason — shown only when the status is being changed. */}
              {statusChanged && (
                <div className="mt-3">
                  <label
                    htmlFor="project-status-reason"
                    className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5"
                  >
                    Reason for status change <span className="font-normal text-gray-400">(optional)</span>
                  </label>
                  <textarea
                    id="project-status-reason"
                    rows={3}
                    maxLength={STATUS_REASON_MAX}
                    disabled={isSubmitting || isResolvingMembers}
                    value={formData.statusReason ?? ''}
                    onChange={(e) => setFormData({ ...formData, statusReason: e.target.value })}
                    placeholder="e.g. Waiting for client approval."
                    className="w-full px-3.5 py-2 border rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all duration-200 leading-normal border-gray-300/80 dark:border-gray-700/60 focus:border-blue-500 dark:focus:border-blue-400"
                  />
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1 text-right">
                    {(formData.statusReason ?? '').length}/{STATUS_REASON_MAX}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Team Member assignment searchable picker */}
          <ProjectMemberTable
            memberDetails={formData.memberDetails}
            onChange={(details) => setFormData({ ...formData, memberDetails: details })}
            error={errors.memberDetails}
          />

          {/* Project Owner assignment searchable picker */}
          <SingleSelectMember
            selectedId={formData.owner_id}
            onChange={(id) => setFormData({ ...formData, owner_id: id })}
          />
        </div>

        {/* Sticky footer buttons */}
        <div className="flex items-center gap-3 pt-5 border-t border-gray-100 dark:border-gray-700/50 mt-4 bg-white dark:bg-gray-800">
          <Button
            type="button"
            variant="secondary"
            onClick={handleClose}
            disabled={isSubmitting || isResolvingMembers}
            className="flex-1 font-semibold border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/40 text-gray-700 dark:text-gray-300"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={!isValid || isSubmitting || isResolvingMembers}
            className="flex-1 font-semibold flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 size={16} className="animate-spin text-white" />
                <span>{isEditMode ? 'Saving...' : 'Creating...'}</span>
              </>
            ) : (
              <span>{isEditMode ? 'Save Changes' : 'Create Project'}</span>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
