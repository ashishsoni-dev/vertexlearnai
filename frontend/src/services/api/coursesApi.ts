import { apiClient } from './client';

export type CourseDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type CourseSort = 'newest' | 'title_asc' | 'title_desc';

export interface PublicCourseListItem {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  difficulty: CourseDifficulty | null;
  price: number;
  pricing_tier: 'free' | 'paid';
  instructor_name: string;
  learner_count: number;
  rating: number | null;
  rating_count: number;
  created_at: string;
}

export interface CoursePagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface PublicCourseListResponse {
  courses: PublicCourseListItem[];
  pagination: CoursePagination;
}

export interface CourseCatalogParams {
  q?: string;
  category?: string;
  difficulty?: CourseDifficulty;
  min_rating?: number;
  unrated?: boolean;
  page?: number;
  limit?: number;
  sort?: CourseSort;
}

export interface PublicCourseDetail {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  difficulty: CourseDifficulty | null;
  price: number;
  pricing_tier: 'free' | 'paid';
  rating: number | null;
  rating_count: number;
  status: 'pending' | 'approved' | 'rejected' | 'archived';
  instructor_name: string;
  created_at: string;
  updated_at: string;
}

export interface PublicCourseLecture {
  id: string;
  title: string;
  description: string | null;
  duration_seconds: number | null;
  order_index: number;
  has_video: boolean;
  resource_count: number;
}

export interface PublicCourseModule {
  id: string;
  title: string;
  description: string | null;
  order_index: number;
  lectures: PublicCourseLecture[];
}

export interface PublicCourseDetailResponse {
  course: PublicCourseDetail;
  modules: PublicCourseModule[];
}

export interface EnrollInCourseResponse {
  enrollment: {
    id: string;
    course_id: string;
    course_title: string;
    enrolled_at: string;
  };
  created: boolean;
}

export const courseQueryKeys = {
  all: ['courses'] as const,
  catalog: (params: CourseCatalogParams) => [...courseQueryKeys.all, 'catalog', params] as const,
  categories: () => [...courseQueryKeys.all, 'catalog-categories'] as const,
  detail: (courseId: string) => [...courseQueryKeys.all, 'detail', courseId] as const,
};

export async function getPublicCourses(params: CourseCatalogParams = {}): Promise<PublicCourseListResponse> {
  const { data } = await apiClient.get<PublicCourseListResponse>('/courses', { params });
  return data;
}

export async function getPublicCourse(courseId: string): Promise<PublicCourseDetailResponse> {
  const { data } = await apiClient.get<PublicCourseDetailResponse>(`/courses/${encodeURIComponent(courseId)}`);
  return data;
}

export async function enrollInCourse(courseId: string): Promise<EnrollInCourseResponse> {
  const { data } = await apiClient.post<EnrollInCourseResponse>(`/courses/${encodeURIComponent(courseId)}/enroll`, {});
  return data;
}
