import { z } from 'zod';

const pageSchema = z.coerce.number().int().min(1).max(2_147_483_647).default(1);
const limitSchema = z.coerce.number().int().min(1).max(50).default(20);
const uuidSchema = z.string().uuid();

export const assignmentCreateSchema = z.object({
  course_id: uuidSchema,
  title: z.string().trim().min(1).max(200),
  instructions: z.string().trim().min(1).max(20_000),
  rubric: z.record(z.string(), z.unknown()).default({}),
  due_date: z.string().datetime({ offset: true }).nullable().optional(),
}).strict();

export const assignmentListQuerySchema = z.object({
  page: pageSchema,
  limit: limitSchema,
}).strict();

export const assignmentGradeSchema = z.object({
  grade: z.number().finite().multipleOf(0.01).min(0).max(999.99),
  feedback: z.string().trim().max(10_000).nullable().optional(),
}).strict();

const quizOptionSchema = z.object({
  option_text: z.string().trim().min(1).max(1_000),
  is_correct: z.boolean().default(false),
}).strict();

const quizQuestionSchema = z.object({
  question_text: z.string().trim().min(1).max(5_000),
  question_type: z.enum(['mcq', 'multi_select', 'short_answer']),
  points: z.number().finite().multipleOf(0.01).min(0.01).max(9_999.99).default(1),
  options: z.array(quizOptionSchema).max(10).default([]),
}).strict().superRefine((question, context) => {
  if (question.question_type === 'mcq') {
    if (question.options.length < 2) {
      context.addIssue({ code: 'custom', path: ['options'], message: 'MCQ questions need at least two options.' });
    }
    if (question.options.filter((option) => option.is_correct).length !== 1) {
      context.addIssue({ code: 'custom', path: ['options'], message: 'MCQ questions need exactly one correct option.' });
    }
  }

  if (question.question_type === 'multi_select') {
    if (question.options.length < 2) {
      context.addIssue({ code: 'custom', path: ['options'], message: 'Multi-select questions need at least two options.' });
    }
    if (!question.options.some((option) => option.is_correct)) {
      context.addIssue({ code: 'custom', path: ['options'], message: 'Select at least one correct option.' });
    }
  }

  if (question.question_type === 'short_answer' && question.options.length > 0) {
    context.addIssue({ code: 'custom', path: ['options'], message: 'Short-answer questions cannot contain options.' });
  }

  const optionTexts = question.options.map((option) => option.option_text.toLocaleLowerCase());
  if (new Set(optionTexts).size !== optionTexts.length) {
    context.addIssue({ code: 'custom', path: ['options'], message: 'Question options must be unique.' });
  }
});

export const quizCreateSchema = z.object({
  module_id: uuidSchema,
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5_000).nullable().optional(),
  is_published: z.boolean().default(false),
  questions: z.array(quizQuestionSchema).min(1).max(100),
}).strict().superRefine((quiz, context) => {
  const totalPointsInCents = quiz.questions.reduce((total, question) => total + Math.round(question.points * 100), 0);
  if (totalPointsInCents > 99_999) {
    context.addIssue({ code: 'custom', path: ['questions'], message: 'A quiz cannot exceed 999.99 total points.' });
  }
});

export const quizAttemptSubmitSchema = z.object({
  answers: z.array(z.object({
    question_id: uuidSchema,
    selected_option_ids: z.array(uuidSchema).max(10).default([]),
    text_answer: z.string().trim().max(20_000).nullable().optional(),
  }).strict()).max(100),
}).strict().superRefine((input, context) => {
  const questionIds = input.answers.map((answer) => answer.question_id);
  if (new Set(questionIds).size !== questionIds.length) {
    context.addIssue({ code: 'custom', path: ['answers'], message: 'Each question can be answered only once.' });
  }

  for (const answer of input.answers) {
    if (new Set(answer.selected_option_ids).size !== answer.selected_option_ids.length) {
      context.addIssue({ code: 'custom', path: ['answers'], message: 'An option cannot be selected more than once.' });
    }
  }
});

export const quizReviewSchema = z.object({
  points_awarded: z.number().finite().multipleOf(0.01).min(0).max(9_999.99),
}).strict();

export const assessmentResourceIdSchema = uuidSchema;

export type AssignmentCreateInput = z.infer<typeof assignmentCreateSchema>;
export type AssignmentListQuery = z.infer<typeof assignmentListQuerySchema>;
export type AssignmentGradeInput = z.infer<typeof assignmentGradeSchema>;
export type QuizCreateInput = z.infer<typeof quizCreateSchema>;
export type QuizAttemptSubmitInput = z.infer<typeof quizAttemptSubmitSchema>;
export type QuizReviewInput = z.infer<typeof quizReviewSchema>;
