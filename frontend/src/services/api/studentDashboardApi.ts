import { apiClient } from './client';

export interface StudentEnrollment {
  id: string;
  enrolled_at: string;
  course: {
    id: string;
    title: string;
    description: string | null;
    category: string | null;
    difficulty: string | null;
    price: number;
  };
  progress: {
    completed_lectures: number;
    total_lectures: number;
    percent: number;
  };
  lecture_progress: Array<{
    lecture_id: string;
    watched_seconds: number;
    completed: boolean;
    last_watched_at: string | null;
  }>;
}

export interface StudentEnrollmentsResponse {
  enrollments: StudentEnrollment[];
}

export interface StudentStreakResponse {
  streak: {
    current_streak: number;
    longest_streak: number;
    last_active_date: string | null;
    timezone: string;
  };
}

export interface StudentRecommendationsResponse {
  source_course: {
    id: string;
    title: string;
    average_quiz_percent: number;
  } | null;
  recommendations: Array<{
    id: string;
    course_id: string;
    course_title: string;
    reason: string;
    score: number | null;
    created_at: string;
  }>;
}

export const studentDashboardQueryKeys = {
  all: ['student-dashboard'] as const,
  enrollments: (userId: string) => [...studentDashboardQueryKeys.all, userId, 'enrollments'] as const,
  streak: (userId: string) => [...studentDashboardQueryKeys.all, userId, 'streak'] as const,
  recommendations: (userId: string) => [...studentDashboardQueryKeys.all, userId, 'recommendations'] as const,
};

export async function getMyEnrollments(): Promise<StudentEnrollmentsResponse> {
  const { data } = await apiClient.get<StudentEnrollmentsResponse>('/enrollments/me');
  return data;
}

export async function getMyStreak(): Promise<StudentStreakResponse> {
  const { data } = await apiClient.get<StudentStreakResponse>('/users/me/streak');
  return data;
}

export async function getMyRecommendations(): Promise<StudentRecommendationsResponse> {
  const { data } = await apiClient.get<StudentRecommendationsResponse>('/recommendations/me');
  return data;
}
