import { apiClient } from './client';

export interface StudentLearningNoteRecord {
  id: string;
  lecture_id: string;
  lecture_title: string;
  module_title: string;
  course_id: string;
  course_title: string;
  timestamp_seconds: number;
  content: string;
  created_at: string;
}

export interface StudentLearningBookmarkRecord {
  id: string;
  lecture_id: string;
  lecture_title: string;
  module_title: string;
  course_id: string;
  course_title: string;
  timestamp_seconds: number;
  created_at: string;
}

export interface StudentLearningNotesResponse {
  notes: StudentLearningNoteRecord[];
}

export interface StudentLearningBookmarksResponse {
  bookmarks: StudentLearningBookmarkRecord[];
}


export interface UpdateLectureProgressInput {
  watched_seconds?: number;
  completed?: boolean;
}

export interface UpdateLectureProgressResponse {
  progress: {
    lecture_id: string;
    watched_seconds: number;
    completed: boolean;
    last_watched_at: string | null;
  };
}

export interface CreateLectureNoteInput {
  timestamp_seconds: number;
  content: string;
}

export interface CreateLectureNoteResponse {
  note: {
    id: string;
    lecture_id: string;
    timestamp_seconds: number;
    content: string;
    created_at: string;
  };
}

export interface CreateLectureBookmarkResponse {
  bookmark: {
    id: string;
    lecture_id: string;
    timestamp_seconds: number;
    created_at: string;
  };
  created: boolean;
}

export const studentLearningQueryKeys = {
  all: ['student-learning'] as const,
  notes: (userId: string) => [...studentLearningQueryKeys.all, userId, 'notes'] as const,
  bookmarks: (userId: string) => [...studentLearningQueryKeys.all, userId, 'bookmarks'] as const,
};

export async function getMyLearningNotes(): Promise<StudentLearningNotesResponse> {
  const { data } = await apiClient.get<StudentLearningNotesResponse>('/notes/me');
  return data;
}

export async function getMyLearningBookmarks(): Promise<StudentLearningBookmarksResponse> {
  const { data } = await apiClient.get<StudentLearningBookmarksResponse>('/bookmarks/me');
  return data;
}


export async function updateMyLectureProgress(
  lectureId: string,
  input: UpdateLectureProgressInput,
): Promise<UpdateLectureProgressResponse> {
  const { data } = await apiClient.post<UpdateLectureProgressResponse>(
    `/lectures/${encodeURIComponent(lectureId)}/progress`,
    input,
  );
  return data;
}

export async function createMyLectureNote(
  lectureId: string,
  input: CreateLectureNoteInput,
): Promise<CreateLectureNoteResponse> {
  const { data } = await apiClient.post<CreateLectureNoteResponse>(
    `/lectures/${encodeURIComponent(lectureId)}/notes`,
    input,
  );
  return data;
}

export async function createMyLectureBookmark(
  lectureId: string,
  timestampSeconds: number,
): Promise<CreateLectureBookmarkResponse> {
  const { data } = await apiClient.post<CreateLectureBookmarkResponse>(
    `/lectures/${encodeURIComponent(lectureId)}/bookmarks`,
    { timestamp_seconds: timestampSeconds },
  );
  return data;
}
