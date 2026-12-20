import { apiClient } from './client';

export type NotificationStatus = 'all' | 'read' | 'unread';

export interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  notifications: NotificationRecord[];
  unread_count: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export interface NotificationListParams {
  status: NotificationStatus;
  page: number;
  limit: number;
}

export interface NotificationReadResponse {
  id: string;
  is_read: true;
  read_at: string | null;
}

export interface NotificationDismissResponse {
  id: string;
  dismissed: true;
}

export const notificationQueryKeys = {
  all: ['notifications'] as const,
  forUser: (userId: string) => [...notificationQueryKeys.all, userId] as const,
  list: (userId: string, params: NotificationListParams) => [
    ...notificationQueryKeys.forUser(userId),
    'list',
    params.status,
    params.page,
    params.limit,
  ] as const,
  summary: (userId: string) => [...notificationQueryKeys.forUser(userId), 'summary'] as const,
};

export async function getMyNotifications(params: NotificationListParams): Promise<NotificationListResponse> {
  const { data } = await apiClient.get<NotificationListResponse>('/notifications/me', { params });
  return data;
}

export async function markNotificationRead(notificationId: string): Promise<NotificationReadResponse> {
  const { data } = await apiClient.patch<NotificationReadResponse>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
  );
  return data;
}

export async function markAllNotificationsRead(): Promise<{ updated_count: number; read_at: string }> {
  const { data } = await apiClient.post<{ updated_count: number; read_at: string }>('/notifications/read-all', {});
  return data;
}

export async function dismissMyNotification(notificationId: string): Promise<NotificationDismissResponse> {
  const { data } = await apiClient.delete<NotificationDismissResponse>(
    `/notifications/${encodeURIComponent(notificationId)}`,
  );
  return data;
}
