import type { NotificationStatus } from '../../services/api/notificationsApi';

export type NotificationFilter = 'All' | 'Unread';

export function toNotificationStatus(filter: NotificationFilter): NotificationStatus {
  return filter === 'Unread' ? 'unread' : 'all';
}

export function getNotificationPageCount(totalPages: number | null | undefined): number {
  if (typeof totalPages !== 'number' || !Number.isFinite(totalPages) || totalPages < 1) return 1;
  return Math.floor(totalPages);
}

export function formatNotificationDate(value: string, locale = 'en-IN'): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
