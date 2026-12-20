import { create } from 'zustand';
import { instructorDashboardData } from '../fixtures/instructorDashboardData.ts';
import { useNotificationStore } from './useNotificationStore.ts';

export type InstructorCourseStatus = 'Draft' | 'Published';
export type InstructorCourseApprovalStatus = 'Not submitted' | 'Pending' | 'Approved' | 'Rejected';
export type InstructorCourseDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';
export type InstructorPricingTier = 'Free demo' | 'Paid tier — unavailable in P1';
export type LessonContentType = 'Video lesson' | 'Reading' | 'Slides';
export type CourseResourceKind = 'Video' | 'PDF' | 'Slides';

export interface CourseResource {
  id: string;
  name: string;
  kind: CourseResourceKind;
  sizeLabel: string;
}

export interface CourseLesson {
  id: string;
  title: string;
  duration: string;
  contentType: LessonContentType;
  description: string;
  resources: CourseResource[];
}

export interface CourseModule {
  id: string;
  title: string;
  lessons: CourseLesson[];
}

export interface InstructorCourseRecord {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: InstructorCourseDifficulty;
  pricingTier: InstructorPricingTier;
  status: InstructorCourseStatus;
  approvalStatus: InstructorCourseApprovalStatus;
  submittedAt: string | null;
  reviewComment: string;
  thumbnailName: string | null;
  tone: 'violet' | 'cyan' | 'green' | 'amber';
  learners: number;
  completion: number;
  updatedLabel: string;
  instructorName?: string;
  instructorEmail?: string;
  modules: CourseModule[];
  hasCustomCurriculum?: boolean;
}

export type InstructorCourseInput = Omit<InstructorCourseRecord, 'id' | 'learners' | 'completion' | 'updatedLabel' | 'approvalStatus' | 'submittedAt' | 'reviewComment' | 'hasCustomCurriculum'>;

function makeLesson(id: string, title: string, duration: string, contentType: LessonContentType = 'Video lesson'): CourseLesson {
  return { id, title, duration, contentType, description: '', resources: [] };
}

function makeStarterModules(courseId: string, title: string): CourseModule[] {
  return [
    {
      id: `${courseId}-module-1`,
      title: 'Getting Started',
      lessons: [
        makeLesson(`${courseId}-lesson-1`, `Introduction to ${title}`, '04:20'),
        makeLesson(`${courseId}-lesson-2`, 'Setup and learning environment', '08:15'),
        makeLesson(`${courseId}-lesson-3`, 'Course structure and expectations', '06:40', 'Reading'),
      ],
    },
    {
      id: `${courseId}-module-2`,
      title: 'Core Concepts',
      lessons: [
        makeLesson(`${courseId}-lesson-4`, 'Understanding the fundamentals', '11:30'),
        makeLesson(`${courseId}-lesson-5`, 'Working through practical examples', '13:10'),
      ],
    },
    {
      id: `${courseId}-module-3`,
      title: 'Practice and Application',
      lessons: [
        makeLesson(`${courseId}-lesson-6`, 'Guided practice', '09:45'),
        makeLesson(`${courseId}-lesson-7`, 'Module recap', '05:25', 'Slides'),
      ],
    },
  ];
}

const descriptions: Record<string, string> = {
  'javascript-foundations': 'Learn the building blocks of modern JavaScript through guided lessons, examples and practical exercises.',
  'react-application-design': 'Understand reusable components, application state and clean frontend architecture through guided projects.',
  'python-data-literacy': 'Explore data types, simple analysis and responsible use of data with Python.',
  'ui-design-essentials': 'Build a foundation in interface layout, visual hierarchy, colour and accessible design.',
};

const starterCourses: InstructorCourseRecord[] = instructorDashboardData.courses.map((course) => ({
  ...course,
  instructorName: instructorDashboardData.instructorName,
  instructorEmail: 'maya.chen@example.test',
  approvalStatus: course.status === 'Published' ? 'Approved' : 'Not submitted',
  submittedAt: null,
  reviewComment: '',
  description: descriptions[course.id] ?? `Explore practical concepts and guided activities in ${course.title}.`,
  difficulty: course.id === 'javascript-foundations' || course.id === 'python-data-literacy' ? 'Beginner' : 'Intermediate',
  pricingTier: course.id === 'react-application-design' ? 'Paid tier — unavailable in P1' : 'Free demo',
  thumbnailName: `Sample cover · ${course.title}`,
  updatedLabel: 'Updated recently',
  modules: makeStarterModules(course.id, course.title),
  hasCustomCurriculum: false,
}));

// These Admin approval examples are real course records in the shared course store.
// This keeps Admin decisions, instructor status, and public catalogue visibility aligned.
const seededApprovalCourses: InstructorCourseRecord[] = [
  {
    id: 'approval-react-ts', title: 'Advanced React with TypeScript',
    description: 'A practical course covering reusable architecture, advanced hooks, typed state and application structure.',
    category: 'Frontend Engineering', difficulty: 'Advanced', pricingTier: 'Free demo',
    status: 'Draft', approvalStatus: 'Pending', submittedAt: 'Nov 10, 2026',
    reviewComment: '', instructorName: 'Priya Sharma', instructorEmail: 'priya.sharma@example.test',
    thumbnailName: 'Sample cover · Advanced React with TypeScript', tone: 'violet', learners: 0, completion: 0,
    updatedLabel: 'Awaiting admin review', modules: makeStarterModules('approval-react-ts', 'Advanced React with TypeScript'), hasCustomCurriculum: false,
  },
  {
    id: 'approval-mongodb', title: 'MongoDB for Full-Stack Developers',
    description: 'A guided introduction to data modelling, aggregation pipelines, indexes and application integration.',
    category: 'Backend Development', difficulty: 'Intermediate', pricingTier: 'Free demo',
    status: 'Draft', approvalStatus: 'Pending', submittedAt: 'Nov 9, 2026',
    reviewComment: '', instructorName: 'Rahul Verma', instructorEmail: 'rahul.verma@example.test',
    thumbnailName: 'Sample cover · MongoDB for Full-Stack Developers', tone: 'cyan', learners: 0, completion: 0,
    updatedLabel: 'Awaiting admin review', modules: makeStarterModules('approval-mongodb', 'MongoDB for Full-Stack Developers'), hasCustomCurriculum: false,
  },
  {
    id: 'approval-python-data', title: 'Python for Data Analysis',
    description: 'A beginner-friendly course introducing Python data structures, tabular data and practical analysis.',
    category: 'Data & AI', difficulty: 'Beginner', pricingTier: 'Free demo',
    status: 'Draft', approvalStatus: 'Pending', submittedAt: 'Nov 8, 2026',
    reviewComment: '', instructorName: 'Neha Gupta', instructorEmail: 'neha.gupta@example.test',
    thumbnailName: 'Sample cover · Python for Data Analysis', tone: 'green', learners: 0, completion: 0,
    updatedLabel: 'Awaiting admin review', modules: makeStarterModules('approval-python-data', 'Python for Data Analysis'), hasCustomCurriculum: false,
  },
  {
    id: 'approval-web-basics', title: 'Modern Web Fundamentals',
    description: 'An overview of semantic HTML, responsive CSS and browser JavaScript fundamentals.',
    category: 'Web Development', difficulty: 'Beginner', pricingTier: 'Free demo',
    status: 'Published', approvalStatus: 'Approved', submittedAt: 'Nov 6, 2026',
    reviewComment: 'Course outline reviewed in the local demo.', instructorName: 'Maya Chen', instructorEmail: 'maya.chen@example.test',
    thumbnailName: 'Sample cover · Modern Web Fundamentals', tone: 'amber', learners: 0, completion: 0,
    updatedLabel: 'Approved in demo', modules: makeStarterModules('approval-web-basics', 'Modern Web Fundamentals'), hasCustomCurriculum: false,
  },
  {
    id: 'approval-ui', title: 'Interface Design Essentials',
    description: 'A course about hierarchy, layout systems, component consistency and accessible interface design.',
    category: 'Design', difficulty: 'Intermediate', pricingTier: 'Free demo',
    status: 'Draft', approvalStatus: 'Rejected', submittedAt: 'Nov 5, 2026',
    reviewComment: 'Sample rejection: the course outline needs clearer learning outcomes.', instructorName: 'Daniel Brooks', instructorEmail: 'daniel.brooks@example.test',
    thumbnailName: 'Sample cover · Interface Design Essentials', tone: 'amber', learners: 0, completion: 0,
    updatedLabel: 'Rejected in demo', modules: makeStarterModules('approval-ui', 'Interface Design Essentials'), hasCustomCurriculum: false,
  },
];

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface InstructorCourseState {
  courses: InstructorCourseRecord[];
  createCourse: (course: InstructorCourseInput) => string;
  updateCourse: (courseId: string, updates: Partial<InstructorCourseRecord>) => void;
  submitCourseForApproval: (courseId: string) => void;
  reviewSubmittedCourse: (courseId: string, decision: 'Approved' | 'Rejected', comment: string) => void;
}

/** Local-only course state for the Phase 1 instructor demo. It resets on a full page refresh. */
export const useInstructorCourseStore = create<InstructorCourseState>((set, get) => ({
  courses: [...seededApprovalCourses, ...starterCourses],
  createCourse: (course) => {
    const id = makeId('course');
    set((state) => ({
      courses: [
        {
          ...course,
          id,
          instructorName: course.instructorName ?? instructorDashboardData.instructorName,
          instructorEmail: course.instructorEmail ?? 'maya.chen@example.test',
          learners: 0,
          completion: 0,
          updatedLabel: 'Just created',
          approvalStatus: 'Not submitted',
          submittedAt: null,
          reviewComment: '',
          hasCustomCurriculum: true,
        },
        ...state.courses,
      ],
    }));
    return id;
  },
  updateCourse: (courseId, updates) => set((state) => ({
    courses: state.courses.map((course) => course.id === courseId
      ? {
        ...course,
        ...updates,
        hasCustomCurriculum: updates.modules ? true : course.hasCustomCurriculum,
        updatedLabel: 'Updated just now',
      }
      : course),
  })),
  submitCourseForApproval: (courseId) => {
    const course = get().courses.find((item) => item.id === courseId);
    if (!course || course.approvalStatus === 'Pending') return;
    set((state) => ({
      courses: state.courses.map((item) => item.id === courseId
        ? { ...item, status: 'Draft', approvalStatus: 'Pending', submittedAt: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }), reviewComment: '', updatedLabel: 'Submitted for review' }
        : item),
    }));
    useNotificationStore.getState().addNotification({
      role: 'admin', category: 'Course review', title: 'New course awaiting approval',
      message: `“${course.title}” was submitted by ${course.instructorName ?? instructorDashboardData.instructorName} for review.`, href: '/admin/courses/pending',
    });
  },
  reviewSubmittedCourse: (courseId, decision, comment) => {
    const course = get().courses.find((item) => item.id === courseId);
    if (!course) return;
    set((state) => ({
      courses: state.courses.map((item) => item.id === courseId
        ? { ...item, status: decision === 'Approved' ? 'Published' : 'Draft', approvalStatus: decision, reviewComment: comment.trim(), updatedLabel: decision === 'Approved' ? 'Approved just now' : 'Changes requested' }
        : item),
    }));
    useNotificationStore.getState().addNotification({
      role: 'instructor', category: 'Course review', title: `Course ${decision.toLowerCase()}`,
      message: comment.trim() || `Your course “${course.title}” was ${decision.toLowerCase()} in the local demo.`, href: '/instructor/courses',
    });
  },
}));
