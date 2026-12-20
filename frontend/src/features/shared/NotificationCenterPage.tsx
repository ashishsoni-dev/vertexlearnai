import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, ChevronLeft, ChevronRight, Inbox, RefreshCw, Trash2 } from 'lucide-react';
import type { RoleName } from '../../types';
import { useAuthStore } from '../../store/useAuthStore';
import {
  dismissMyNotification,
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationQueryKeys,
} from '../../services/api/notificationsApi';
import { getApiErrorMessage } from '../../services/api/client';
import { formatNotificationDate, getNotificationPageCount, toNotificationStatus, type NotificationFilter } from './notificationModel';

interface NotificationCenterPageProps {
  role: RoleName;
}

const roleLabels: Record<RoleName, string> = {
  student: 'Student', instructor: 'Instructor', admin: 'Admin',
};

const PAGE_SIZE = 20;

export function NotificationCenterPage({ role }: NotificationCenterPageProps) {
  const [filter, setFilter] = useState<NotificationFilter>('All');
  const [page, setPage] = useState(1);
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const status = toNotificationStatus(filter);
  const listParams = { status, page, limit: PAGE_SIZE } as const;
  const queryKey = notificationQueryKeys.list(user?.id ?? '', listParams);
  const notificationsQuery = useQuery({
    queryKey,
    queryFn: () => getMyNotifications(listParams),
    enabled: Boolean(user?.id),
  });

  const invalidateUserNotifications = async () => {
    if (!user?.id) return;
    await queryClient.invalidateQueries({ queryKey: notificationQueryKeys.forUser(user.id) });
  };

  const markReadMutation = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: invalidateUserNotifications,
  });
  const markAllMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: invalidateUserNotifications,
  });
  const dismissMutation = useMutation({
    mutationFn: dismissMyNotification,
    onSuccess: invalidateUserNotifications,
  });

  const response = notificationsQuery.data;
  const notifications = response?.notifications ?? [];
  const unreadCount = response?.unread_count ?? 0;
  const totalCount = response?.pagination.total ?? 0;
  const pageCount = getNotificationPageCount(response?.pagination.total_pages);
  const mutationError = markReadMutation.error ?? markAllMutation.error ?? dismissMutation.error;

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function changeFilter(nextFilter: NotificationFilter) {
    setFilter(nextFilter);
    setPage(1);
  }

  return (
    <div className="screen-page notification-page">
      <header className="notification-hero">
        <div className="notification-hero-icon"><Bell size={25} /></div>
        <div className="notification-hero-copy">
          <span className="notification-eyebrow">{roleLabels[role]} WORKSPACE</span>
          <h1>Notifications</h1>
          <p>Updates and reminders from your learning workspace.</p>
        </div>
        <div className="notification-hero-count"><strong>{unreadCount}</strong><span>Unread</span></div>
      </header>

      <section className="notification-panel" aria-label="Notifications">
        <div className="notification-panel-heading">
          <div>
            <h2>Your updates</h2>
            <p>{notificationsQuery.isPending ? 'Loading your notifications…' : `${totalCount} in-app notifications`}</p>
          </div>
          <button
            type="button"
            className="notification-mark-all"
            onClick={() => markAllMutation.mutate()}
            disabled={unreadCount === 0 || markAllMutation.isPending || notificationsQuery.isPending}
          >
            <CheckCheck size={16} /> {markAllMutation.isPending ? 'Marking…' : 'Mark all as read'}
          </button>
        </div>

        <div className="notification-toolbar">
          <div className="notification-filters" role="group" aria-label="Filter notifications">
            {(['All', 'Unread'] as const).map((option) => (
              <button
                type="button"
                key={option}
                className={filter === option ? 'active' : ''}
                onClick={() => changeFilter(option)}
                aria-pressed={filter === option}
              >
                {option}{option === 'Unread' ? ` (${unreadCount})` : ''}
              </button>
            ))}
          </div>
          <span className="notification-demo-note">This list shows in-app notifications</span>
        </div>

        {mutationError ? (
          <p className="notification-error" role="alert">
            {getApiErrorMessage(mutationError, 'The notification could not be updated. Please try again.')}
          </p>
        ) : null}

        <div className="notification-list" aria-live="polite">
          {notificationsQuery.isPending ? (
            <div className="notification-empty"><RefreshCw size={26} /><strong>Loading notifications</strong><span>Your latest account updates are being retrieved.</span></div>
          ) : notificationsQuery.isError ? (
            <div className="notification-empty" role="alert">
              <Inbox size={30} />
              <strong>Notifications couldn't load</strong>
              <span>{getApiErrorMessage(notificationsQuery.error, 'Please try again.')}</span>
              <button type="button" className="notification-retry" onClick={() => void notificationsQuery.refetch()}>Try again</button>
            </div>
          ) : notifications.length > 0 ? notifications.map((notification) => (
            <article className={`notification-item${notification.is_read ? ' is-read' : ' is-unread'}`} key={notification.id}>
              <div className="notification-item-main">
                <span className="notification-category-icon"><Bell size={17} /></span>
                <span className="notification-item-copy">
                  <span className="notification-item-topline">
                    <strong>{notification.title}</strong>
                    {!notification.is_read ? <i aria-label="Unread" /> : null}
                  </span>
                  <span className="notification-item-message">{notification.body}</span>
                  <span className="notification-item-meta">
                    <span>In-app notification</span>
                    <span>{formatNotificationDate(notification.created_at)}</span>
                    {notification.read_at ? <span>Read {formatNotificationDate(notification.read_at)}</span> : null}
                  </span>
                </span>
              </div>
              <div className="notification-item-actions">
                {!notification.is_read ? (
                  <button
                    type="button"
                    title="Mark as read"
                    aria-label={`Mark ${notification.title} as read`}
                    onClick={() => markReadMutation.mutate(notification.id)}
                    disabled={markReadMutation.isPending}
                  ><Check size={16} /></button>
                ) : null}
                <button
                  type="button"
                  title="Dismiss"
                  aria-label={`Dismiss ${notification.title}`}
                  onClick={() => dismissMutation.mutate(notification.id)}
                  disabled={dismissMutation.isPending}
                ><Trash2 size={16} /></button>
              </div>
            </article>
          )) : (
            <div className="notification-empty">
              <Inbox size={30} />
              <strong>{filter === 'Unread' ? 'You are all caught up' : 'No notifications yet'}</strong>
              <span>{filter === 'Unread' ? 'There are no unread updates for this account.' : 'New account updates will appear here.'}</span>
            </div>
          )}
        </div>

        {!notificationsQuery.isPending && !notificationsQuery.isError && pageCount > 1 ? (
          <div className="notification-pagination" aria-label="Notification pages">
            <span>Page {page} of {pageCount}</span>
            <div>
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} aria-label="Previous page"><ChevronLeft size={17} /></button>
              <button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount} aria-label="Next page"><ChevronRight size={17} /></button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
