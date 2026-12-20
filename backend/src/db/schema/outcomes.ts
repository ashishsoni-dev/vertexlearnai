import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  date,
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
import { courses } from './courses.js';

export const certificates = pgTable('certificates', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  courseId: uuid('course_id').notNull(),
  certificateObjectKey: varchar('certificate_object_key', { length: 500 }),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('certificates_user_course_unique').on(table.tenantId, table.userId, table.courseId),
  foreignKey({
    name: 'certificates_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'certificates_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  index('certificates_course_idx').on(table.tenantId, table.courseId),
]);

export const badges = pgTable('badges', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  name: varchar('name', { length: 80 }).notNull(),
  description: text('description'),
  iconObjectKey: varchar('icon_object_key', { length: 500 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('badges_tenant_name_unique').on(table.tenantId, table.name),
  unique('badges_tenant_id_unique').on(table.tenantId, table.id),
]);

export const userBadges = pgTable('user_badges', {
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  badgeId: uuid('badge_id').notNull(),
  earnedAt: timestamp('earned_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.userId, table.badgeId] }),
  foreignKey({
    name: 'user_badges_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'user_badges_tenant_badge_fk',
    columns: [table.tenantId, table.badgeId],
    foreignColumns: [badges.tenantId, badges.id],
  }),
  index('user_badges_badge_idx').on(table.tenantId, table.badgeId),
]);

export const streaks = pgTable('streaks', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  currentStreak: integer('current_streak').notNull().default(0),
  longestStreak: integer('longest_streak').notNull().default(0),
  lastActiveDate: date('last_active_date'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('streaks_tenant_user_unique').on(table.tenantId, table.userId),
  foreignKey({
    name: 'streaks_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  check('streaks_current_non_negative_check', sql`${table.currentStreak} >= 0`),
  check('streaks_longest_non_negative_check', sql`${table.longestStreak} >= 0`),
  check('streaks_longest_at_least_current_check', sql`${table.longestStreak} >= ${table.currentStreak}`),
]);

export const recommendations = pgTable('recommendations', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  recommendedCourseId: uuid('recommended_course_id').notNull(),
  reason: varchar('reason', { length: 300 }).notNull(),
  score: numeric('score', { precision: 5, scale: 2 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'recommendations_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'recommendations_tenant_course_fk',
    columns: [table.tenantId, table.recommendedCourseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  check('recommendations_score_non_negative_check', sql`${table.score} IS NULL OR ${table.score} >= 0`),
  index('recommendations_user_created_idx').on(table.tenantId, table.userId, table.createdAt),
]);
