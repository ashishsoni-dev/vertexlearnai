import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  numeric,
  pgEnum,
  pgTable,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { tenants } from './tenants.js';
import { users } from './identity.js';

export const paymentStatusEnum = pgEnum('payment_status', ['success', 'failed', 'refunded']);

/**
 * This table is reserved for records verified by a future separately approved
 * provider integration. The table itself cannot prove provider authenticity.
 * There is deliberately no client-facing write route or payment-processing flow.
 */
export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  userId: uuid('user_id').notNull(),
  courseId: uuid('course_id').notNull(),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  status: paymentStatusEnum('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('payments_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'payments_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }),
  foreignKey({
    name: 'payments_tenant_course_fk',
    columns: [table.tenantId, table.courseId],
    foreignColumns: [courses.tenantId, courses.id],
  }),
  check('payments_amount_positive_check', sql`${table.amount} > 0`),
  index('payments_tenant_status_created_idx').on(table.tenantId, table.status, table.createdAt),
  index('payments_tenant_course_idx').on(table.tenantId, table.courseId),
  index('payments_tenant_user_idx').on(table.tenantId, table.userId),
]);
