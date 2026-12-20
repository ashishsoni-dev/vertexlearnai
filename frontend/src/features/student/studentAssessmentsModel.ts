import type {
  AssignmentSubmission,
  QuizAttemptStatus,
  StudentQuizQuestion,
  SubmitQuizAttemptInput,
} from '../../services/api/assessmentsApi';

export interface QuizAnswerDraft {
  selectedOptionIds: string[];
  textAnswer: string;
}

export type QuizAnswerDrafts = Record<string, QuizAnswerDraft>;

export function isQuizQuestionAnswered(question: StudentQuizQuestion, draft?: QuizAnswerDraft): boolean {
  if (!draft) return false;
  if (question.question_type === 'short_answer') return draft.textAnswer.trim().length > 0;
  return draft.selectedOptionIds.length > 0;
}

/** Build only learner-supplied responses. The API assigns zero to unanswered questions. */
export function buildQuizSubmission(
  questions: StudentQuizQuestion[],
  drafts: QuizAnswerDrafts,
): SubmitQuizAttemptInput {
  const answers = questions.flatMap((question) => {
    const draft = drafts[question.id];
    if (!draft) return [];

    if (question.question_type === 'short_answer') {
      const textAnswer = draft.textAnswer.trim();
      return textAnswer ? [{ question_id: question.id, selected_option_ids: [], text_answer: textAnswer }] : [];
    }

    const selectedOptionIds = Array.from(new Set(draft.selectedOptionIds))
      .filter((optionId) => question.options.some((option) => option.id === optionId));
    return selectedOptionIds.length ? [{ question_id: question.id, selected_option_ids: selectedOptionIds }] : [];
  });

  return { answers };
}

export function getAssignmentSubmissionLabel(submission: AssignmentSubmission | null | undefined): string {
  if (!submission) return 'Available';
  return submission.status === 'graded' ? 'Graded' : 'Submitted · awaiting review';
}

export function isAssignmentComplete(submission: AssignmentSubmission | null | undefined): boolean {
  return submission !== null && submission !== undefined;
}

export function isQuizAttemptComplete(status: QuizAttemptStatus | undefined): boolean {
  return status === 'submitted' || status === 'reviewed';
}

export function getQuizAttemptLabel(status: QuizAttemptStatus | undefined): string {
  if (status === 'reviewed') return 'Reviewed';
  if (status === 'submitted') return 'Submitted · awaiting review';
  if (status === 'in_progress') return 'In progress';
  return 'Available';
}

export function formatAssessmentDueLabel(dueDate: string | null, now = new Date()): string {
  if (!dueDate) return 'No due date specified';
  const parsed = new Date(dueDate);
  if (Number.isNaN(parsed.getTime())) return 'Due date unavailable';

  const dueDay = new Date(parsed);
  dueDay.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const days = Math.round((dueDay.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return 'Past due';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

export function getLatestQuizAttemptByQuiz<T extends { quiz_id: string }>(attempts: T[]): Map<string, T> {
  const latest = new Map<string, T>();
  // The backend returns attempts newest-first; retain the first record for each quiz.
  for (const attempt of attempts) {
    if (!latest.has(attempt.quiz_id)) latest.set(attempt.quiz_id, attempt);
  }
  return latest;
}
