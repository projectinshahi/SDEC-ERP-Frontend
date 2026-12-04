/**
 * User Management Types
 *
 * Permission arrays should contain valid PermissionKey values
 * from `@/lib/permissions/permission.types` (e.g. 'user.create', 'role.read').
 */

export interface User {
  id: string;
  name: string;
  email: string;
  roles: string[];
  status: 'active' | 'inactive';
  createdAt: string;
  /** How the user appears on project assignments / the Projects report (e.g. Developer). Not a permission. */
  projectDesignation?: string | null;
}

/** Allowed project designations (the backend validates the same list). */
export const PROJECT_DESIGNATIONS = ['Developer', 'Project Manager', 'Designer', 'Tester', 'Other'] as const;

export interface Role {
  id: string;
  name: string;
  description: string;
  /** Array of PermissionKey values (e.g. 'user.create', 'task.read', 'role.delete') */
  permissions: string[];
  userCount?: number;
  users?: { id: number; name: string; email: string }[];
}

export interface Permission {
  id: string;
  name: string;
  description: string;
  category: string;
}

export type UserFormData = Omit<User, 'id' | 'createdAt'> & {
  password: string;
};

export type RoleFormData = Omit<Role, 'id' | 'userCount'>;
