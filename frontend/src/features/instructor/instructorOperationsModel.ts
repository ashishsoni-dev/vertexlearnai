import type { CreateInstructorQuizQuestionInput, InstructorQuizQuestionType } from '../../services/api/instructorOperationsApi';

export interface InstructorQuizOptionDraft {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface InstructorQuizQuestionDraft {
  id: string;
  text: string;
  type: InstructorQuizQuestionType;
  points: number;
  options: InstructorQuizOptionDraft[];
}


export function toAssignmentDueDate(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseAssignmentRubric(value: string): { rubric: Record<string, unknown> | null; error: string | null } {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { rubric: null, error: 'Rubric must be a JSON object.' };
    }
    if (Object.keys(parsed).length === 0) return { rubric: null, error: 'Add at least one rubric field.' };
    return { rubric: parsed as Record<string, unknown>, error: null };
  } catch {
    return { rubric: null, error: 'Enter a valid JSON object for the rubric.' };
  }
}

export function formatInstructorOperationDate(value: string | null | undefined): string {
  if (!value) return 'Not specified';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function getRubricDescription(rubric: Record<string, unknown>): string {
  if (!Object.keys(rubric).length) return 'No rubric fields recorded.';
  try {
    return JSON.stringify(rubric);
  } catch {
    return 'Rubric details unavailable.';
  }
}

export function validateInstructorQuizQuestion(question: InstructorQuizQuestionDraft): string | null {
  if (!question.text.trim()) return 'Enter the question text.';
  if (!Number.isFinite(question.points) || question.points < 0.01 || question.points > 9_999.99) return 'Points must be between 0.01 and 9,999.99.';
  if (question.type === 'short_answer') return question.options.length === 0 ? null : 'Short-answer questions cannot contain options.';

  const nonEmptyOptions = question.options.filter((option) => option.text.trim());
  const options = nonEmptyOptions.map((option) => option.text.trim());
  if (options.length < 2) return 'Add at least two non-empty answer options.';
  if (new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length) return 'Answer options must be unique.';
  const correctCount = nonEmptyOptions.filter((option) => option.isCorrect).length;
  if (question.type === 'mcq' && correctCount !== 1) return 'Choose exactly one correct option for a multiple-choice question.';
  if (question.type === 'multi_select' && correctCount < 1) return 'Choose at least one correct option.';
  return null;
}

export function toInstructorQuizQuestionInput(question: InstructorQuizQuestionDraft): CreateInstructorQuizQuestionInput {
  return {
    question_text: question.text.trim(),
    question_type: question.type,
    points: question.points,
    options: question.type === 'short_answer'
      ? []
      : question.options.filter((option) => option.text.trim()).map((option) => ({ option_text: option.text.trim(), is_correct: option.isCorrect })),
  };
}

export function sumInstructorQuizPoints(questions: Array<{ points: number }>): number {
  return Math.round(questions.reduce((total, question) => total + question.points, 0) * 100) / 100;
}

export function validateInstructorQuizTotal(questions: Array<{ points: number }>): string | null {
  if (questions.length < 1) return 'Add at least one question before saving the quiz.';
  if (sumInstructorQuizPoints(questions) > 999.99) return 'A quiz cannot exceed 999.99 total points.';
  return null;
}
