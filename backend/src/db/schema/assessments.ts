import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './identity.js';
import { courses, lectures, modules } from './courses.js';

export const quizQuestionTypeEnum = pgEnum('quiz_question_type', ['mcq', 'multi_select', 'short_answer']);
export const quizAttemptStatusEnum = pgEnum('quiz_attempt_status', ['in_progress', 'submitted', 'reviewed']);
export const assignmentSubmissionStatusEnum = pgEnum('assignment_submission_status', ['submitted', 'graded']);

export const assignments = pgTable('assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  courseId: uuid('course_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  instructions: text('instructions').notNull(),
  rubric: jsonb('rubric').$type<Record<string, unknown>>().notNull().default({}),
  dueDate: timestamp('due_date', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('assignments_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'assignments_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  foreignKey({
    name: 'assignments_tenant_creator_fk',
    columns: [table.tenantId, table.createdBy],
    foreignColumns: [users.tenantId, users.id],
  }),
  index('assignments_course_due_idx').on(table.tenantId, table.courseId, table.dueDate),
]);

export const assignmentSubmissions = pgTable('assignment_submissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  assignmentId: uuid('assignment_id').notNull(),
  userId: uuid('user_id').notNull(),
  fileObjectKey: varchar('file_object_key', { length: 500 }),
  originalFileName: varchar('original_file_name', { length: 255 }),
  mimeType: varchar('mime_type', { length: 120 }),
  sizeBytes: integer('size_bytes'),
  status: assignmentSubmissionStatusEnum('status').notNull().default('submitted'),
  submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  grade: numeric('grade', { precision: 5, scale: 2 }),
  feedback: text('feedback'),
  gradedBy: uuid('graded_by'),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
}, (table) => [
  foreignKey({
    name: 'assignment_submissions_tenant_assignment_fk',
    columns: [table.tenantId, table.assignmentId],
    foreignColumns: [assignments.tenantId, assignments.id],
  }),
  foreignKey({
    name: 'assignment_submissions_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'assignment_submissions_tenant_grader_fk',
    columns: [table.tenantId, table.gradedBy],
    foreignColumns: [users.tenantId, users.id],
  }),
  check('assignment_submissions_size_non_negative_check', sql`${table.sizeBytes} IS NULL OR ${table.sizeBytes} >= 0`),
  check('assignment_submissions_grade_non_negative_check', sql`${table.grade} IS NULL OR ${table.grade} >= 0`),
  index('assignment_submissions_assignment_date_idx').on(table.tenantId, table.assignmentId, table.submittedAt),
  index('assignment_submissions_user_date_idx').on(table.tenantId, table.userId, table.submittedAt),
]);

export const quizzes = pgTable('quizzes', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  moduleId: uuid('module_id').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description'),
  isAiGenerated: boolean('is_ai_generated').notNull().default(false),
  generatedFromLectureId: uuid('generated_from_lecture_id'),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('quizzes_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'quizzes_tenant_module_fk',
    columns: [table.tenantId, table.moduleId],
    foreignColumns: [modules.tenantId, modules.id],
  }),
  foreignKey({
    name: 'quizzes_tenant_module_source_lecture_fk',
    columns: [table.tenantId, table.moduleId, table.generatedFromLectureId],
    foreignColumns: [lectures.tenantId, lectures.moduleId, lectures.id],
  }),
  check(
    'quizzes_ai_source_requires_ai_flag_check',
    sql`${table.generatedFromLectureId} IS NULL OR ${table.isAiGenerated} = true`,
  ),
  index('quizzes_module_published_idx').on(table.tenantId, table.moduleId, table.isPublished),
  index('quizzes_ai_source_idx').on(table.tenantId, table.generatedFromLectureId),
]);

export const quizQuestions = pgTable('quiz_questions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  quizId: uuid('quiz_id').notNull(),
  questionText: text('question_text').notNull(),
  questionType: quizQuestionTypeEnum('question_type').notNull(),
  orderIndex: integer('order_index').notNull(),
  points: numeric('points', { precision: 6, scale: 2 }).notNull().default('1'),
}, (table) => [
  unique('quiz_questions_tenant_id_unique').on(table.tenantId, table.id),
  unique('quiz_questions_tenant_quiz_id_unique').on(table.tenantId, table.quizId, table.id),
  uniqueIndex('quiz_questions_order_unique').on(table.tenantId, table.quizId, table.orderIndex),
  foreignKey({
    name: 'quiz_questions_tenant_quiz_fk',
    columns: [table.tenantId, table.quizId],
    foreignColumns: [quizzes.tenantId, quizzes.id],
  }).onDelete('cascade'),
  check('quiz_questions_order_non_negative_check', sql`${table.orderIndex} >= 0`),
  check('quiz_questions_points_positive_check', sql`${table.points} > 0`),
  index('quiz_questions_quiz_idx').on(table.tenantId, table.quizId),
]);

export const quizOptions = pgTable('quiz_options', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  questionId: uuid('question_id').notNull(),
  optionText: text('option_text').notNull(),
  isCorrect: boolean('is_correct').notNull().default(false),
  orderIndex: integer('order_index').notNull(),
}, (table) => [
  unique('quiz_options_tenant_question_id_unique').on(table.tenantId, table.questionId, table.id),
  foreignKey({
    name: 'quiz_options_tenant_question_fk',
    columns: [table.tenantId, table.questionId],
    foreignColumns: [quizQuestions.tenantId, quizQuestions.id],
  }).onDelete('cascade'),
  uniqueIndex('quiz_options_order_unique').on(table.tenantId, table.questionId, table.orderIndex),
  check('quiz_options_order_non_negative_check', sql`${table.orderIndex} >= 0`),
  index('quiz_options_question_idx').on(table.tenantId, table.questionId),
]);

export const quizAttempts = pgTable('quiz_attempts', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  quizId: uuid('quiz_id').notNull(),
  userId: uuid('user_id').notNull(),
  status: quizAttemptStatusEnum('status').notNull().default('in_progress'),
  score: numeric('score', { precision: 5, scale: 2 }),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
}, (table) => [
  unique('quiz_attempts_tenant_id_unique').on(table.tenantId, table.id),
  unique('quiz_attempts_tenant_quiz_id_unique').on(table.tenantId, table.id, table.quizId),
  foreignKey({
    name: 'quiz_attempts_tenant_quiz_fk',
    columns: [table.tenantId, table.quizId],
    foreignColumns: [quizzes.tenantId, quizzes.id],
  }),
  foreignKey({
    name: 'quiz_attempts_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  check('quiz_attempts_score_non_negative_check', sql`${table.score} IS NULL OR ${table.score} >= 0`),
  index('quiz_attempts_user_quiz_idx').on(table.tenantId, table.userId, table.quizId, table.startedAt),
]);

export const quizAnswers = pgTable('quiz_answers', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  attemptId: uuid('attempt_id').notNull(),
  quizId: uuid('quiz_id').notNull(),
  questionId: uuid('question_id').notNull(),
  textAnswer: text('text_answer'),
  isCorrect: boolean('is_correct'),
  pointsAwarded: numeric('points_awarded', { precision: 6, scale: 2 }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
}, (table) => [
  unique('quiz_answers_tenant_id_question_unique').on(table.tenantId, table.id, table.questionId),
  uniqueIndex('quiz_answers_attempt_question_unique').on(table.tenantId, table.attemptId, table.questionId),
  foreignKey({
    name: 'quiz_answers_tenant_attempt_fk',
    columns: [table.tenantId, table.attemptId, table.quizId],
    foreignColumns: [quizAttempts.tenantId, quizAttempts.id, quizAttempts.quizId],
  }).onDelete('cascade'),
  foreignKey({
    name: 'quiz_answers_tenant_question_fk',
    columns: [table.tenantId, table.quizId, table.questionId],
    foreignColumns: [quizQuestions.tenantId, quizQuestions.quizId, quizQuestions.id],
  }),
  check('quiz_answers_points_non_negative_check', sql`${table.pointsAwarded} IS NULL OR ${table.pointsAwarded} >= 0`),
  index('quiz_answers_question_idx').on(table.tenantId, table.questionId),
]);

export const quizAnswerOptions = pgTable('quiz_answer_options', {
  tenantId: uuid('tenant_id').notNull(),
  answerId: uuid('answer_id').notNull(),
  questionId: uuid('question_id').notNull(),
  optionId: uuid('option_id').notNull(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.answerId, table.optionId] }),
  foreignKey({
    name: 'quiz_answer_options_answer_fk',
    columns: [table.tenantId, table.answerId, table.questionId],
    foreignColumns: [quizAnswers.tenantId, quizAnswers.id, quizAnswers.questionId],
  }).onDelete('cascade'),
  foreignKey({
    name: 'quiz_answer_options_option_fk',
    columns: [table.tenantId, table.questionId, table.optionId],
    foreignColumns: [quizOptions.tenantId, quizOptions.questionId, quizOptions.id],
  }).onDelete('cascade'),
  index('quiz_answer_options_answer_idx').on(table.tenantId, table.answerId, table.questionId),
  index('quiz_answer_options_option_idx').on(table.tenantId, table.questionId, table.optionId),
]);
