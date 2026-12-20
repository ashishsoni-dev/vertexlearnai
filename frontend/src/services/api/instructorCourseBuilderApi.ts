import { apiClient } from './client';

export type InstructorBuilderCourseStatus = 'pending' | 'approved' | 'rejected' | 'archived';
export type InstructorBuilderDifficulty = 'beginner' | 'intermediate' | 'advanced' | null;

export interface InstructorBuilderLecture {
  id: string;
  title: string;
  description: string | null;
  duration_seconds: number | null;
  order_index: number;
  has_video: boolean;
  resource_count: number;
  transcript?: string | null;
}

export interface InstructorBuilderModule {
  id: string;
  title: string;
  description: string | null;
  order_index: number;
  lectures: InstructorBuilderLecture[];
}

export interface InstructorManagedCourseDetail {
  course: {
    id: string;
    title: string;
    description: string | null;
    category: string | null;
    difficulty: InstructorBuilderDifficulty;
    price: number;
    pricing_tier: 'free' | 'paid';
    status: InstructorBuilderCourseStatus;
    instructor_name: string;
    created_at: string;
    updated_at: string;
  };
  modules: InstructorBuilderModule[];
}

export interface CreateInstructorCourseInput {
  title: string;
  description: string;
  category: string;
  difficulty: InstructorBuilderDifficulty;
  price: number;
}

export interface CreateInstructorModuleInput {
  title: string;
  description: string | null;
  order_index: number;
}

export interface CreateInstructorLectureInput {
  title: string;
  description: string | null;
  duration_seconds: number | null;
  order_index: number;
}

export const instructorCourseBuilderQueryKeys = {
  detail: (userId: string, courseId: string) => ['instructor-courses', userId, 'detail', courseId] as const,
};

export async function getManagedInstructorCourse(courseId: string): Promise<InstructorManagedCourseDetail> {
  const { data } = await apiClient.get<InstructorManagedCourseDetail>(`/instructor/courses/${encodeURIComponent(courseId)}`);
  return data;
}

export async function createInstructorCourse(input: CreateInstructorCourseInput): Promise<{ course: { id: string; title: string; status: InstructorBuilderCourseStatus; created_at: string } }> {
  const { data } = await apiClient.post('/courses', input);
  return data;
}

export async function updateInstructorCourse(courseId: string, input: Partial<CreateInstructorCourseInput>): Promise<{ course: { id: string; title: string; status: InstructorBuilderCourseStatus; updated_at: string } }> {
  const { data } = await apiClient.put(`/courses/${encodeURIComponent(courseId)}`, input);
  return data;
}

export async function createInstructorModule(courseId: string, input: CreateInstructorModuleInput): Promise<{ module: { id: string; course_id: string; title: string; order_index: number } }> {
  const { data } = await apiClient.post(`/courses/${encodeURIComponent(courseId)}/modules`, input);
  return data;
}

export async function updateInstructorModule(moduleId: string, input: { title: string; description: string | null }): Promise<{ module: { id: string; title: string; updated_at: string } }> {
  const { data } = await apiClient.patch(`/modules/${encodeURIComponent(moduleId)}`, input);
  return data;
}

export async function reorderInstructorModules(courseId: string, orderedIds: string[]): Promise<void> {
  await apiClient.put(`/courses/${encodeURIComponent(courseId)}/modules/order`, { ordered_ids: orderedIds });
}

export async function createInstructorLecture(moduleId: string, input: CreateInstructorLectureInput): Promise<{ lecture: { id: string; module_id: string; title: string; order_index: number } }> {
  const { data } = await apiClient.post(`/modules/${encodeURIComponent(moduleId)}/lectures`, input);
  return data;
}

export async function updateInstructorLecture(lectureId: string, input: { title: string; description: string | null; duration_seconds: number | null }): Promise<{ lecture: { id: string; title: string; updated_at: string } }> {
  const { data } = await apiClient.patch(`/lectures/${encodeURIComponent(lectureId)}`, input);
  return data;
}

export async function reorderInstructorLectures(moduleId: string, orderedIds: string[]): Promise<void> {
  await apiClient.put(`/modules/${encodeURIComponent(moduleId)}/lectures/order`, { ordered_ids: orderedIds });
}
