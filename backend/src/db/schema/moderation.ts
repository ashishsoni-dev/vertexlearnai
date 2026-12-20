import { check, foreignKey, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { discussionPosts } from './discussions.js';
import { users } from './identity.js';

export const contentReportStatusEnum = pgEnum('content_report_status', [
  'pending',
  'resolved',
  'dismissed',
]);

export const contentReports = pgTable('content_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  threadId: uuid('thread_id').notNull(),
  postId: uuid('post_id').notNull(),
  reporterId: uuid('reporter_id').notNull(),
  reason: text('reason').notNull(),
  status: contentReportStatusEnum('status').notNull().default('pending'),
  reviewerId: uuid('reviewer_id'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  resolutionNote: text('resolution_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'content_reports_tenant_post_fk',
    columns: [table.tenantId, table.threadId, table.postId],
    foreignColumns: [discussionPosts.tenantId, discussionPosts.threadId, discussionPosts.id],
  }).onDelete('cascade'),
  foreignKey({
    name: 'content_reports_tenant_reporter_fk',
    columns: [table.tenantId, table.reporterId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'content_reports_tenant_reviewer_fk',
    columns: [table.tenantId, table.reviewerId],
    foreignColumns: [users.tenantId, users.id],
  }),
  check(
    'content_reports_review_state_check',
    sql`(${table.status} = 'pending' AND ${table.reviewerId} IS NULL AND ${table.reviewedAt} IS NULL)
      OR (${table.status} IN ('resolved', 'dismissed') AND ${table.reviewerId} IS NOT NULL AND ${table.reviewedAt} IS NOT NULL)`,
  ),
  index('content_reports_tenant_status_created_idx').on(table.tenantId, table.status, table.createdAt),
  index('content_reports_target_post_idx').on(table.tenantId, table.threadId, table.postId),
  index('content_reports_reporter_idx').on(table.tenantId, table.reporterId, table.createdAt),
]);
