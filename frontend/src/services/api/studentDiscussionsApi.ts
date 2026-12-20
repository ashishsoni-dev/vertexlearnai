import { apiClient } from './client';

export interface DiscussionAuthor {
  id: string;
  full_name: string;
}

export interface DiscussionThreadSummary {
  id: string;
  course_id: string;
  title: string;
  created_by: DiscussionAuthor;
  post_count: number;
  created_at: string;
}

export interface DiscussionPost {
  id: string;
  parent_post_id: string | null;
  content: string;
  is_hidden: boolean;
  author: DiscussionAuthor;
  created_at: string;
}

export interface DiscussionPagination {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface DiscussionThreadListResponse {
  threads: DiscussionThreadSummary[];
  pagination: DiscussionPagination;
}

export interface DiscussionThreadDetailResponse {
  thread: DiscussionThreadSummary;
  posts: DiscussionPost[];
  pagination: DiscussionPagination;
}

export interface CreateDiscussionThreadResponse {
  thread: DiscussionThreadSummary;
  initial_post: DiscussionPost;
}

export interface CreateDiscussionReplyResponse {
  post: DiscussionPost;
}

export interface CreateDiscussionReportResponse {
  report: {
    id: string;
    course_id: string;
    thread_id: string;
    post_id: string;
    status: 'pending' | 'resolved' | 'dismissed';
    created_at: string;
  };
}

export const studentDiscussionQueryKeys = {
  all: ['student-discussions'] as const,
  threads: (courseId: string) => [...studentDiscussionQueryKeys.all, courseId, 'threads'] as const,
  thread: (courseId: string, threadId: string) => [...studentDiscussionQueryKeys.all, courseId, 'thread', threadId] as const,
};

export async function getCourseDiscussionThreads(
  courseId: string,
  page = 1,
  limit = 20,
): Promise<DiscussionThreadListResponse> {
  const { data } = await apiClient.get<DiscussionThreadListResponse>(
    `/courses/${encodeURIComponent(courseId)}/discussions`,
    { params: { page, limit } },
  );
  return data;
}

export async function getCourseDiscussionThread(
  courseId: string,
  threadId: string,
  page = 1,
  limit = 100,
): Promise<DiscussionThreadDetailResponse> {
  const { data } = await apiClient.get<DiscussionThreadDetailResponse>(
    `/courses/${encodeURIComponent(courseId)}/discussions/${encodeURIComponent(threadId)}`,
    { params: { page, limit } },
  );
  return data;
}

export async function createCourseDiscussionThread(
  courseId: string,
  input: { title: string; content: string },
): Promise<CreateDiscussionThreadResponse> {
  const { data } = await apiClient.post<CreateDiscussionThreadResponse>(
    `/courses/${encodeURIComponent(courseId)}/discussions`,
    input,
  );
  return data;
}

export async function createCourseDiscussionReply(
  courseId: string,
  threadId: string,
  input: { content: string; parent_post_id: string },
): Promise<CreateDiscussionReplyResponse> {
  const { data } = await apiClient.post<CreateDiscussionReplyResponse>(
    `/courses/${encodeURIComponent(courseId)}/discussions/${encodeURIComponent(threadId)}/posts`,
    input,
  );
  return data;
}

export async function reportCourseDiscussionPost(
  courseId: string,
  threadId: string,
  postId: string,
  reason: string,
): Promise<CreateDiscussionReportResponse> {
  const { data } = await apiClient.post<CreateDiscussionReportResponse>(
    `/courses/${encodeURIComponent(courseId)}/discussions/${encodeURIComponent(threadId)}/posts/${encodeURIComponent(postId)}/reports`,
    { reason },
  );
  return data;
}
