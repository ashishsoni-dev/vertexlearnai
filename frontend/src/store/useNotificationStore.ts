import { create } from 'zustand';
import type { RoleName } from '../types';

export type NotificationCategory = 'Announcement' | 'Assignment' | 'Feedback' | 'Discussion' | 'Course review' | 'Moderation' | 'System';

export interface DemoNotification {
  id: string;
  role: RoleName;
  category: NotificationCategory;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  href?: string;
}

export type NewDemoNotification = Omit<DemoNotification, 'id' | 'createdAt' | 'read'> & {
  createdAt?: string;
};

interface NotificationState {
  items: DemoNotification[];
  addNotification: (notification: NewDemoNotification) => void;
  markAsRead: (notificationId: string) => void;
  markAllAsRead: (role: RoleName) => void;
  dismissNotification: (notificationId: string) => void;
}

const initialNotifications: DemoNotification[] = [
  {
    id: 'student-notice-announcement', role: 'student', category: 'Announcement',
    title: 'New course announcement', message: 'Maya Chen shared an update in JavaScript Foundations.',
    createdAt: 'Today · 9:15 AM', read: false, href: '/student/courses/javascript-foundations/learn?tab=announcements',
  },
  {
    id: 'student-notice-feedback', role: 'student', category: 'Feedback',
    title: 'Assignment feedback is available', message: 'Instructor feedback is ready to review in your learning workspace.',
    createdAt: 'Yesterday · 4:30 PM', read: false, href: '/student/assignments',
  },
  {
    id: 'student-notice-discussion', role: 'student', category: 'Discussion',
    title: 'A discussion has a new reply', message: 'There is a new response in JavaScript Foundations discussions.',
    createdAt: 'Nov 10 · 2:10 PM', read: true, href: '/student/courses/javascript-foundations/discussions',
  },
  {
    id: 'instructor-notice-submission', role: 'instructor', category: 'Assignment',
    title: 'Submissions need review', message: 'There are sample learner submissions waiting in Instructor Operations.',
    createdAt: 'Today · 10:20 AM', read: false, href: '/instructor/operations',
  },
  {
    id: 'instructor-notice-discussion', role: 'instructor', category: 'Discussion',
    title: 'A learner started a discussion', message: 'A new question was posted in JavaScript Foundations.',
    createdAt: 'Yesterday · 1:40 PM', read: false, href: '/instructor/operations',
  },
  {
    id: 'admin-notice-course', role: 'admin', category: 'Course review',
    title: 'Course awaiting review', message: 'A sample course submission is waiting in the approval queue.',
    createdAt: 'Today · 8:45 AM', read: false, href: '/admin/courses/pending',
  },
  {
    id: 'admin-notice-report', role: 'admin', category: 'Moderation',
    title: 'Reported content needs attention', message: 'There are sample discussion reports awaiting review.',
    createdAt: 'Yesterday · 11:05 AM', read: true, href: '/admin/moderation',
  },
];

function makeId() {
  return `notification-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Local-only, role-scoped notifications for the Phase 1 demo. */
export const useNotificationStore = create<NotificationState>((set) => ({
  items: initialNotifications,
  addNotification: (notification) => set((state) => ({
    items: [
      {
        ...notification,
        id: makeId(),
        createdAt: notification.createdAt ?? 'Just now · Local demo',
        read: false,
      },
      ...state.items,
    ].slice(0, 60),
  })),
  markAsRead: (notificationId) => set((state) => ({
    items: state.items.map((item) => item.id === notificationId ? { ...item, read: true } : item),
  })),
  markAllAsRead: (role) => set((state) => ({
    items: state.items.map((item) => item.role === role ? { ...item, read: true } : item),
  })),
  dismissNotification: (notificationId) => set((state) => ({
    items: state.items.filter((item) => item.id !== notificationId),
  })),
}));
