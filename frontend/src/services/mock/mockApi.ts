import { catalogCourses } from '../../fixtures/catalogCourses.ts';
import { instructorDashboardData } from '../../fixtures/instructorDashboardData.ts';
import { useInstructorCourseStore } from '../../store/useInstructorCourseStore.ts';
import type { DemoCourse } from '../../types';
import type { InstructorCourseRecord } from '../../store/useInstructorCourseStore.ts';

function getLessonCount(course: InstructorCourseRecord) {
  return course.modules.reduce((total, module) => total + module.lessons.length, 0);
}

function parseDuration(duration: string) {
  const parts = duration.split(':').map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0] * 60;
  return 0;
}

function getCourseDuration(course: InstructorCourseRecord) {
  const totalSeconds = course.modules.reduce(
    (courseTotal, module) => courseTotal + module.lessons.reduce(
      (lessonTotal, lesson) => lessonTotal + parseDuration(lesson.duration),
      0,
    ),
    0,
  );
  const totalMinutes = Math.max(1, Math.ceil(totalSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`;
}

function getApprovedInstructorCourses(): DemoCourse[] {
  const fixtureCourseIds = new Set(catalogCourses.map((course) => course.id));

  return useInstructorCourseStore.getState().courses
    .filter((course) => (
      course.approvalStatus === 'Approved'
      && course.status === 'Published'
      && !fixtureCourseIds.has(course.id)
    ))
    .map((course) => ({
      id: course.id,
      title: course.title,
      category: course.category,
      difficulty: course.difficulty,
      description: course.description,
      progress: 0,
      lessons: getLessonCount(course),
      duration: getCourseDuration(course),
      instructor: course.instructorName ?? instructorDashboardData.instructorName,
      pricingTier: course.pricingTier,
    }));
}

/**
 * Build one read-only snapshot from the fixture catalogue and approved,
 * instructor-managed course records. Every catalogue consumer uses this path.
 */
export function getCatalogCourseFixtures(): DemoCourse[] {
  return catalogCourses.map((course) => ({ ...course }));
}

function getCourseCatalogSnapshot(): DemoCourse[] {
  return [...getApprovedInstructorCourses(), ...getCatalogCourseFixtures()];
}

/** Local-only mock adapter. This module never sends HTTP requests. */
export const mockApi = {
  async listCourses(): Promise<DemoCourse[]> {
    return getCourseCatalogSnapshot();
  },

  async getCourse(courseId: string): Promise<DemoCourse | null> {
    if (!courseId.trim()) return null;
    return getCourseCatalogSnapshot().find((course) => course.id === courseId) ?? null;
  },
};
