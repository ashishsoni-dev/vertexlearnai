import { boolean, check, foreignKey, index, pgTable, timestamp, unique, uuid, varchar, text } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { courses } from './courses.js';
import { users } from './identity.js';

export const discussionThreads = pgTable('discussion_threads', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  courseId: uuid('course_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('discussion_threads_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'discussion_threads_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  foreignKey({
    name: 'discussion_threads_tenant_creator_fk',
    columns: [table.tenantId, table.createdBy],
    foreignColumns: [users.tenantId, users.id],
  }),
  index('discussion_threads_course_created_idx').on(table.tenantId, table.courseId, table.createdAt),
]);

export const discussionPosts = pgTable('discussion_posts', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  threadId: uuid('thread_id').notNull(),
  userId: uuid('user_id').notNull(),
  parentPostId: uuid('parent_post_id'),
  content: text('content').notNull(),
  isFlagged: boolean('is_flagged').notNull().default(false),
  isHidden: boolean('is_hidden').notNull().default(false),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  hiddenBy: uuid('hidden_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('discussion_posts_tenant_thread_id_unique').on(table.tenantId, table.threadId, table.id),
  foreignKey({
    name: 'discussion_posts_tenant_thread_fk',
    columns: [table.tenantId, table.threadId],
    foreignColumns: [discussionThreads.tenantId, discussionThreads.id],
  }).onDelete('cascade'),
  foreignKey({
    name: 'discussion_posts_tenant_author_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'discussion_posts_tenant_hidden_by_fk',
    columns: [table.tenantId, table.hiddenBy],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'discussion_posts_parent_same_thread_fk',
    columns: [table.tenantId, table.threadId, table.parentPostId],
    foreignColumns: [table.tenantId, table.threadId, table.id],
  }),
  index('discussion_posts_thread_created_idx').on(table.tenantId, table.threadId, table.createdAt, table.id),
  check(
    'discussion_posts_hidden_state_check',
    sql`(${table.isHidden} = false AND ${table.hiddenAt} IS NULL AND ${table.hiddenBy} IS NULL)
      OR (${table.isHidden} = true AND ${table.hiddenAt} IS NOT NULL AND ${table.hiddenBy} IS NOT NULL)`,
  ),
  index('discussion_posts_parent_idx').on(table.tenantId, table.threadId, table.parentPostId),
  index('discussion_posts_hidden_idx').on(table.tenantId, table.isHidden),
]);
