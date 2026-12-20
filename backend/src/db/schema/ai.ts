import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  vector,
  varchar,
} from 'drizzle-orm/pg-core';
import { courses, lectures, modules } from './courses.js';
import { users } from './identity.js';

export const aiExplanationModeEnum = pgEnum('ai_explanation_mode', [
  'beginner',
  'intermediate',
  'advanced',
]);

export const aiChatSenderEnum = pgEnum('ai_chat_sender', ['user', 'ai']);

export const documentChunkSourceTypeEnum = pgEnum('document_chunk_source_type', [
  'lecture_transcript',
  'synthetic_document',
  'public_document',
  'licensed_document',
]);

type CitationRecord = {
  chunk_id: string;
  lecture_id: string;
  lecture_title: string;
  timestamp_seconds?: number | null;
  page_number?: number | null;
};

type SourceMetadata = {
  source_title?: string;
  source_type?: string;
  mime_type?: string;
  original_hash?: string;
  classification?: "synthetic" | "public" | "licensed";
  source_reference?: string;
};

/**
 * Tenant- and course-scoped source chunks for RAG.
 * Embeddings remain nullable until the P3-5 embedding job has completed.
 */
export const documentChunks = pgTable('document_chunks', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  courseId: uuid('course_id').notNull(),
  moduleId: uuid('module_id').notNull(),
  lectureId: uuid('lecture_id').notNull(),
  sourceType: documentChunkSourceTypeEnum('source_type').notNull(),
  sourceHash: varchar('source_hash', { length: 64 }).notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  sourceTimestampSeconds: integer('source_timestamp_seconds'),
  sourcePageNumber: integer('source_page_number'),
  sourceMetadata: jsonb('source_metadata').$type<SourceMetadata>().notNull().default({}),
  embedding: vector('embedding', { dimensions: 1536 }),
  embeddingModel: varchar('embedding_model', { length: 100 }),
  embeddedAt: timestamp('embedded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('document_chunks_tenant_id_unique').on(table.tenantId, table.id),
  uniqueIndex('document_chunks_source_chunk_unique').on(
    table.tenantId,
    table.courseId,
    table.lectureId,
    table.sourceHash,
    table.chunkIndex,
  ),
  foreignKey({
    name: 'document_chunks_tenant_course_module_fk',
    columns: [table.tenantId, table.courseId, table.moduleId],
    foreignColumns: [modules.tenantId, modules.courseId, modules.id],
  }).onDelete('cascade'),
  foreignKey({
    name: 'document_chunks_tenant_module_lecture_fk',
    columns: [table.tenantId, table.moduleId, table.lectureId],
    foreignColumns: [lectures.tenantId, lectures.moduleId, lectures.id],
  }).onDelete('cascade'),
  check('document_chunks_hash_length_check', sql`length(${table.sourceHash}) = 64`),
  check('document_chunks_index_non_negative_check', sql`${table.chunkIndex} >= 0`),
  check(
    'document_chunks_timestamp_non_negative_check',
    sql`${table.sourceTimestampSeconds} IS NULL OR ${table.sourceTimestampSeconds} >= 0`,
  ),
  check(
    'document_chunks_page_positive_check',
    sql`${table.sourcePageNumber} IS NULL OR ${table.sourcePageNumber} >= 1`,
  ),
  index('document_chunks_tenant_course_lecture_idx').on(
    table.tenantId,
    table.courseId,
    table.lectureId,
  ),
  index('document_chunks_embedding_cosine_idx').using(
    'ivfflat',
    table.embedding.op('vector_cosine_ops'),
  ),
]);

export const aiChatSessions = pgTable('ai_chat_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  courseId: uuid('course_id').notNull(),
  mode: aiExplanationModeEnum('mode').notNull().default('intermediate'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('ai_chat_sessions_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'ai_chat_sessions_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }).onDelete('cascade'),
  foreignKey({
    name: 'ai_chat_sessions_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }).onDelete('cascade'),
  index('ai_chat_sessions_user_course_created_idx').on(
    table.tenantId,
    table.userId,
    table.courseId,
    table.createdAt,
  ),
]);

export const aiChatMessages = pgTable('ai_chat_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  sessionId: uuid('session_id').notNull(),
  sender: aiChatSenderEnum('sender').notNull(),
  content: text('content').notNull(),
  sourceLectureIds: uuid('source_lecture_ids').array().notNull().default([]),
  citations: jsonb('citations').$type<CitationRecord[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'ai_chat_messages_tenant_session_fk',
    columns: [table.tenantId, table.sessionId],
    foreignColumns: [aiChatSessions.tenantId, aiChatSessions.id],
  }).onDelete('cascade'),
  index('ai_chat_messages_session_created_idx').on(
    table.tenantId,
    table.sessionId,
    table.createdAt,
  ),
]);

export const studyPlans = pgTable('study_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  courseId: uuid('course_id').notNull(),
  planJson: jsonb('plan_json').$type<Record<string, unknown>>().notNull(),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'study_plans_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }).onDelete('cascade'),
  foreignKey({
    name: 'study_plans_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }).onDelete('cascade'),
  index('study_plans_user_course_generated_idx').on(
    table.tenantId,
    table.userId,
    table.courseId,
    table.generatedAt,
  ),
]);

export const flashcards = pgTable('flashcards', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  moduleId: uuid('module_id').notNull(),
  generationId: uuid('generation_id').defaultRandom().notNull(),
  sourceLectureId: uuid('source_lecture_id'),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  orderIndex: integer('order_index').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'flashcards_tenant_module_fk',
    columns: [table.tenantId, table.moduleId],
    foreignColumns: [modules.tenantId, modules.id],
  }).onDelete('cascade'),
  foreignKey({
    name: 'flashcards_tenant_module_source_lecture_fk',
    columns: [table.tenantId, table.moduleId, table.sourceLectureId],
    foreignColumns: [lectures.tenantId, lectures.moduleId, lectures.id],
  }),
  uniqueIndex('flashcards_generation_order_unique').on(
    table.tenantId,
    table.moduleId,
    table.generationId,
    table.orderIndex,
  ),
  check('flashcards_order_non_negative_check', sql`${table.orderIndex} >= 0`),
  index('flashcards_module_created_idx').on(table.tenantId, table.moduleId, table.createdAt),
]);
