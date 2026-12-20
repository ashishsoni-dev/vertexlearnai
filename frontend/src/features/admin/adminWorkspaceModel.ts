import type {
  AdminModerationStatus,
  AdminRole,
  AdminUserRecord,
  AdminUserStatus,
} from '../../services/api/adminApi';

export const ADMIN_ROLE_OPTIONS: Array<{ value: AdminRole; label: string }> = [
  { value: 'student', label: 'Student' },
  { value: 'instructor', label: 'Instructor' },
  { value: 'admin', label: 'Admin' },
];

export function formatAdminRole(role: AdminRole): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export function getAdminRoleAction(roles: AdminRole[], role: AdminRole): 'assign' | 'revoke' {
  return roles.includes(role) ? 'revoke' : 'assign';
}

export function canRevokeAdminRole(roles: AdminRole[], role: AdminRole): boolean {
  return roles.includes(role) && roles.length > 1;
}

export function formatAdminUserStatus(status: AdminUserStatus): string {
  return status === 'active' ? 'Active' : 'Suspended';
}

export function formatAdminModerationStatus(status: AdminModerationStatus): string {
  if (status === 'pending') return 'Under review';
  return status === 'resolved' ? 'Resolved' : 'Dismissed';
}

export function getAdminUserInitials(name: string): string {
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]);
  return initials.join('').toUpperCase() || 'U';
}

export function formatAdminDate(value: string | null | undefined): string {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatAdminCoursePrice(price: number): string {
  if (!Number.isFinite(price) || price < 0) return 'Price unavailable';
  if (price === 0) return 'Free course';
  return `Paid price metadata: ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(price)} · checkout disabled`;
}

export function canManageAdminUser(currentUserId: string | undefined, target: AdminUserRecord): boolean {
  return Boolean(currentUserId) && target.id !== currentUserId;
}

export function getManagedCourseCount(user: AdminUserRecord): string {
  return user.roles.includes('instructor') ? String(user.course_count) : '—';
}
