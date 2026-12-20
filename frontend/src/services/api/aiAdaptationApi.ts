import { apiClient } from './client';

export type AdaptationExplanationMode = 'beginner' | 'intermediate' | 'advanced';

export interface ModuleMasteryResponse {
  course_id: string;
  module_id: string;
  module_title: string;
  assessment_status: 'assessed' | 'not_assessed';
  eligible_answer_count: number;
  correct_answer_count: number;
  mastery_percent: number | null;
  recommended_explanation_mode: AdaptationExplanationMode;
  recommended_quiz_difficulty: AdaptationExplanationMode;
}

export interface SimilarModuleRecommendation {
  course_id: string;
  course_title: string;
  module_id: string;
  module_title: string;
  similarity: number;
}

export interface EmbeddingRecommendationsResponse {
  status: 'recommended' | 'not_assessed' | 'source_embeddings_missing' | 'no_candidates';
  source_course_id: string;
  source_module_id: string | null;
  source_module_title: string | null;
  source_mastery_percent: number | null;
  recommendations: SimilarModuleRecommendation[];
}

export const aiAdaptationQueryKeys = {
  all: ['ai-adaptation'] as const,
  moduleMastery: (userId: string, moduleId: string) => [...aiAdaptationQueryKeys.all, 'mastery', userId, moduleId] as const,
  embeddingRecommendations: (userId: string, courseId: string) => [...aiAdaptationQueryKeys.all, 'embedding-recommendations', userId, courseId] as const,
};

/** Explicit, user-triggered mastery calculation. No automatic refresh is scheduled. */
export async function getAiModuleMastery(moduleId: string): Promise<ModuleMasteryResponse> {
  const { data } = await apiClient.post<ModuleMasteryResponse>(
    `/ai/modules/${encodeURIComponent(moduleId)}/mastery`,
    {},
  );
  return data;
}

/** Explicit, user-triggered recommendations from existing approved free-course embeddings. */
export async function getAiEmbeddingRecommendations(courseId: string): Promise<EmbeddingRecommendationsResponse> {
  const { data } = await apiClient.post<EmbeddingRecommendationsResponse>(
    `/ai/courses/${encodeURIComponent(courseId)}/embedding-recommendations`,
    { top_k: 3 },
  );
  return data;
}
