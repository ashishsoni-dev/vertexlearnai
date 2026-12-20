import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
  text,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { tenants } from './tenants.js';
import { users } from './identity.js';

export const courseStatusEnum = pgEnum('course_status', ['pending', 'approved', 'rejected', 'archived']);
export const courseDifficultyEnum = pgEnum('course_difficulty', ['beginner', 'intermediate', 'advanced']);
export const approvalDecisionEnum = pgEnum('approval_decision', ['approved', 'rejected']);

export const courses = pgTable('courses', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  instructorId: uuid('instructor_id').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description'),
  category: varchar('category', { length: 80 }),
  difficulty: courseDifficultyEnum('difficulty'),
  thumbnailObjectKey: varchar('thumbnail_object_key', { length: 500 }),
  price: numeric('price', { precision: 10, scale: 2 }).notNull().default('0'),
  status: courseStatusEnum('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('courses_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'courses_tenant_instructor_fk',
    columns: [table.tenantId, table.instructorId],
    foreignColumns: [users.tenantId, users.id],
  }),
  check('courses_price_non_negative_check', sql`${table.price} >= 0`),
  index('courses_tenant_status_created_idx').on(table.tenantId, table.status, table.createdAt),
  index('courses_tenant_category_idx').on(table.tenantId, table.category),
  index('courses_tenant_difficulty_idx').on(table.tenantId, table.difficulty),
  index('courses_instructor_idx').on(table.tenantId, table.instructorId),
]);

export const modules = pgTable('modules', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  courseId: uuid('course_id').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description'),
  orderIndex: integer('order_index').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('modules_tenant_id_unique').on(table.tenantId, table.id),
  unique('modules_tenant_course_id_unique').on(table.tenantId, table.courseId, table.id),
  uniqueIndex('modules_course_order_unique').on(table.tenantId, table.courseId, table.orderIndex),
  foreignKey({
    name: 'modules_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  check('modules_order_non_negative_check', sql`${table.orderIndex} >= 0`),
  index('modules_course_idx').on(table.tenantId, table.courseId),
]);

export const lectures = pgTable('lectures', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  moduleId: uuid('module_id').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description'),
  videoObjectKey: varchar('video_object_key', { length: 500 }),
  transcript: text('transcript'),
  durationSeconds: integer('duration_seconds'),
  orderIndex: integer('order_index').notNull(),
  resourceObjectKeys: text('resource_object_keys').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('lectures_tenant_id_unique').on(table.tenantId, table.id),
  unique('lectures_tenant_module_id_unique').on(table.tenantId, table.moduleId, table.id),
  uniqueIndex('lectures_module_order_unique').on(table.tenantId, table.moduleId, table.orderIndex),
  foreignKey({
    name: 'lectures_tenant_module_fk',
    columns: [table.tenantId, table.moduleId],
    foreignColumns: [modules.tenantId, modules.id],
  }),
  check('lectures_order_non_negative_check', sql`${table.orderIndex} >= 0`),
  check('lectures_duration_non_negative_check', sql`${table.durationSeconds} IS NULL OR ${table.durationSeconds} >= 0`),
  index('lectures_module_idx').on(table.tenantId, table.moduleId),
]);

export const courseApprovals = pgTable('course_approvals', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  courseId: uuid('course_id').notNull(),
  reviewedBy: uuid('reviewed_by').notNull(),
  decision: approvalDecisionEnum('decision').notNull(),
  comment: text('comment'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'course_approvals_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  foreignKey({
    name: 'course_approvals_tenant_reviewer_fk',
    columns: [table.tenantId, table.reviewedBy],
    foreignColumns: [users.tenantId, users.id],
  }),
  index('course_approvals_course_date_idx').on(table.tenantId, table.courseId, table.reviewedAt),
  index('course_approvals_reviewer_idx').on(table.tenantId, table.reviewedBy),
]);
