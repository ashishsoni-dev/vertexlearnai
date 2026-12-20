import type { DemoCourse } from '../types';

export const demoCourses: DemoCourse[] = [
  {
    id: 'javascript-foundations',
    title: 'JavaScript Foundations',
    category: 'Web Development',
    difficulty: 'Beginner',
    description: 'Learn the building blocks of modern JavaScript through guided lessons and practice.',
    progress: 68,
    lessons: 24,
    duration: '8h 20m',
    instructor: 'Maya Chen',
    rating: 4.8,
    pricingTier: 'Free demo',
  },
  {
    id: 'react-application-design',
    title: 'React Application Design',
    category: 'Frontend Engineering',
    difficulty: 'Intermediate',
    description: 'Understand reusable components, application state and clean frontend architecture.',
    progress: 32,
    lessons: 31,
    duration: '11h 10m',
    instructor: 'Daniel Brooks',
    rating: 4.6,
    pricingTier: 'Paid tier — unavailable in P1',
  },
  {
    id: 'python-data-literacy',
    title: 'Python for Data Literacy',
    category: 'Data & AI',
    difficulty: 'Beginner',
    description: 'Explore data types, simple analysis and responsible use of data with Python.',
    progress: 0,
    lessons: 18,
    duration: '6h 45m',
    instructor: 'Aarav Mehta',
    rating: 4.7,
    pricingTier: 'Free demo',
  },
];

export const dashboardMetrics = [
  { label: 'Learning hours', value: '12.5', note: 'Illustrative demo data' },
  { label: 'Lessons completed', value: '18', note: 'Illustrative demo data' },
  { label: 'Current streak', value: '4 days', note: 'Illustrative demo data' },
];

export const demoNav = {
  student: [
    { label: 'Dashboard', to: '/student/dashboard', icon: 'LayoutDashboard' },
    { label: 'My courses', to: '/student/courses', icon: 'BookOpen' },
    { label: 'AI Tutor', to: '/student/ai-tutor', icon: 'Sparkles' },
    { label: 'Assignments', to: '/student/assignments', icon: 'ClipboardList' },
    { label: 'Learning center', to: '/student/learning-center', icon: 'GraduationCap' },
    { label: 'Notifications', to: '/student/notifications', icon: 'Bell' },
  ],
  instructor: [
    { label: 'Dashboard', to: '/instructor/dashboard', icon: 'LayoutDashboard' },
    { label: 'My courses', to: '/instructor/courses', icon: 'BookOpen' },
    { label: 'Course builder', to: '/instructor/courses/new', icon: 'FolderKanban' },
    { label: 'Operations', to: '/instructor/operations', icon: 'ClipboardList' },
    { label: 'Notifications', to: '/instructor/notifications', icon: 'Bell' },
  ],
  admin: [
    { label: 'Dashboard', to: '/admin/dashboard', icon: 'LayoutDashboard' },
    { label: 'Users & roles', to: '/admin/users', icon: 'Users' },
    { label: 'Course approvals', to: '/admin/courses/pending', icon: 'ShieldCheck' },
    { label: 'Moderation', to: '/admin/moderation', icon: 'MessageSquareWarning' },
    { label: 'Analytics', to: '/admin/analytics', icon: 'ChartNoAxesCombined' },
    { label: 'Notifications', to: '/admin/notifications', icon: 'Bell' },
  ],
} as const;

export const pageDescriptions: Record<string, string> = {
  '/student/dashboard': 'A clear overview of your learning activity and next steps.',
  '/student/courses': 'Your enrolled courses and learning progress.',
  '/student/ai-tutor': 'Course-scoped learning help with clearly labelled sample responses.',
  '/student/assignments': 'Assignment deadlines, submissions and quiz activity.',
  '/student/learning-center': 'Your notes, bookmarks, certificates and learning milestones.',
  '/student/notifications': 'Updates and reminders from your courses.',
  '/instructor/notifications': 'Updates about learner activity, reviews and course activity.',
  '/admin/notifications': 'Updates about platform governance and moderation activity.',
  '/instructor/dashboard': 'A snapshot of your courses and learner activity.',
  '/instructor/courses': 'Create and manage your own course drafts.',
  '/instructor/courses/new': 'Prepare course details and a draft curriculum.',
  '/instructor/operations': 'Assignments, quizzes, review, analytics and announcements.',
  '/admin/dashboard': 'A platform overview using illustrative demo data.',
  '/admin/users': 'Preview user and role-management controls.',
  '/admin/courses/pending': 'Review the local demo course approval queue.',
  '/admin/moderation': 'Review sample reported course discussion content.',
  '/admin/analytics': 'Illustrative platform metrics; calculation definitions remain pending.',
};
