import {
  check,
  foreignKey,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { enrollments } from './learning.js';

/** One current star rating per enrolled student and course. */
export const courseRatings = pgTable('course_ratings', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  courseId: uuid('course_id').notNull(),
  studentId: uuid('student_id').notNull(),
  rating: integer('rating').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('course_ratings_tenant_course_student_unique').on(table.tenantId, table.courseId, table.studentId),
  foreignKey({
    name: 'course_ratings_enrollment_fk',
    columns: [table.tenantId, table.studentId, table.courseId],
    foreignColumns: [enrollments.tenantId, enrollments.userId, enrollments.courseId],
  }).onDelete('cascade'),
  check('course_ratings_rating_range_check', sql`${table.rating} BETWEEN 1 AND 5`),
]);
