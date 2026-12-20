import type { StudentEnrollment } from '../../services/api/studentDashboardApi';

function normalizeProgressPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value)));
}

export type StudentMyCoursesFilter = 'all' | 'in-progress' | 'completed';

export interface StudentMyCoursesCounts {
  enrolled: number;
  inProgress: number;
  completed: number;
}

export function getStudentMyCoursesCounts(enrollments: StudentEnrollment[]): StudentMyCoursesCounts {
  return {
    enrolled: enrollments.length,
    inProgress: enrollments.filter(({ progress }) => progress.percent > 0 && progress.percent < 100).length,
    completed: enrollments.filter(({ progress }) => progress.percent >= 100).length,
  };
}

export function filterStudentEnrollments(
  enrollments: StudentEnrollment[],
  search: string,
  filter: StudentMyCoursesFilter,
): StudentEnrollment[] {
  const normalizedSearch = search.trim().toLocaleLowerCase();

  return enrollments.filter((enrollment) => {
    const { course, progress } = enrollment;
    const matchesSearch = !normalizedSearch || [
      course.title,
      course.category ?? '',
      course.description ?? '',
      course.difficulty ?? '',
    ].some((value) => value.toLocaleLowerCase().includes(normalizedSearch));

    const percent = normalizeProgressPercent(progress.percent);
    const matchesFilter = filter === 'all'
      || (filter === 'in-progress' && percent > 0 && percent < 100)
      || (filter === 'completed' && percent >= 100);

    return matchesSearch && matchesFilter;
  });
}
