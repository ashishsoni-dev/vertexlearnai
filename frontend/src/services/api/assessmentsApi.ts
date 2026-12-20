import { apiClient } from './client';

export type QuizQuestionType = 'mcq' | 'multi_select' | 'short_answer';
export type QuizAttemptStatus = 'in_progress' | 'submitted' | 'reviewed';
export type AssignmentSubmissionStatus = 'submitted' | 'graded';

export interface MyAssignment {
  id: string;
  course_id: string;
  course_title: string;
  title: string;
  instructions: string;
  rubric: Record<string, unknown>;
  due_date: string | null;
  created_at: string;
}

export interface AssignmentListResponse {
  assignments: MyAssignment[];
  pagination: { page: number; limit: number; total: number; total_pages: number };
}

export interface AssignmentSubmission {
  id: string;
  status: AssignmentSubmissionStatus;
  submitted_at: string;
  original_file_name: string | null;
  grade: number | null;
  feedback: string | null;
  graded_at: string | null;
}

export interface AssignmentDetailResponse {
  assignment: {
    id: string;
    course_id: string;
    title: string;
    instructions: string;
    rubric: Record<string, unknown>;
    due_date: string | null;
    created_at: string;
    updated_at: string;
  };
  my_submission: AssignmentSubmission | null;
}

export interface CourseQuizSummary {
  id: string;
  module_id: string;
  module_title: string;
  title: string;
  description: string | null;
  is_published: boolean;
  created_at: string;
}

export interface CourseQuizzesResponse {
  quizzes: CourseQuizSummary[];
}

export interface StudentQuizOption {
  id: string;
  option_text: string;
  order_index: number;
}

export interface StudentQuizQuestion {
  id: string;
  question_text: string;
  question_type: QuizQuestionType;
  order_index: number;
  points: number;
  options: StudentQuizOption[];
}

export interface StudentQuiz {
  id: string;
  module_id: string;
  module_title: string;
  course_id: string;
  course_title: string;
  title: string;
  description: string | null;
  is_published: boolean;
  created_at: string;
  questions: StudentQuizQuestion[];
}

export interface StudentQuizResponse {
  quiz: StudentQuiz;
  access: { course_status: string; role: 'student' | 'instructor' | 'admin' };
}

export interface QuizAttemptSummary {
  id: string;
  quiz_id: string;
  quiz_title: string;
  course_id: string;
  course_title: string;
  status: QuizAttemptStatus;
  score_points: number | null;
  started_at: string;
  submitted_at: string | null;
}

export interface MyQuizAttemptsResponse {
  attempts: QuizAttemptSummary[];
}

export interface StartQuizAttemptResponse {
  attempt: { id: string; quiz_id: string; status: 'in_progress'; started_at: string };
}

export interface QuizAnswerSubmission {
  question_id: string;
  selected_option_ids: string[];
  text_answer?: string;
}

export interface SubmitQuizAttemptInput {
  answers: QuizAnswerSubmission[];
}

export interface SubmitQuizAttemptResponse {
  attempt: {
    id: string;
    status: 'submitted' | 'reviewed';
    score_points: number;
    total_points: number;
    pending_short_answers: number;
    answers: Array<{
      question_id: string;
      is_correct: boolean | null;
      points_awarded: number | null;
    }>;
  };
}

export const assessmentQueryKeys = {
  all: ['assessments'] as const,
  assignments: (userId: string) => [...assessmentQueryKeys.all, userId, 'assignments'] as const,
  assignmentDetail: (userId: string, assignmentId: string) => [...assessmentQueryKeys.all, userId, 'assignment', assignmentId] as const,
  courseQuizzes: (userId: string, courseId: string) => [...assessmentQueryKeys.all, userId, 'course-quizzes', courseId] as const,
  quiz: (userId: string, quizId: string) => [...assessmentQueryKeys.all, userId, 'quiz', quizId] as const,
  quizAttempts: (userId: string) => [...assessmentQueryKeys.all, userId, 'quiz-attempts'] as const,
};

export async function getMyAssignments(): Promise<AssignmentListResponse> {
  const { data } = await apiClient.get<AssignmentListResponse>('/assignments/me', { params: { page: 1, limit: 50 } });
  return data;
}

export async function getMyAssignment(assignmentId: string): Promise<AssignmentDetailResponse> {
  const { data } = await apiClient.get<AssignmentDetailResponse>(`/assignments/${encodeURIComponent(assignmentId)}`);
  return data;
}

export async function getCourseQuizzes(courseId: string): Promise<CourseQuizzesResponse> {
  const { data } = await apiClient.get<CourseQuizzesResponse>(`/courses/${encodeURIComponent(courseId)}/quizzes`);
  return data;
}

export async function getStudentQuiz(quizId: string): Promise<StudentQuizResponse> {
  const { data } = await apiClient.get<StudentQuizResponse>(`/quizzes/${encodeURIComponent(quizId)}`);
  return data;
}

export async function getMyQuizAttempts(): Promise<MyQuizAttemptsResponse> {
  const { data } = await apiClient.get<MyQuizAttemptsResponse>('/quizzes/me/attempts');
  return data;
}

export async function startStudentQuizAttempt(quizId: string): Promise<StartQuizAttemptResponse> {
  const { data } = await apiClient.post<StartQuizAttemptResponse>(`/quizzes/${encodeURIComponent(quizId)}/attempt`, {});
  return data;
}

export async function submitStudentQuizAttempt(
  attemptId: string,
  input: SubmitQuizAttemptInput,
): Promise<SubmitQuizAttemptResponse> {
  const { data } = await apiClient.post<SubmitQuizAttemptResponse>(`/attempts/${encodeURIComponent(attemptId)}/submit`, input);
  return data;
}
