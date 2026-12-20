export type InstructorMetricIcon = 'learners' | 'courses' | 'completion' | 'reviews';

export interface InstructorMetric {
  label: string;
  value: string;
  detail: string;
  icon: InstructorMetricIcon;
  tone: 'violet' | 'cyan' | 'green' | 'amber';
}

export interface InstructorCourse {
  id: string;
  title: string;
  category: string;
  learners: number;
  completion: number;
  status: 'Published' | 'Draft';
  tone: 'violet' | 'cyan' | 'green' | 'amber';
}

// All dashboard figures are fictional sample data for the Phase 1 instructor preview.
export const instructorDashboardData = {
  instructorName: 'Maya Chen',
  metrics: [
    {
      label: 'Total enrollments',
      value: '3,842',
      detail: 'Across sample courses',
      icon: 'learners',
      tone: 'violet',
    },
    {
      label: 'Courses managed',
      value: '4',
      detail: '3 published · 1 draft',
      icon: 'courses',
      tone: 'cyan',
    },
    {
      label: 'Average completion',
      value: '78%',
      detail: 'Across enrolled learners',
      icon: 'completion',
      tone: 'green',
    },
    {
      label: 'Pending reviews',
      value: '12',
      detail: 'Assignments and quizzes',
      icon: 'reviews',
      tone: 'amber',
    },
  ] satisfies InstructorMetric[],
  courses: [
    {
      id: 'javascript-foundations',
      title: 'JavaScript Foundations',
      category: 'Web Development',
      learners: 1240,
      completion: 78,
      status: 'Published',
      tone: 'violet',
    },
    {
      id: 'react-application-design',
      title: 'React Application Design',
      category: 'Frontend Engineering',
      learners: 982,
      completion: 81,
      status: 'Published',
      tone: 'cyan',
    },
    {
      id: 'python-data-literacy',
      title: 'Python for Data Literacy',
      category: 'Data & AI',
      learners: 756,
      completion: 76,
      status: 'Published',
      tone: 'green',
    },
    {
      id: 'ui-design-essentials',
      title: 'UI Design Essentials',
      category: 'Design',
      learners: 864,
      completion: 74,
      status: 'Draft',
      tone: 'amber',
    },
  ] satisfies InstructorCourse[],
  performance: {
    labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5', 'Week 6'],
    enrollments: [260, 370, 510, 590, 740, 890],
    completions: [90, 155, 245, 320, 445, 610],
  },
  learnerProgress: {
    completionPercent: 78,
    completed: '2,991',
    inProgress: '612',
    notStarted: '239',
  },
  pendingReviews: [
    { id: 'assignment-review', label: 'Assignment submissions', count: 8, detail: '8 waiting for review', icon: 'assignment' },
    { id: 'quiz-review', label: 'Quiz attempts', count: 3, detail: '3 attempts to review', icon: 'quiz' },
    { id: 'short-answer-review', label: 'Short-answer responses', count: 1, detail: '1 needs manual grading', icon: 'response' },
  ],
  insights: [
    { label: 'Average quiz score', value: '82%', icon: 'quiz' },
    { label: 'Average time-on-task', value: '42 min', icon: 'time' },
    { label: 'Lecture drop-off', value: '18%', icon: 'dropoff' },
  ],
  recentActivity: [
    { id: 'activity-enrollment', title: '12 new enrollments', detail: 'Full-Stack Web Development', when: '2 hours ago', icon: 'learners' },
    { id: 'activity-quiz', title: '3 quiz attempts submitted', detail: 'React for Beginners', when: '5 hours ago', icon: 'quiz' },
    { id: 'activity-lesson', title: 'New lesson added', detail: 'Working with APIs', when: 'Yesterday', icon: 'lesson' },
  ],
  latestAnnouncement: {
    title: 'New module added!',
    message: 'A new “Deployment & Hosting” module is ready for learners in Full-Stack Web Development.',
    when: 'Yesterday',
  },
} as const;
