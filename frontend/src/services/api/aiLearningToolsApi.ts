import { apiClient } from './client';
import type { AiTutorCitationRecord } from './aiTutorApi';

export interface LectureSummaryResponse {
  status: 'completed' | 'no_context';
  lecture_id: string;
  lecture_title: string;
  key_points: string[];
  citations: AiTutorCitationRecord[];
}

export interface GeneratedFlashcard {
  question: string;
  answer: string;
}

export interface FlashcardGenerationResponse {
  module_id: string;
  generation_id: string;
  cards: GeneratedFlashcard[];
  reused_existing_generation: boolean;
}

export async function summarizeAiLecture(lectureId: string): Promise<LectureSummaryResponse> {
  const { data } = await apiClient.post<LectureSummaryResponse>(
    `/ai/lectures/${encodeURIComponent(lectureId)}/summary`,
    {},
  );
  return data;
}

export async function generateAiModuleFlashcards(
  moduleId: string,
  cardCount = 10,
): Promise<FlashcardGenerationResponse> {
  const { data } = await apiClient.post<FlashcardGenerationResponse>(
    `/ai/modules/${encodeURIComponent(moduleId)}/flashcards`,
    { card_count: cardCount },
  );
  return data;
}


export interface AiQuizDraftQuestion {
  question: string;
  options: string[];
  correct_option_indices: number[];
  explanation: string;
}

export interface AiQuizDraftResponse {
  quiz_id: string;
  status: 'review_required';
  is_published: false;
  questions: AiQuizDraftQuestion[];
}

export async function generateAiLectureQuizDraft(
  lectureId: string,
  questionCount = 5,
): Promise<AiQuizDraftResponse> {
  const { data } = await apiClient.post<AiQuizDraftResponse>(
    `/ai/lectures/${encodeURIComponent(lectureId)}/quiz-drafts`,
    { question_count: questionCount },
  );
  return data;
}
