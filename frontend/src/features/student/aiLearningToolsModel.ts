import type { FlashcardGenerationResponse, LectureSummaryResponse } from '../../services/api/aiLearningToolsApi';

export function getLectureSummaryState(summary: LectureSummaryResponse): {
  title: string;
  message: string;
  showKeyPoints: boolean;
} {
  if (summary.status === 'no_context') {
    return {
      title: 'No indexed lecture material',
      message: 'The selected lecture has no indexed transcript context. No summary was generated.',
      showKeyPoints: false,
    };
  }

  return {
    title: summary.lecture_title,
    message: `${summary.key_points.length} key points generated from indexed lecture material.`,
    showKeyPoints: summary.key_points.length > 0,
  };
}

export function getFlashcardGenerationMessage(result: FlashcardGenerationResponse): string {
  const count = result.cards.length;
  return result.reused_existing_generation
    ? `Loaded the previously saved set of ${count} flashcards for this module.`
    : `Generated and saved ${count} flashcards for this module.`;
}

export function canGenerateLectureSummary(lectureId: string): boolean {
  return lectureId.trim().length > 0;
}

export function canGenerateModuleFlashcards(moduleId: string): boolean {
  return moduleId.trim().length > 0;
}
