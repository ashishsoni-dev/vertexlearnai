import type { InstructorManagedCourseDetail } from '../../services/api/instructorCourseBuilderApi';

export interface InstructorCourseBuilderLectureDraft {
  id: string;
  title: string;
  description: string;
  durationText: string;
  durationSeconds: number | null;
  orderIndex: number;
}

export interface InstructorCourseBuilderModuleDraft {
  id: string;
  title: string;
  description: string;
  orderIndex: number;
  lessons: InstructorCourseBuilderLectureDraft[];
}

export interface InstructorCourseBuilderDraft {
  id: string | null;
  title: string;
  description: string;
  category: string | null;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | null;
  price: number;
  status: 'pending' | 'approved' | 'rejected' | 'archived' | 'unsaved';
  modules: InstructorCourseBuilderModuleDraft[];
}

export function createInstructorCourseBuilderDraft(): InstructorCourseBuilderDraft {
  return {
    id: null,
    title: '',
    description: '',
    category: null,
    difficulty: null,
    price: 0,
    status: 'unsaved',
    modules: [],
  };
}

export function formatDurationInput(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '';
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${minutes}:${String(remaining).padStart(2, '0')}`;
}

export function parseDurationInput(value: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const match = /^(\d{1,6}):([0-5]?\d)$/.exec(normalized);
  if (!match) return Number.NaN;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  const total = minutes * 60 + seconds;
  return Number.isSafeInteger(total) ? total : Number.NaN;
}

export function createLocalBuilderId(kind: 'module' | 'lecture'): string {
  const randomId = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `local-${kind}-${randomId}`;
}

export function isPersistedBuilderRecord(id: string): boolean {
  return !id.startsWith('local-');
}

export function mapManagedCourseToBuilderDraft(data: InstructorManagedCourseDetail): InstructorCourseBuilderDraft {
  return {
    id: data.course.id,
    title: data.course.title,
    description: data.course.description ?? '',
    category: data.course.category,
    difficulty: data.course.difficulty,
    price: data.course.price,
    status: data.course.status,
    modules: data.modules.map((module) => ({
      id: module.id,
      title: module.title,
      description: module.description ?? '',
      orderIndex: module.order_index,
      lessons: module.lectures.map((lecture) => ({
        id: lecture.id,
        title: lecture.title,
        description: lecture.description ?? '',
        durationText: formatDurationInput(lecture.duration_seconds),
        durationSeconds: lecture.duration_seconds,
        orderIndex: lecture.order_index,
      })),
    })),
  };
}

export function validateInstructorCourseDraft(draft: InstructorCourseBuilderDraft): string | null {
  if (!draft.title.trim()) return 'Enter a course title.';
  if (!draft.description.trim()) return 'Enter a course description.';
  if (!draft.category?.trim()) return 'Select a course category.';
  if (!draft.difficulty) return 'Select a difficulty level.';
  if (!draft.modules.length) return 'Add at least one module before saving.';
  if (!draft.modules.some((module) => module.lessons.length > 0)) return 'Add at least one lesson before saving.';
  if (draft.modules.some((module) => !module.title.trim())) return 'Every module needs a title.';
  if (draft.modules.some((module) => module.lessons.some((lesson) => !lesson.title.trim()))) return 'Every lesson needs a title.';
  for (const module of draft.modules) {
    for (const lesson of module.lessons) {
      if (Number.isNaN(parseDurationInput(lesson.durationText))) return `Use minutes:seconds for the duration of “${lesson.title || 'this lesson'}”.`;
    }
  }
  if (!Number.isFinite(draft.price) || draft.price < 0 || draft.price > 99_999_999.99) return 'Enter a valid non-negative course price.';
  return null;
}

export function nextUnusedOrderIndex(records: Array<{ orderIndex: number }>): number {
  return records.reduce((max, record) => Math.max(max, record.orderIndex), -1) + 1;
}

export function getBuilderStatusLabel(status: InstructorCourseBuilderDraft['status']): string {
  switch (status) {
    case 'unsaved': return 'Not created';
    case 'pending': return 'Pending review';
    case 'approved': return 'Approved';
    case 'rejected': return 'Changes requested';
    case 'archived': return 'Archived';
  }
}
