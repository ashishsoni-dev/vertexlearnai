import { foreignKey, index, pgTable, timestamp, uuid, varchar, text, boolean } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { users } from './identity.js';

export const announcements = pgTable('announcements', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  courseId: uuid('course_id').notNull(),
  postedBy: uuid('posted_by').notNull(),
  title: varchar('title', { length: 180 }).notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'announcements_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  foreignKey({
    name: 'announcements_tenant_author_fk',
    columns: [table.tenantId, table.postedBy],
    foreignColumns: [users.tenantId, users.id],
  }),
  index('announcements_course_created_idx').on(table.tenantId, table.courseId, table.createdAt),
]);

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  title: varchar('title', { length: 150 }).notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  readAt: timestamp('read_at', { withTimezone: true }),
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'notifications_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  index('notifications_user_state_created_idx').on(table.tenantId, table.userId, table.isRead, table.createdAt),
]);
