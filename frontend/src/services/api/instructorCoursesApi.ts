import { apiClient } from './client';

export type ManagedCourseStatus = 'pending' | 'approved' | 'rejected' | 'archived';
export type ManagedCourseDifficulty = 'beginner' | 'intermediate' | 'advanced' | null;
export type ManagedCourseSort = 'newest' | 'title_asc' | 'title_desc';

export interface ManagedCourseRecord {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  difficulty: ManagedCourseDifficulty;
  price: number;
  status: ManagedCourseStatus;
  instructor_id: string;
  review_comment: string | null;
  last_reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ManagedCourseListParams {
  q?: string;
  category?: string;
  difficulty?: Exclude<ManagedCourseDifficulty, null>;
  page?: number;
  limit?: number;
  sort?: ManagedCourseSort;
}

export interface ManagedCourseListResponse {
  courses: ManagedCourseRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export const instructorCoursesQueryKeys = {
  all: ['instructor-courses'] as const,
  list: (userId: string, params: ManagedCourseListParams) => [
    ...instructorCoursesQueryKeys.all,
    userId,
    params,
  ] as const,
};

export async function getManagedInstructorCourses(
  params: ManagedCourseListParams = {},
): Promise<ManagedCourseListResponse> {
  const { data } = await apiClient.get<ManagedCourseListResponse>('/instructor/courses', { params });
  return data;
}
