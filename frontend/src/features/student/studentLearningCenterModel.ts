import type { PublicCourseDetailResponse } from '../../services/api/coursesApi';
import type { StudentEnrollment } from '../../services/api/studentDashboardApi';
import type {
  StudentLearningBookmarkRecord,
  StudentLearningNoteRecord,
} from '../../services/api/studentLearningApi';

export interface StudentLectureOption {
  id: string;
  title: string;
  moduleTitle: string;
  durationSeconds: number | null;
}

export interface StudentLearningCenterStats {
  enrolledCourses: number;
  completedCourses: number;
  completedLessons: number;
  totalLessons: number;
}

export function getStudentLearningCenterStats(enrollments: StudentEnrollment[]): StudentLearningCenterStats {
  return {
    enrolledCourses: enrollments.length,
    completedCourses: enrollments.filter((item) => item.progress.percent >= 100).length,
    completedLessons: enrollments.reduce((total, item) => total + item.progress.completed_lectures, 0),
    totalLessons: enrollments.reduce((total, item) => total + item.progress.total_lectures, 0),
  };
}

export function getStudentLectureOptions(
  response: PublicCourseDetailResponse | undefined,
): StudentLectureOption[] {
  if (!response) return [];

  return response.modules
    .slice()
    .sort((left, right) => left.order_index - right.order_index)
    .flatMap((module) => module.lectures
      .slice()
      .sort((left, right) => left.order_index - right.order_index)
      .map((lecture) => ({
        id: lecture.id,
        title: lecture.title,
        moduleTitle: module.title,
        durationSeconds: lecture.duration_seconds,
      })));
}

export function filterStudentLearningNotes(
  notes: StudentLearningNoteRecord[],
  search: string,
): StudentLearningNoteRecord[] {
  const query = search.trim().toLocaleLowerCase();
  if (!query) return notes;
  return notes.filter((note) => (
    `${note.course_title} ${note.module_title} ${note.lecture_title} ${note.content}`
      .toLocaleLowerCase()
      .includes(query)
  ));
}

export function filterStudentLearningBookmarks(
  bookmarks: StudentLearningBookmarkRecord[],
  search: string,
): StudentLearningBookmarkRecord[] {
  const query = search.trim().toLocaleLowerCase();
  if (!query) return bookmarks;
  return bookmarks.filter((bookmark) => (
    `${bookmark.course_title} ${bookmark.module_title} ${bookmark.lecture_title}`
      .toLocaleLowerCase()
      .includes(query)
  ));
}

export function normalizeLearningTimestampSeconds(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(2_147_483_647, Math.max(0, Math.floor(value)));
}

export function formatLearningTimestamp(totalSeconds: number): string {
  const safeSeconds = normalizeLearningTimestampSeconds(totalSeconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
