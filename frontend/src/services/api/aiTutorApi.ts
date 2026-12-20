import { apiClient } from './client';

export type AiTutorMode = 'beginner' | 'intermediate' | 'advanced';

export interface AiTutorSessionListItem {
  id: string;
  course_id: string;
  mode: AiTutorMode;
  created_at: string;
  updated_at: string;
}

export interface AiTutorSessionsResponse {
  sessions: AiTutorSessionListItem[];
}

export interface AiTutorSessionRecord {
  id: string;
  course_id: string;
  mode: AiTutorMode;
  created_at: string;
  updated_at: string;
}

export interface AiTutorCitationRecord {
  chunk_id: string;
  lecture_id: string;
  lecture_title: string;
  timestamp_seconds?: number | null;
  page_number?: number | null;
}

export interface AiTutorStoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: unknown;
  created_at: string;
}

export interface AiTutorSessionDetailResponse {
  session: AiTutorSessionRecord;
  messages: AiTutorStoredMessage[];
}

export interface StartAiTutorSessionResponse {
  session: {
    session_id: string;
    mode: AiTutorMode;
  };
}

export interface SendAiTutorMessageInput {
  message: string;
  module_id?: string;
  lecture_id?: string;
}

export interface SendAiTutorMessageResponse {
  reply: string;
  sources: AiTutorCitationRecord[];
  mode: AiTutorMode;
  no_context: boolean;
  recommended_mode?: AiTutorMode | null;
}

export interface UpdateAiTutorModeResponse {
  mode: AiTutorMode;
}

export const aiTutorQueryKeys = {
  all: ['ai-tutor'] as const,
  sessions: (userId: string, courseId: string) => [...aiTutorQueryKeys.all, userId, 'sessions', courseId] as const,
  session: (userId: string, sessionId: string) => [...aiTutorQueryKeys.all, userId, 'session', sessionId] as const,
};

export async function listAiTutorSessions(courseId: string): Promise<AiTutorSessionsResponse> {
  const { data } = await apiClient.get<AiTutorSessionsResponse>('/ai/chat/sessions', {
    params: { course_id: courseId },
  });
  return data;
}

export async function getAiTutorSession(sessionId: string): Promise<AiTutorSessionDetailResponse> {
  const { data } = await apiClient.get<AiTutorSessionDetailResponse>(
    `/ai/chat/sessions/${encodeURIComponent(sessionId)}`,
  );
  return data;
}

export async function startAiTutorSession(
  courseId: string,
  mode: AiTutorMode,
): Promise<StartAiTutorSessionResponse> {
  const { data } = await apiClient.post<StartAiTutorSessionResponse>('/ai/chat/sessions', {
    course_id: courseId,
    mode,
  });
  return data;
}

export async function sendAiTutorMessage(
  sessionId: string,
  input: SendAiTutorMessageInput,
): Promise<SendAiTutorMessageResponse> {
  const { data } = await apiClient.post<SendAiTutorMessageResponse>(
    `/ai/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    input,
  );
  return data;
}

export async function updateAiTutorMode(
  sessionId: string,
  mode: AiTutorMode,
): Promise<UpdateAiTutorModeResponse> {
  const { data } = await apiClient.put<UpdateAiTutorModeResponse>(
    `/ai/chat/sessions/${encodeURIComponent(sessionId)}/mode`,
    { mode },
  );
  return data;
}
