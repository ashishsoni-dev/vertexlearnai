import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { and, eq, inArray } from 'drizzle-orm';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import {
  bookmarks,
  certificates,
  courses,
  enrollments,
  lectureProgress,
  lectures,
  modules,
  notes,
  refreshSessions,
  roles,
  streaks,
  tenants,
  userBadges,
  userRoles,
  users,
} from '../../src/db/schema/index.js';
import { seedReferenceData } from '../../src/db/seed.js';
import { createApp } from '../../src/app.js';

interface TestIdentity {
  id: string;
  tenantId: string;
  token: string;
}

const createdTenantIds: string[] = [];
const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
const createdModuleIds: string[] = [];
const createdLectureIds: string[] = [];

async function createTenant(): Promise<string> {
  const id = randomUUID();
  await db.insert(tenants).values({ id, name: `P2-5 tenant ${id}`, slug: `p25-${id}` });
  createdTenantIds.push(id);
  return id;
}

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor' | 'admin'): Promise<TestIdentity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);

  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-5 ${roleName}`,
    email: `${id}@example.test`,
    passwordHash: 'integration-test-only',
  });
  await db.insert(userRoles).values({ tenantId, userId: id, roleId: role.id });
  createdUserIds.push(id);

  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  await db.insert(refreshSessions).values({
    id: sessionId,
    tenantId,
    userId: id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  return {
    id,
    tenantId,
    token: await createAccessToken({ userId: id, tenantId, sessionId }),
  };
}

async function createCourse(tenantId: string, instructorId: string, title: string, price: string, status: 'approved' | 'pending') {
  const [course] = await db.insert(courses).values({
    tenantId,
    instructorId,
    title,
    price,
    status,
  }).returning({ id: courses.id });
  assert.ok(course);
  createdCourseIds.push(course.id);
  return course.id;
}

async function createLecture(tenantId: string, courseId: string, durationSeconds: number) {
  const [module] = await db.insert(modules).values({
    tenantId,
    courseId,
    title: 'Learning module',
    orderIndex: 0,
  }).returning({ id: modules.id });
  assert.ok(module);
  createdModuleIds.push(module.id);

  const [lecture] = await db.insert(lectures).values({
    tenantId,
    moduleId: module.id,
    title: 'Learning lecture',
    durationSeconds,
    orderIndex: 0,
  }).returning({ id: lectures.id });
  assert.ok(lecture);
  createdLectureIds.push(lecture.id);
  return lecture.id;
}

test('Student enrollment, progress resume, notes and bookmarks enforce ownership and duration rules', async () => {
  const tenantId = await seedReferenceData();
  const instructor = await createIdentity(tenantId, 'instructor');
  const student = await createIdentity(tenantId, 'student');
  const otherStudent = await createIdentity(tenantId, 'student');
  const pendingCourseId = await createCourse(tenantId, instructor.id, `Pending ${randomUUID()}`, '0', 'pending');
  const paidCourseId = await createCourse(tenantId, instructor.id, `Paid ${randomUUID()}`, '25.00', 'approved');
  const freeCourseId = await createCourse(tenantId, instructor.id, `Free ${randomUUID()}`, '0', 'approved');
  const lectureId = await createLecture(tenantId, freeCourseId, 300);
  const otherTenantId = await createTenant();
  const otherTenantStudent = await createIdentity(otherTenantId, 'student');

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
    const instructorEnroll = await request(`/courses/${freeCourseId}/enroll`, 'POST', {}, instructor.token);
    assert.equal(instructorEnroll.status, 403);

    const pendingEnroll = await request(`/courses/${pendingCourseId}/enroll`, 'POST', {}, student.token);
    assert.equal(pendingEnroll.status, 404);

    const paidEnroll = await request(`/courses/${paidCourseId}/enroll`, 'POST', {}, student.token);
    assert.equal(paidEnroll.status, 409);
    assert.equal((await paidEnroll.json() as { error: { code: string } }).error.code, 'PAYMENT_REQUIRED');

    const firstEnroll = await request(`/courses/${freeCourseId}/enroll`, 'POST', {}, student.token);
    assert.equal(firstEnroll.status, 201);
    const firstEnrollBody = await firstEnroll.json() as { enrollment: { id: string }; created: boolean };
    assert.equal(firstEnrollBody.created, true);

    const duplicateEnroll = await request(`/courses/${freeCourseId}/enroll`, 'POST', {}, student.token);
    assert.equal(duplicateEnroll.status, 200);
    const duplicateEnrollBody = await duplicateEnroll.json() as { enrollment: { id: string }; created: boolean };
    assert.equal(duplicateEnrollBody.created, false);
    assert.equal(duplicateEnrollBody.enrollment.id, firstEnrollBody.enrollment.id);

    const initialEnrollments = await request('/enrollments/me', 'GET', undefined, student.token);
    assert.equal(initialEnrollments.status, 200);
    const initialBody = await initialEnrollments.json() as {
      enrollments: Array<{ id: string; progress: { percent: number; total_lectures: number } }>;
    };
    assert.equal(initialBody.enrollments.length, 1);
    assert.equal(initialBody.enrollments[0]?.progress.percent, 0);
    assert.equal(initialBody.enrollments[0]?.progress.total_lectures, 1);

    const savePosition = await request(`/lectures/${lectureId}/progress`, 'POST', { watched_seconds: 120 }, student.token);
    assert.equal(savePosition.status, 200);
    const savedPosition = await savePosition.json() as { progress: { watched_seconds: number; completed: boolean } };
    assert.equal(savedPosition.progress.watched_seconds, 120);
    assert.equal(savedPosition.progress.completed, false);

    const completeLecture = await request(`/lectures/${lectureId}/progress`, 'POST', { completed: true }, student.token);
    assert.equal(completeLecture.status, 200);
    const completeBody = await completeLecture.json() as { progress: { watched_seconds: number; completed: boolean } };
    assert.equal(completeBody.progress.watched_seconds, 120);
    assert.equal(completeBody.progress.completed, true);

    const resumeList = await request('/enrollments/me', 'GET', undefined, student.token);
    const resumeBody = await resumeList.json() as {
      enrollments: Array<{
        progress: { percent: number; completed_lectures: number };
        lecture_progress: Array<{ lecture_id: string; watched_seconds: number; completed: boolean }>;
      }>;
    };
    assert.equal(resumeBody.enrollments[0]?.progress.percent, 100);
    assert.equal(resumeBody.enrollments[0]?.progress.completed_lectures, 1);
    assert.equal(resumeBody.enrollments[0]?.lecture_progress[0]?.watched_seconds, 120);
    assert.equal(resumeBody.enrollments[0]?.lecture_progress[0]?.completed, true);

    const tooFar = await request(`/lectures/${lectureId}/progress`, 'POST', { watched_seconds: 301 }, student.token);
    assert.equal(tooFar.status, 400);
    const negativeProgress = await request(`/lectures/${lectureId}/progress`, 'POST', { watched_seconds: -1 }, student.token);
    assert.equal(negativeProgress.status, 400);
    const clientCoursePercentage = await request(`/lectures/${lectureId}/progress`, 'POST', { progress_percent: 100 }, student.token);
    assert.equal(clientCoursePercentage.status, 400);

    const otherStudentProgress = await request(`/lectures/${lectureId}/progress`, 'POST', { watched_seconds: 30 }, otherStudent.token);
    assert.equal(otherStudentProgress.status, 404);
    const crossTenantProgress = await request(`/lectures/${lectureId}/progress`, 'POST', { watched_seconds: 30 }, otherTenantStudent.token);
    assert.equal(crossTenantProgress.status, 404);

    const createNote = await request(`/lectures/${lectureId}/notes`, 'POST', {
      timestamp_seconds: 90,
      content: 'Remember this definition.',
    }, student.token);
    assert.equal(createNote.status, 201);

    const invalidNoteTime = await request(`/lectures/${lectureId}/notes`, 'POST', {
      timestamp_seconds: 301,
      content: 'Outside lecture duration.',
    }, student.token);
    assert.equal(invalidNoteTime.status, 400);

    const lectureNotes = await request(`/lectures/${lectureId}/notes`, 'GET', undefined, student.token);
    const lectureNotesBody = await lectureNotes.json() as { notes: Array<{ content: string }> };
    assert.equal(lectureNotesBody.notes.length, 1);
    assert.equal(lectureNotesBody.notes[0]?.content, 'Remember this definition.');

    const learningCenterNotes = await request('/notes/me', 'GET', undefined, student.token);
    const learningCenterNotesBody = await learningCenterNotes.json() as { notes: Array<{ lecture_id: string }> };
    assert.equal(learningCenterNotesBody.notes.length, 1);
    assert.equal(learningCenterNotesBody.notes[0]?.lecture_id, lectureId);

    const otherStudentNotes = await request('/notes/me', 'GET', undefined, otherStudent.token);
    assert.equal((await otherStudentNotes.json() as { notes: unknown[] }).notes.length, 0);
    const otherStudentCreateNote = await request(`/lectures/${lectureId}/notes`, 'POST', {
      timestamp_seconds: 20,
      content: 'Should not be saved.',
    }, otherStudent.token);
    assert.equal(otherStudentCreateNote.status, 404);

    const createBookmark = await request(`/lectures/${lectureId}/bookmarks`, 'POST', { timestamp_seconds: 150 }, student.token);
    assert.equal(createBookmark.status, 201);
    const firstBookmark = await createBookmark.json() as { bookmark: { id: string }; created: boolean };
    assert.equal(firstBookmark.created, true);

    const duplicateBookmark = await request(`/lectures/${lectureId}/bookmarks`, 'POST', { timestamp_seconds: 150 }, student.token);
    assert.equal(duplicateBookmark.status, 200);
    const duplicateBookmarkBody = await duplicateBookmark.json() as { bookmark: { id: string }; created: boolean };
    assert.equal(duplicateBookmarkBody.created, false);
    assert.equal(duplicateBookmarkBody.bookmark.id, firstBookmark.bookmark.id);

    const invalidBookmarkTime = await request(`/lectures/${lectureId}/bookmarks`, 'POST', { timestamp_seconds: 301 }, student.token);
    assert.equal(invalidBookmarkTime.status, 400);

    const lectureBookmarks = await request(`/lectures/${lectureId}/bookmarks`, 'GET', undefined, student.token);
    assert.equal((await lectureBookmarks.json() as { bookmarks: unknown[] }).bookmarks.length, 1);
    const learningCenterBookmarks = await request('/bookmarks/me', 'GET', undefined, student.token);
    const learningCenterBookmarksBody = await learningCenterBookmarks.json() as { bookmarks: Array<{ timestamp_seconds: number }> };
    assert.equal(learningCenterBookmarksBody.bookmarks.length, 1);
    assert.equal(learningCenterBookmarksBody.bookmarks[0]?.timestamp_seconds, 150);

    const otherStudentBookmarks = await request('/bookmarks/me', 'GET', undefined, otherStudent.token);
    assert.equal((await otherStudentBookmarks.json() as { bookmarks: unknown[] }).bookmarks.length, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  try {
    const defaultTenantId = (await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, env.DEFAULT_TENANT_SLUG)).limit(1))[0]?.id;
    const tenantIds = [...createdTenantIds, ...(defaultTenantId ? [defaultTenantId] : [])];

    if (createdUserIds.length > 0) {
      for (const tenantId of tenantIds) {
        await db.delete(notes).where(and(eq(notes.tenantId, tenantId), inArray(notes.userId, createdUserIds)));
        await db.delete(bookmarks).where(and(eq(bookmarks.tenantId, tenantId), inArray(bookmarks.userId, createdUserIds)));
        await db.delete(streaks).where(and(eq(streaks.tenantId, tenantId), inArray(streaks.userId, createdUserIds)));
        await db.delete(userBadges).where(and(eq(userBadges.tenantId, tenantId), inArray(userBadges.userId, createdUserIds)));
        await db.delete(refreshSessions).where(and(eq(refreshSessions.tenantId, tenantId), inArray(refreshSessions.userId, createdUserIds)));
        await db.delete(userRoles).where(and(eq(userRoles.tenantId, tenantId), inArray(userRoles.userId, createdUserIds)));
      }
    }

    if (createdLectureIds.length > 0) {
      for (const tenantId of tenantIds) {
        await db.delete(lectureProgress).where(and(eq(lectureProgress.tenantId, tenantId), inArray(lectureProgress.lectureId, createdLectureIds)));
      }
    }
    if (createdCourseIds.length > 0) {
      for (const tenantId of tenantIds) {
        // Completing the final lecture can issue a certificate; remove that dependent row before its course.
        await db.delete(certificates).where(and(
          eq(certificates.tenantId, tenantId),
          inArray(certificates.courseId, createdCourseIds),
        ));
        await db.delete(enrollments).where(and(eq(enrollments.tenantId, tenantId), inArray(enrollments.courseId, createdCourseIds)));
      }
    }
    if (createdLectureIds.length > 0) {
      for (const tenantId of tenantIds) await db.delete(lectures).where(and(eq(lectures.tenantId, tenantId), inArray(lectures.id, createdLectureIds)));
    }
    if (createdModuleIds.length > 0) {
      for (const tenantId of tenantIds) await db.delete(modules).where(and(eq(modules.tenantId, tenantId), inArray(modules.id, createdModuleIds)));
    }
    if (createdCourseIds.length > 0) {
      for (const tenantId of tenantIds) await db.delete(courses).where(and(eq(courses.tenantId, tenantId), inArray(courses.id, createdCourseIds)));
    }
    if (createdUserIds.length > 0) {
      for (const tenantId of tenantIds) await db.delete(users).where(and(eq(users.tenantId, tenantId), inArray(users.id, createdUserIds)));
    }
    for (const tenantId of createdTenantIds) await db.delete(tenants).where(eq(tenants.id, tenantId));
  } finally {
    // Always release shared clients so a cleanup assertion cannot leave the test runner hanging.
    await closeRateLimitRedisClient();
    await databasePool.end();
  }
});
