import type { PublicCourseLecture, PublicCourseModule } from '../../services/api/coursesApi';
import type { StudentEnrollment } from '../../services/api/studentDashboardApi';

export interface StudentPlayerLecture extends PublicCourseLecture {
  moduleId: string;
  moduleTitle: string;
  moduleOrderIndex: number;
  globalIndex: number;
}

export function flattenStudentCourseLectures(modules: PublicCourseModule[]): StudentPlayerLecture[] {
  return modules
    .slice()
    .sort((left, right) => left.order_index - right.order_index)
    .flatMap((module) => module.lectures
      .slice()
      .sort((left, right) => left.order_index - right.order_index)
      .map((lecture) => ({
        ...lecture,
        moduleId: module.id,
        moduleTitle: module.title,
        moduleOrderIndex: module.order_index,
        globalIndex: 0,
      })))
    .map((lecture, index) => ({ ...lecture, globalIndex: index }));
}

export function getCompletedLectureIds(enrollment: StudentEnrollment): Set<string> {
  return new Set(
    enrollment.lecture_progress
      .filter((item) => item.completed)
      .map((item) => item.lecture_id),
  );
}

export function getStudentPlayerInitialLectureId(
  lectures: StudentPlayerLecture[],
  enrollment: StudentEnrollment,
  requestedLectureId?: string | null,
): string | null {
  if (lectures.length === 0) return null;

  if (requestedLectureId && lectures.some((lecture) => lecture.id === requestedLectureId)) {
    return requestedLectureId;
  }

  const lectureIds = new Set(lectures.map((lecture) => lecture.id));
  const recentUnfinished = enrollment.lecture_progress
    .filter((item) => lectureIds.has(item.lecture_id) && !item.completed && item.last_watched_at)
    .slice()
    .sort((left, right) => (right.last_watched_at ?? '').localeCompare(left.last_watched_at ?? ''))[0];

  if (recentUnfinished) return recentUnfinished.lecture_id;

  const completedIds = getCompletedLectureIds(enrollment);
  return lectures.find((lecture) => !completedIds.has(lecture.id))?.id ?? lectures[lectures.length - 1].id;
}

export function getSavedLecturePosition(
  enrollment: StudentEnrollment,
  lectureId: string,
  durationSeconds: number | null,
): number {
  const progress = enrollment.lecture_progress.find((item) => item.lecture_id === lectureId);
  const rawSeconds = Number(progress?.watched_seconds ?? 0);
  if (!Number.isFinite(rawSeconds) || rawSeconds < 0) return 0;
  const integerSeconds = Math.floor(rawSeconds);
  return durationSeconds === null
    ? integerSeconds
    : Math.min(integerSeconds, Math.max(0, durationSeconds));
}

export function normalizeStudentCourseProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function formatLectureDuration(durationSeconds: number | null): string {
  if (durationSeconds === null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 'Duration unavailable';
  }

  const totalMinutes = Math.ceil(durationSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`;
}

export function formatCourseDuration(lectures: StudentPlayerLecture[]): string {
  if (lectures.length === 0 || lectures.some((lecture) => lecture.duration_seconds === null)) {
    return 'Duration unavailable';
  }
  const totalSeconds = lectures.reduce((total, lecture) => total + (lecture.duration_seconds ?? 0), 0);
  return formatLectureDuration(totalSeconds);
}
