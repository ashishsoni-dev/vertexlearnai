import type { StudentEnrollment } from '../../services/api/studentDashboardApi';

export interface StudentDashboardStats {
  enrolledCourses: number;
  inProgressCourses: number;
  completedCourses: number;
  lessonsCompleted: number;
  totalLessons: number;
  averageProgressPercent: number;
}

function asNonNegativeInteger(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function normalizeProgressPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value)));
}

/** Aggregate only the server-calculated values returned for this authenticated Student. */
export function getStudentDashboardStats(enrollments: StudentEnrollment[]): StudentDashboardStats {
  const progressValues = enrollments.map((enrollment) => enrollment.progress.percent);
  const lessonsCompleted = enrollments.reduce(
    (total, enrollment) => total + asNonNegativeInteger(enrollment.progress.completed_lectures),
    0,
  );
  const totalLessons = enrollments.reduce(
    (total, enrollment) => total + asNonNegativeInteger(enrollment.progress.total_lectures),
    0,
  );

  return {
    enrolledCourses: enrollments.length,
    inProgressCourses: enrollments.filter(({ progress }) => progress.percent > 0 && progress.percent < 100).length,
    completedCourses: enrollments.filter(({ progress }) => progress.percent >= 100).length,
    lessonsCompleted,
    totalLessons,
    // This is a simple UI average, not an analytics KPI or backend mastery score.
    averageProgressPercent: progressValues.length
      ? Math.round(progressValues.reduce((total, value) => total + normalizeProgressPercent(value), 0) / progressValues.length)
      : 0,
  };
}

export function getEnrollmentStatus(enrollment: StudentEnrollment): 'COMPLETED' | 'IN PROGRESS' | 'NOT STARTED' {
  if (enrollment.progress.percent >= 100) return 'COMPLETED';
  if (enrollment.progress.percent > 0) return 'IN PROGRESS';
  return 'NOT STARTED';
}

export function formatEnrollmentDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}
