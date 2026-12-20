import { create } from 'zustand';

export interface StudentEnrollment {
  courseId: string;
  progress: number;
  enrolledAt: string;
  completedLessonKeys: string[];
}

interface StudentCourseState {
  enrollments: StudentEnrollment[];
  enrollCourse: (courseId: string) => void;
  updateCourseProgress: (courseId: string, progress: number, completedLessonKeys?: string[]) => void;
}

// Fictional enrolled courses for the Phase 1 frontend demonstration.
const initialEnrollments: StudentEnrollment[] = [
  { courseId: 'javascript-foundations', progress: 68, enrolledAt: 'Oct 8, 2026', completedLessonKeys: [] },
  { courseId: 'python-data-literacy', progress: 46, enrolledAt: 'Oct 11, 2026', completedLessonKeys: [] },
];

/** Local-only enrollment state. It intentionally resets after a full refresh. */
export const useStudentCourseStore = create<StudentCourseState>((set) => ({
  enrollments: initialEnrollments,
  enrollCourse: (courseId) => set((state) => {
    if (state.enrollments.some((item) => item.courseId === courseId)) return state;
    return {
      enrollments: [
        ...state.enrollments,
        { courseId, progress: 0, enrolledAt: 'Just enrolled · Local demo', completedLessonKeys: [] },
      ],
    };
  }),
  updateCourseProgress: (courseId, progress, completedLessonKeys) => set((state) => {
    const normalizedProgress = Math.max(0, Math.min(100, Math.round(progress)));
    const enrollmentExists = state.enrollments.some((item) => item.courseId === courseId);
    if (!enrollmentExists) return state;

    return {
      enrollments: state.enrollments.map((item) => {
        if (item.courseId !== courseId) return item;
        const mergedLessonKeys = completedLessonKeys
          ? Array.from(new Set([...item.completedLessonKeys, ...completedLessonKeys]))
          : item.completedLessonKeys;
        return {
          ...item,
          progress: Math.max(item.progress, normalizedProgress),
          completedLessonKeys: mergedLessonKeys,
        };
      }),
    };
  }),
}));
