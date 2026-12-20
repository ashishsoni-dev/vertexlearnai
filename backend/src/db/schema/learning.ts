import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  text,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './identity.js';
import { courses, lectures } from './courses.js';

export const enrollments = pgTable('enrollments', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  courseId: uuid('course_id').notNull(),
  enrolledAt: timestamp('enrolled_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('enrollments_tenant_user_course_unique').on(table.tenantId, table.userId, table.courseId),
  unique('enrollments_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'enrollments_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'enrollments_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  index('enrollments_user_idx').on(table.tenantId, table.userId, table.enrolledAt),
  index('enrollments_course_idx').on(table.tenantId, table.courseId),
]);

export const lectureProgress = pgTable('lecture_progress', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  enrollmentId: uuid('enrollment_id').notNull(),
  lectureId: uuid('lecture_id').notNull(),
  watchedSeconds: integer('watched_seconds').notNull().default(0),
  completed: boolean('completed').notNull().default(false),
  lastWatchedAt: timestamp('last_watched_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('lecture_progress_enrollment_lecture_unique').on(table.tenantId, table.enrollmentId, table.lectureId),
  foreignKey({
    name: 'lecture_progress_tenant_enrollment_fk',
    columns: [table.tenantId, table.enrollmentId],
    foreignColumns: [enrollments.tenantId, enrollments.id],
  }),
  foreignKey({
    name: 'lecture_progress_tenant_lecture_fk',
    columns: [table.tenantId, table.lectureId],
    foreignColumns: [lectures.tenantId, lectures.id],
  }),
  check('lecture_progress_watched_non_negative_check', sql`${table.watchedSeconds} >= 0`),
  index('lecture_progress_lecture_idx').on(table.tenantId, table.lectureId),
]);

export const notes = pgTable('notes', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  lectureId: uuid('lecture_id').notNull(),
  timestampSeconds: integer('timestamp_seconds'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'notes_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'notes_tenant_lecture_fk',
    columns: [table.tenantId, table.lectureId],
    foreignColumns: [lectures.tenantId, lectures.id],
  }),
  check('notes_timestamp_non_negative_check', sql`${table.timestampSeconds} IS NULL OR ${table.timestampSeconds} >= 0`),
  index('notes_user_created_idx').on(table.tenantId, table.userId, table.createdAt),
  index('notes_lecture_idx').on(table.tenantId, table.lectureId),
]);

export const bookmarks = pgTable('bookmarks', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  lectureId: uuid('lecture_id').notNull(),
  timestampSeconds: integer('timestamp_seconds').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('bookmarks_user_lecture_time_unique').on(table.tenantId, table.userId, table.lectureId, table.timestampSeconds),
  foreignKey({
    name: 'bookmarks_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'bookmarks_tenant_lecture_fk',
    columns: [table.tenantId, table.lectureId],
    foreignColumns: [lectures.tenantId, lectures.id],
  }),
  check('bookmarks_timestamp_non_negative_check', sql`${table.timestampSeconds} >= 0`),
  index('bookmarks_user_created_idx').on(table.tenantId, table.userId, table.createdAt),
]);
