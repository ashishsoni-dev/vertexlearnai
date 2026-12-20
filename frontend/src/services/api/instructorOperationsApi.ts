import { apiClient } from './client';

export type InstructorQuizQuestionType = 'mcq' | 'multi_select' | 'short_answer';

export interface InstructorAssignmentRecord {
  id: string;
  course_id: string;
  title: string;
  instructions: string;
  rubric: Record<string, unknown>;
  due_date: string | null;
  created_at: string;
}

export interface InstructorAssignmentListResponse {
  assignments: InstructorAssignmentRecord[];
}

export interface CreateInstructorAssignmentInput {
  course_id: string;
  title: string;
  instructions: string;
  rubric: Record<string, unknown>;
  due_date: string | null;
}

export interface InstructorAssignmentSubmission {
  id: string;
  student: { id: string; full_name: string; email: string };
  status: 'submitted' | 'graded';
  submitted_at: string;
  original_file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  grade: number | null;
  feedback: string | null;
  graded_at: string | null;
}

export interface InstructorAssignmentSubmissionsResponse {
  submissions: InstructorAssignmentSubmission[];
}

export interface GradeInstructorAssignmentInput {
  grade: number;
  feedback?: string | null;
}

export interface InstructorCourseQuiz {
  id: string;
  module_id: string;
  module_title: string;
  title: string;
  description: string | null;
  is_published: boolean;
  created_at: string;
}

export interface InstructorCourseQuizzesResponse {
  quizzes: InstructorCourseQuiz[];
}

export interface CreateInstructorQuizOptionInput {
  option_text: string;
  is_correct: boolean;
}

export interface CreateInstructorQuizQuestionInput {
  question_text: string;
  question_type: InstructorQuizQuestionType;
  points: number;
  options: CreateInstructorQuizOptionInput[];
}

export interface CreateInstructorQuizInput {
  module_id: string;
  title: string;
  description: string | null;
  is_published: boolean;
  questions: CreateInstructorQuizQuestionInput[];
}

export interface CreateInstructorQuizResponse {
  quiz: { id: string; module_id: string; title: string; is_published: boolean };
  access: { course_status: string; role: 'student' | 'instructor' | 'admin' };
}

export interface InstructorQuizReview {
  answer_id: string;
  attempt_id: string;
  student: { id: string; full_name: string; email: string };
  question: { id: string; text: string; max_points: number };
  text_answer: string | null;
  submitted_at: string | null;
}

export interface InstructorQuizReviewsResponse {
  reviews: InstructorQuizReview[];
}

export interface InstructorCourseAnnouncement {
  id: string;
  course_id: string;
  title: string;
  content: string;
  posted_by: { id: string; full_name: string };
  created_at: string;
}

export interface InstructorCourseAnnouncementsResponse {
  announcements: InstructorCourseAnnouncement[];
  pagination: { page: number; limit: number; total: number; total_pages: number };
}

export interface CreateInstructorAnnouncementInput {
  title: string;
  content: string;
}

export interface CreateInstructorAnnouncementResponse {
  announcement: InstructorCourseAnnouncement;
  notified_students: number;
}

export const instructorOperationsQueryKeys = {
  all: ['instructor-operations'] as const,
  assignments: (userId: string, courseId: string) => [...instructorOperationsQueryKeys.all, userId, 'assignments', courseId] as const,
  submissions: (userId: string, assignmentId: string) => [...instructorOperationsQueryKeys.all, userId, 'submissions', assignmentId] as const,
  quizzes: (userId: string, courseId: string) => [...instructorOperationsQueryKeys.all, userId, 'quizzes', courseId] as const,
  quizReviews: (userId: string, quizId: string) => [...instructorOperationsQueryKeys.all, userId, 'quiz-reviews', quizId] as const,
  announcements: (userId: string, courseId: string) => [...instructorOperationsQueryKeys.all, userId, 'announcements', courseId] as const,
};

export async function getInstructorCourseAssignments(courseId: string): Promise<InstructorAssignmentListResponse> {
  const { data } = await apiClient.get<InstructorAssignmentListResponse>(`/courses/${encodeURIComponent(courseId)}/assignments`);
  return data;
}

export async function createInstructorAssignment(input: CreateInstructorAssignmentInput): Promise<{ assignment: InstructorAssignmentRecord }> {
  const { data } = await apiClient.post<{ assignment: InstructorAssignmentRecord }>('/assignments', input);
  return data;
}

export async function getInstructorAssignmentSubmissions(assignmentId: string): Promise<InstructorAssignmentSubmissionsResponse> {
  const { data } = await apiClient.get<InstructorAssignmentSubmissionsResponse>(`/assignments/${encodeURIComponent(assignmentId)}/submissions`);
  return data;
}

export async function gradeInstructorAssignmentSubmission(
  submissionId: string,
  input: GradeInstructorAssignmentInput,
): Promise<{ submission: { id: string; grade: number; feedback: string | null; status: 'graded'; graded_at: string } }> {
  const { data } = await apiClient.put(`/submissions/${encodeURIComponent(submissionId)}/grade`, input);
  return data;
}

export async function getInstructorCourseQuizzes(courseId: string): Promise<InstructorCourseQuizzesResponse> {
  const { data } = await apiClient.get<InstructorCourseQuizzesResponse>(`/courses/${encodeURIComponent(courseId)}/quizzes`);
  return data;
}

export async function createInstructorQuiz(input: CreateInstructorQuizInput): Promise<CreateInstructorQuizResponse> {
  const { data } = await apiClient.post<CreateInstructorQuizResponse>('/quizzes', input);
  return data;
}

export async function getInstructorQuizReviews(quizId: string): Promise<InstructorQuizReviewsResponse> {
  const { data } = await apiClient.get<InstructorQuizReviewsResponse>(`/quizzes/${encodeURIComponent(quizId)}/reviews`);
  return data;
}

export async function reviewInstructorQuizAnswer(answerId: string, pointsAwarded: number): Promise<unknown> {
  const { data } = await apiClient.put(`/quiz-answers/${encodeURIComponent(answerId)}/review`, { points_awarded: pointsAwarded });
  return data;
}

export async function getInstructorCourseAnnouncements(courseId: string): Promise<InstructorCourseAnnouncementsResponse> {
  const { data } = await apiClient.get<InstructorCourseAnnouncementsResponse>(`/courses/${encodeURIComponent(courseId)}/announcements`, {
    params: { page: 1, limit: 50 },
  });
  return data;
}

export async function createInstructorCourseAnnouncement(
  courseId: string,
  input: CreateInstructorAnnouncementInput,
): Promise<CreateInstructorAnnouncementResponse> {
  const { data } = await apiClient.post<CreateInstructorAnnouncementResponse>(`/courses/${encodeURIComponent(courseId)}/announcements`, input);
  return data;
}
