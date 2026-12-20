import { apiClient } from './client';

export type AdminRole = 'student' | 'instructor' | 'admin';
export type AdminUserStatus = 'active' | 'suspended';
export type AdminModerationStatus = 'pending' | 'resolved' | 'dismissed';

export interface AdminUserRecord {
  id: string;
  full_name: string;
  email: string;
  status: AdminUserStatus;
  roles: AdminRole[];
  course_count: number;
  joined_at: string;
}

export interface AdminPagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface AdminUserListParams {
  q?: string;
  role?: AdminRole;
  status?: AdminUserStatus;
  page?: number;
  limit?: number;
}

export interface AdminUsersResponse {
  users: AdminUserRecord[];
  pagination: AdminPagination;
}

export interface AdminUserRoleUpdateResponse {
  user: { user_id: string; roles: AdminRole[] };
}

export interface AdminUserStatusUpdateResponse {
  user: { user_id: string; status: AdminUserStatus };
}

export interface AdminPendingCourse {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | null;
  price: number;
  instructor_name: string;
  instructor_email: string;
  submitted_at: string;
  created_at: string;
}

export interface AdminPendingCoursesResponse {
  courses: AdminPendingCourse[];
  pagination: AdminPagination;
}

export interface AdminPendingCourseParams {
  page?: number;
  limit?: number;
}

export interface AdminModerationReport {
  id: string;
  course: { id: string; title: string };
  thread: { id: string; title: string };
  post: { id: string; content: string; is_hidden: boolean };
  reporter: { id: string; full_name: string };
  reason: string;
  status: AdminModerationStatus;
  reviewer_id: string | null;
  reviewed_at: string | null;
  resolution_note: string | null;
  created_at: string;
}

export interface AdminModerationReportsResponse {
  reports: AdminModerationReport[];
  pagination: AdminPagination;
}

export interface AdminModerationReportParams {
  status?: AdminModerationStatus;
  page?: number;
  limit?: number;
}

export const adminQueryKeys = {
  all: ['admin'] as const,
  users: (userId: string, params: AdminUserListParams) => [...adminQueryKeys.all, userId, 'users', params] as const,
  pendingCourses: (userId: string, params: AdminPendingCourseParams) => [...adminQueryKeys.all, userId, 'pending-courses', params] as const,
  moderationReports: (userId: string, params: AdminModerationReportParams) => [...adminQueryKeys.all, userId, 'moderation-reports', params] as const,
};

export async function getAdminUsers(params: AdminUserListParams = {}): Promise<AdminUsersResponse> {
  const { data } = await apiClient.get<AdminUsersResponse>('/admin/users', { params });
  return data;
}

export async function updateAdminUserRole(
  userId: string,
  role: AdminRole,
  action: 'assign' | 'revoke',
): Promise<AdminUserRoleUpdateResponse> {
  const { data } = await apiClient.put<AdminUserRoleUpdateResponse>(
    `/admin/users/${encodeURIComponent(userId)}/role`,
    { role, action },
  );
  return data;
}

export async function setAdminUserSuspended(
  userId: string,
  suspended: boolean,
): Promise<AdminUserStatusUpdateResponse> {
  const { data } = await apiClient.put<AdminUserStatusUpdateResponse>(
    `/admin/users/${encodeURIComponent(userId)}/suspend`,
    { suspended },
  );
  return data;
}

export async function getAdminPendingCourses(
  params: AdminPendingCourseParams = {},
): Promise<AdminPendingCoursesResponse> {
  const { data } = await apiClient.get<AdminPendingCoursesResponse>('/admin/courses/pending', { params });
  return data;
}

export async function reviewAdminCourse(
  courseId: string,
  input: { decision: 'approved' | 'rejected'; comment?: string },
): Promise<{ course: { id: string; status: 'approved' | 'rejected'; updated_at: string } }> {
  const { data } = await apiClient.post(`/courses/${encodeURIComponent(courseId)}/approve`, input);
  return data;
}

export async function getAdminModerationReports(
  params: AdminModerationReportParams = {},
): Promise<AdminModerationReportsResponse> {
  const { data } = await apiClient.get<AdminModerationReportsResponse>('/admin/moderation/flagged-posts', { params });
  return data;
}

export async function reviewAdminModerationReport(
  reportId: string,
  input: { decision: 'resolve' | 'dismiss'; resolution_note?: string },
): Promise<{ report: { id: string; status: AdminModerationStatus; reviewed_at: string | null; resolution_note: string | null } }> {
  const { data } = await apiClient.patch(`/moderation/reports/${encodeURIComponent(reportId)}`, input);
  return data;
}
