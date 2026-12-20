import { and, count, eq, sql } from 'drizzle-orm';
import { invalidateCourseCache } from '../config/course-cache.js';
import { db } from '../db/client.js';
import { courseRatings, courses, enrollments } from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';

function notFound(): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested course was not found.');
}

function ratingNotAllowed(message: string): AppError {
  return new AppError(403, 'COURSE_RATING_NOT_ALLOWED', message);
}

async function assertEligibleStudent(tenantId: string, studentId: string, courseId: string): Promise<void> {
  const [course] = await db
    .select({ id: courses.id, instructorId: courses.instructorId, status: courses.status })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.tenantId, tenantId)))
    .limit(1);

  if (!course || course.status !== 'approved') throw notFound();
  if (course.instructorId === studentId) {
    throw ratingNotAllowed('Course instructors cannot rate their own course.');
  }

  const [enrollment] = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(
      eq(enrollments.tenantId, tenantId),
      eq(enrollments.userId, studentId),
      eq(enrollments.courseId, courseId),
    ))
    .limit(1);

  if (!enrollment) {
    throw ratingNotAllowed('You must be enrolled in this course before rating it.');
  }
}

export async function getCourseRatingSummary(tenantId: string, courseId: string) {
  const [summary] = await db
    .select({
      averageRating: sql<number | null>`round(avg(${courseRatings.rating})::numeric, 1)::double precision`,
      ratingCount: count(courseRatings.id),
    })
    .from(courseRatings)
    .where(and(eq(courseRatings.tenantId, tenantId), eq(courseRatings.courseId, courseId)));

  return {
    rating: summary?.averageRating ?? null,
    rating_count: summary?.ratingCount ?? 0,
  };
}

export async function getMyCourseRating(tenantId: string, studentId: string, courseId: string) {
  await assertEligibleStudent(tenantId, studentId, courseId);

  const [record] = await db
    .select({ rating: courseRatings.rating, createdAt: courseRatings.createdAt, updatedAt: courseRatings.updatedAt })
    .from(courseRatings)
    .where(and(
      eq(courseRatings.tenantId, tenantId),
      eq(courseRatings.courseId, courseId),
      eq(courseRatings.studentId, studentId),
    ))
    .limit(1);

  return {
    my_rating: record
      ? {
        rating: record.rating,
        created_at: record.createdAt.toISOString(),
        updated_at: record.updatedAt.toISOString(),
      }
      : null,
  };
}

export async function upsertCourseRating(tenantId: string, studentId: string, courseId: string, rating: number) {
  await assertEligibleStudent(tenantId, studentId, courseId);
  const now = new Date();

  const [record] = await db
    .insert(courseRatings)
    .values({ tenantId, courseId, studentId, rating, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [courseRatings.tenantId, courseRatings.courseId, courseRatings.studentId],
      set: { rating, updatedAt: now },
    })
    .returning({ rating: courseRatings.rating, createdAt: courseRatings.createdAt, updatedAt: courseRatings.updatedAt });

  if (!record) throw new AppError(500, 'COURSE_RATING_SAVE_FAILED', 'The course rating could not be saved.');

  await invalidateCourseCache(tenantId);
  const summary = await getCourseRatingSummary(tenantId, courseId);

  return {
    rating: {
      value: record.rating,
      created_at: record.createdAt.toISOString(),
      updated_at: record.updatedAt.toISOString(),
    },
    course_rating: {
      average_rating: summary.rating,
      rating_count: summary.rating_count,
    },
  };
}
