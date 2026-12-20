import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { closePlatformQueue } from '../../src/jobs/queue.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { and, eq, inArray } from 'drizzle-orm';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import {
  announcements,
  auditLogs,
  courses,
  enrollments,
  notifications,
  refreshSessions,
  roles,
  userRoles,
  users,
} from '../../src/db/schema/index.js';
import { seedReferenceData } from '../../src/db/seed.js';
import { createApp } from '../../src/app.js';

interface TestIdentity {
  id: string;
  token: string;
}

const createdUserIds: string[] = [];
const createdSessionIds: string[] = [];
const createdCourseIds: string[] = [];

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor' | 'admin'): Promise<TestIdentity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);

  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-8 ${roleName} ${id.slice(0, 6)}`,
    email: `p28-${roleName}-${id}@example.test`,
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
  createdSessionIds.push(sessionId);

  return { id, token: await createAccessToken({ userId: id, tenantId, sessionId }) };
}

test('P2-8 announcements and persistent notifications enforce course access and per-user state', async () => {
  const tenantId = await seedReferenceData();
  const instructor = await createIdentity(tenantId, 'instructor');
  const otherInstructor = await createIdentity(tenantId, 'instructor');
  const student = await createIdentity(tenantId, 'student');
  const otherStudent = await createIdentity(tenantId, 'student');
  const admin = await createIdentity(tenantId, 'admin');

  const [course] = await db.insert(courses).values({
    tenantId,
    instructorId: instructor.id,
    title: `P2-8 Communication Course ${randomUUID()}`,
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(course);
  createdCourseIds.push(course.id);
  await db.insert(enrollments).values({ tenantId, userId: student.id, courseId: course.id });

  const [pendingCourse] = await db.insert(courses).values({
    tenantId,
    instructorId: instructor.id,
    title: `P2-8 Pending Course ${randomUUID()}`,
    status: 'pending',
  }).returning({ id: courses.id });
  assert.ok(pendingCourse);
  createdCourseIds.push(pendingCourse.id);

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
    const unauthenticated = await request(`/notifications/me`);
    assert.equal(unauthenticated.status, 401);

    const studentPublish = await request(`/courses/${course.id}/announcements`, 'POST', {
      title: 'Student cannot publish', content: 'This must be blocked.',
    }, student.token);
    assert.equal(studentPublish.status, 403);

    const wrongOwnerPublish = await request(`/courses/${course.id}/announcements`, 'POST', {
      title: 'Wrong instructor', content: 'This must be blocked.',
    }, otherInstructor.token);
    assert.equal(wrongOwnerPublish.status, 403);

    const adminPublish = await request(`/courses/${course.id}/announcements`, 'POST', {
      title: 'Admin announcement', content: 'The PRD assigns announcements to Instructors.',
    }, admin.token);
    assert.equal(adminPublish.status, 403);

    const pendingPublish = await request(`/courses/${pendingCourse.id}/announcements`, 'POST', {
      title: 'Pending course update', content: 'This course is not approved.',
    }, instructor.token);
    assert.equal(pendingPublish.status, 409);

    const invalidAnnouncement = await request(`/courses/${course.id}/announcements`, 'POST', {
      title: 'x', content: 'Invalid title.',
    }, instructor.token);
    assert.equal(invalidAnnouncement.status, 400);

    const firstAnnouncement = await request(`/courses/${course.id}/announcements`, 'POST', {
      title: 'Welcome update', content: 'The course materials have been refreshed.',
    }, instructor.token);
    assert.equal(firstAnnouncement.status, 201);
    const firstBody = await firstAnnouncement.json() as {
      announcement: { id: string; title: string };
      notified_students: number;
    };
    assert.equal(firstBody.announcement.title, 'Welcome update');
    assert.equal(firstBody.notified_students, 1);
    const announcementAudit = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.entityId, firstBody.announcement.id));
    assert.ok(announcementAudit.some((row) => row.action === 'communication.announcement.published'));

    const studentAnnouncements = await request(`/courses/${course.id}/announcements`, 'GET', undefined, student.token);
    assert.equal(studentAnnouncements.status, 200);
    const studentAnnouncementBody = await studentAnnouncements.json() as {
      announcements: Array<{ id: string; title: string; posted_by: { id: string } }>;
    };
    assert.equal(studentAnnouncementBody.announcements.length, 1);
    assert.equal(studentAnnouncementBody.announcements[0]?.posted_by.id, instructor.id);

    const nonEnrolledAnnouncements = await request(`/courses/${course.id}/announcements`, 'GET', undefined, otherStudent.token);
    assert.equal(nonEnrolledAnnouncements.status, 404);

    const adminAnnouncements = await request(`/courses/${course.id}/announcements`, 'GET', undefined, admin.token);
    assert.equal(adminAnnouncements.status, 200);

    const firstNotificationList = await request('/notifications/me?status=unread', 'GET', undefined, student.token);
    assert.equal(firstNotificationList.status, 200);
    const firstNotificationBody = await firstNotificationList.json() as {
      notifications: Array<{ id: string; title: string; is_read: boolean }>;
      unread_count: number;
    };
    assert.equal(firstNotificationBody.notifications.length, 1);
    assert.equal(firstNotificationBody.unread_count, 1);
    const firstNotificationId = firstNotificationBody.notifications[0]?.id;
    assert.ok(firstNotificationId);

    const otherStudentList = await request('/notifications/me', 'GET', undefined, otherStudent.token);
    assert.equal(otherStudentList.status, 200);
    assert.equal((await otherStudentList.json() as { notifications: unknown[] }).notifications.length, 0);

    const crossUserRead = await request(`/notifications/${firstNotificationId}/read`, 'PATCH', {}, otherStudent.token);
    assert.equal(crossUserRead.status, 404);

    const markRead = await request(`/notifications/${firstNotificationId}/read`, 'PATCH', {}, student.token);
    assert.equal(markRead.status, 200);
    assert.equal((await markRead.json() as { is_read: boolean }).is_read, true);

    const readFilter = await request('/notifications/me?status=read', 'GET', undefined, student.token);
    assert.equal(readFilter.status, 200);
    const readBody = await readFilter.json() as { notifications: Array<{ id: string }>; unread_count: number };
    assert.equal(readBody.notifications.length, 1);
    assert.equal(readBody.unread_count, 0);

    const secondAnnouncement = await request(`/courses/${course.id}/announcements`, 'POST', {
      title: 'Schedule update', content: 'The next live session is listed in the course calendar.',
    }, instructor.token);
    assert.equal(secondAnnouncement.status, 201);

    const markAll = await request('/notifications/read-all', 'POST', {}, student.token);
    assert.equal(markAll.status, 200);
    assert.equal((await markAll.json() as { updated_count: number }).updated_count, 1);

    const dismiss = await request(`/notifications/${firstNotificationId}`, 'DELETE', undefined, student.token);
    assert.equal(dismiss.status, 200);
    assert.equal((await dismiss.json() as { dismissed: boolean }).dismissed, true);
    const dismissedList = await request('/notifications/me', 'GET', undefined, student.token);
    assert.equal((await dismissedList.json() as { notifications: unknown[] }).notifications.length, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  const tenantId = (await db.select({ tenantId: courses.tenantId }).from(courses).where(inArray(courses.id, createdCourseIds)).limit(1))[0]?.tenantId;
  if (tenantId && createdCourseIds.length > 0) {
    await db.delete(announcements).where(and(eq(announcements.tenantId, tenantId), inArray(announcements.courseId, createdCourseIds)));
  }
  if (createdUserIds.length > 0) {
    const tenantRow = (await db.select({ tenantId: users.tenantId }).from(users).where(inArray(users.id, createdUserIds)).limit(1))[0];
    if (tenantRow) {
      await db.delete(auditLogs).where(and(eq(auditLogs.tenantId, tenantRow.tenantId), inArray(auditLogs.actorId, createdUserIds)));
      await db.delete(notifications).where(and(eq(notifications.tenantId, tenantRow.tenantId), inArray(notifications.userId, createdUserIds)));
      await db.delete(enrollments).where(and(eq(enrollments.tenantId, tenantRow.tenantId), inArray(enrollments.userId, createdUserIds)));
      await db.delete(refreshSessions).where(and(eq(refreshSessions.tenantId, tenantRow.tenantId), inArray(refreshSessions.userId, createdUserIds)));
      await db.delete(userRoles).where(and(eq(userRoles.tenantId, tenantRow.tenantId), inArray(userRoles.userId, createdUserIds)));
      await db.delete(courses).where(and(eq(courses.tenantId, tenantRow.tenantId), inArray(courses.id, createdCourseIds)));
      await db.delete(users).where(and(eq(users.tenantId, tenantRow.tenantId), inArray(users.id, createdUserIds)));
    }
  }
  await closePlatformQueue();
  await closeRateLimitRedisClient();
  await databasePool.end();
});
