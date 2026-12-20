import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { closeCourseCache } from '../../src/config/course-cache.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import { courseRatings, courses, enrollments, refreshSessions, roles, userRoles, users } from '../../src/db/schema/index.js';
import { createApp } from '../../src/app.js';
import { seedReferenceData } from '../../src/db/seed.js';
import { closePlatformQueue } from '../../src/jobs/queue.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { and, eq, inArray } from 'drizzle-orm';

interface TestIdentity {
  id: string;
  token: string;
}

const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
let testTenantId = '';

async function createIdentity(roleName: 'student' | 'instructor' | 'admin', label: string): Promise<TestIdentity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);

  await db.insert(users).values({
    id,
    tenantId: testTenantId,
    fullName: `GAP-05 ${label}`,
    email: `${label}-${id}@example.test`,
    passwordHash: 'integration-test-only',
  });
  await db.insert(userRoles).values({ tenantId: testTenantId, userId: id, roleId: role.id });
  createdUserIds.push(id);

  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  await db.insert(refreshSessions).values({
    id: sessionId,
    tenantId: testTenantId,
    userId: id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  const token = await createAccessToken({ userId: id, tenantId: testTenantId, sessionId });
  return { id, token };
}

test('course ratings require enrolled students, update one rating, aggregate accurately and filter the public catalogue', async () => {
  testTenantId = await seedReferenceData();
  const instructor = await createIdentity('instructor', 'instructor');
  const firstStudent = await createIdentity('student', 'first-student');
  const secondStudent = await createIdentity('student', 'second-student');
  const unEnrolledStudent = await createIdentity('student', 'not-enrolled');
  const studentInstructor = await createIdentity('student', 'student-instructor');
  const admin = await createIdentity('admin', 'admin');

  const titlePrefix = `GAP-05 Ratings ${randomUUID()}`;
  const [ratedCourse] = await db.insert(courses).values({
    tenantId: testTenantId,
    instructorId: instructor.id,
    title: `${titlePrefix} Rated`,
    category: 'Backend Development',
    difficulty: 'beginner',
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(ratedCourse);
  createdCourseIds.push(ratedCourse.id);

  const [unratedCourse] = await db.insert(courses).values({
    tenantId: testTenantId,
    instructorId: instructor.id,
    title: `${titlePrefix} Unrated`,
    category: 'Backend Development',
    difficulty: 'beginner',
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(unratedCourse);
  createdCourseIds.push(unratedCourse.id);

  const [selfOwnedCourse] = await db.insert(courses).values({
    tenantId: testTenantId,
    instructorId: studentInstructor.id,
    title: `${titlePrefix} Student-Owned`,
    category: 'Backend Development',
    difficulty: 'beginner',
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(selfOwnedCourse);
  createdCourseIds.push(selfOwnedCourse.id);

  for (const student of [firstStudent, secondStudent, instructor]) {
    const [enrollment] = await db.insert(enrollments).values({
      tenantId: testTenantId,
      userId: student.id,
      courseId: ratedCourse.id,
    }).returning({ id: enrollments.id });
    assert.ok(enrollment);
  }
  const [selfEnrollment] = await db.insert(enrollments).values({
    tenantId: testTenantId,
    userId: studentInstructor.id,
    courseId: selfOwnedCourse.id,
  }).returning({ id: enrollments.id });
  assert.ok(selfEnrollment);

  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  async function request(path: string, method = 'GET', body?: unknown, token?: string) {
    const headers = new Headers();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  try {
    const unauthenticatedRead = await request(`/courses/${ratedCourse.id}/rating/me`);
    assert.equal(unauthenticatedRead.status, 401);

    const invalidRating = await request(`/courses/${ratedCourse.id}/rating`, 'PUT', { rating: 6 }, firstStudent.token);
    assert.equal(invalidRating.status, 400);

    const instructorRating = await request(`/courses/${ratedCourse.id}/rating`, 'PUT', { rating: 5 }, instructor.token);
    assert.equal(instructorRating.status, 403);

    const adminRating = await request(`/courses/${ratedCourse.id}/rating`, 'PUT', { rating: 5 }, admin.token);
    assert.equal(adminRating.status, 403);

    const notEnrolledRating = await request(`/courses/${ratedCourse.id}/rating`, 'PUT', { rating: 5 }, unEnrolledStudent.token);
    assert.equal(notEnrolledRating.status, 403);

    const ownCourseRating = await request(`/courses/${selfOwnedCourse.id}/rating`, 'PUT', { rating: 5 }, studentInstructor.token);
    assert.equal(ownCourseRating.status, 403);

    const invalidCombinedFilter = await request(`/courses?min_rating=4.5&unrated=true`);
    assert.equal(invalidCombinedFilter.status, 400);

    const coldHighRatingFilter = await request(`/courses?q=${encodeURIComponent(titlePrefix)}&min_rating=4.5`);
    assert.equal(coldHighRatingFilter.status, 200);
    const coldBody = await coldHighRatingFilter.json() as { courses: Array<{ id: string }> };
    assert.equal(coldBody.courses.length, 0);

    const firstRatingResponse = await request(`/courses/${ratedCourse.id}/rating`, 'PUT', { rating: 4 }, firstStudent.token);
    assert.equal(firstRatingResponse.status, 200);
    const firstRatingBody = await firstRatingResponse.json() as {
      course_rating: { average_rating: number; rating_count: number };
    };
    assert.deepEqual(firstRatingBody.course_rating, { average_rating: 4, rating_count: 1 });

    const savedRating = await request(`/courses/${ratedCourse.id}/rating/me`, 'GET', undefined, firstStudent.token);
    assert.equal(savedRating.status, 200);
    const savedRatingBody = await savedRating.json() as { my_rating: { rating: number } };
    assert.equal(savedRatingBody.my_rating.rating, 4);

    const secondRatingResponse = await request(`/courses/${ratedCourse.id}/rating`, 'PUT', { rating: 5 }, secondStudent.token);
    assert.equal(secondRatingResponse.status, 200);
    const secondRatingBody = await secondRatingResponse.json() as {
      course_rating: { average_rating: number; rating_count: number };
    };
    assert.deepEqual(secondRatingBody.course_rating, { average_rating: 4.5, rating_count: 2 });

    const atLeastFourPointFiveBeforeUpdate = await request(`/courses?q=${encodeURIComponent(titlePrefix)}&min_rating=4.5`);
    assert.equal(atLeastFourPointFiveBeforeUpdate.status, 200);
    const atLeastFourPointFiveBeforeUpdateBody = await atLeastFourPointFiveBeforeUpdate.json() as {
      courses: Array<{ id: string; rating: number | null }>;
    };
    assert.deepEqual(atLeastFourPointFiveBeforeUpdateBody.courses.map((course) => course.id), [ratedCourse.id]);
    assert.equal(atLeastFourPointFiveBeforeUpdateBody.courses[0]?.rating, 4.5);

    const updatedRatingResponse = await request(`/courses/${ratedCourse.id}/rating`, 'PUT', { rating: 3 }, firstStudent.token);
    assert.equal(updatedRatingResponse.status, 200);
    const updatedRatingBody = await updatedRatingResponse.json() as {
      course_rating: { average_rating: number; rating_count: number };
    };
    assert.deepEqual(updatedRatingBody.course_rating, { average_rating: 4, rating_count: 2 });

    const ratingRows = await db.select({ id: courseRatings.id, rating: courseRatings.rating })
      .from(courseRatings)
      .where(and(
        eq(courseRatings.tenantId, testTenantId),
        eq(courseRatings.courseId, ratedCourse.id),
        eq(courseRatings.studentId, firstStudent.id),
      ));
    assert.equal(ratingRows.length, 1);
    assert.equal(ratingRows[0]?.rating, 3);

    const unratedFilter = await request(`/courses?q=${encodeURIComponent(titlePrefix)}&unrated=true`);
    assert.equal(unratedFilter.status, 200);
    const unratedBody = await unratedFilter.json() as { courses: Array<{ id: string; rating: number | null; rating_count: number }> };
    assert.deepEqual(unratedBody.courses.map((course) => course.id).sort(), [selfOwnedCourse.id, unratedCourse.id].sort());
    assert.ok(unratedBody.courses.every((course) => course.rating === null && course.rating_count === 0));

    const atLeastFourFilter = await request(`/courses?q=${encodeURIComponent(titlePrefix)}&min_rating=4.0`);
    assert.equal(atLeastFourFilter.status, 200);
    const atLeastFourBody = await atLeastFourFilter.json() as { courses: Array<{ id: string; rating: number | null; rating_count: number }> };
    assert.deepEqual(atLeastFourBody.courses.map((course) => course.id), [ratedCourse.id]);
    assert.equal(atLeastFourBody.courses[0]?.rating, 4);
    assert.equal(atLeastFourBody.courses[0]?.rating_count, 2);

    const atLeastFourPointFiveFilter = await request(`/courses?q=${encodeURIComponent(titlePrefix)}&min_rating=4.5`);
    assert.equal(atLeastFourPointFiveFilter.status, 200);
    const atLeastFourPointFiveBody = await atLeastFourPointFiveFilter.json() as { courses: Array<{ id: string }> };
    assert.equal(atLeastFourPointFiveBody.courses.length, 0);

    const detailResponse = await request(`/courses/${ratedCourse.id}`);
    assert.equal(detailResponse.status, 200);
    const detailBody = await detailResponse.json() as { course: { rating: number; rating_count: number } };
    assert.equal(detailBody.course.rating, 4);
    assert.equal(detailBody.course.rating_count, 2);

    const unratedDetailResponse = await request(`/courses/${unratedCourse.id}`);
    assert.equal(unratedDetailResponse.status, 200);
    const unratedDetailBody = await unratedDetailResponse.json() as { course: { rating: number | null; rating_count: number } };
    assert.equal(unratedDetailBody.course.rating, null);
    assert.equal(unratedDetailBody.course.rating_count, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  if (testTenantId) {
    if (createdCourseIds.length > 0) {
      await db.delete(courseRatings).where(and(eq(courseRatings.tenantId, testTenantId), inArray(courseRatings.courseId, createdCourseIds)));
      await db.delete(enrollments).where(and(eq(enrollments.tenantId, testTenantId), inArray(enrollments.courseId, createdCourseIds)));
      await db.delete(courses).where(and(eq(courses.tenantId, testTenantId), inArray(courses.id, createdCourseIds)));
    }
    if (createdUserIds.length > 0) {
      await db.delete(refreshSessions).where(and(eq(refreshSessions.tenantId, testTenantId), inArray(refreshSessions.userId, createdUserIds)));
      await db.delete(userRoles).where(and(eq(userRoles.tenantId, testTenantId), inArray(userRoles.userId, createdUserIds)));
      await db.delete(users).where(and(eq(users.tenantId, testTenantId), inArray(users.id, createdUserIds)));
    }
  }
  await closeCourseCache();
  await closePlatformQueue();
  await closeRateLimitRedisClient();
  await databasePool.end();
});
