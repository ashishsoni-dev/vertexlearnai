import type { EmbeddingRecommendationsResponse, ModuleMasteryResponse } from '../../services/api/aiAdaptationApi';

export function getModuleMasteryPresentation(result: ModuleMasteryResponse): {
  status: string;
  percentage: string;
  evidence: string;
  explanationMode: string;
  quizDifficulty: string;
} {
  const percentage = result.mastery_percent === null ? 'Not assessed' : `${result.mastery_percent.toFixed(2).replace(/\.00$/, '')}%`;
  return {
    status: result.assessment_status === 'not_assessed' ? 'Not assessed yet' : 'Based on finalized quiz evidence',
    percentage,
    evidence: `${result.correct_answer_count} correct of ${result.eligible_answer_count} eligible answers`,
    explanationMode: result.recommended_explanation_mode,
    quizDifficulty: result.recommended_quiz_difficulty,
  };
}

export function getEmbeddingRecommendationsMessage(result: EmbeddingRecommendationsResponse): string {
  switch (result.status) {
    case 'not_assessed':
      return 'Complete and finalize eligible quiz answers before related-course suggestions can be calculated.';
    case 'source_embeddings_missing':
      return `Mastery evidence was found for ${result.source_module_title ?? 'a module'}, but indexed embeddings are not available for that source.`;
    case 'no_candidates':
      return 'No eligible, approved free courses with related indexed material were found.';
    case 'recommended':
      return `${result.recommendations.length} related free course module${result.recommendations.length === 1 ? '' : 's'} found from your lowest assessed module: ${result.source_module_title ?? 'source module'}.`;
  }
}

export function canRequestModuleMastery(moduleId: string): boolean {
  return moduleId.trim().length > 0;
}

export function canRequestEmbeddingRecommendations(courseId: string): boolean {
  return courseId.trim().length > 0;
}
