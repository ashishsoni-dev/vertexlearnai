import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { and, eq, inArray } from 'drizzle-orm';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import {
  auditLogs,
  courses,
  discussionPosts,
  discussionThreads,
  enrollments,
  refreshSessions,
  roles,
  userRoles,
  users,
} from '../../src/db/schema/index.js';
import { seedReferenceData } from '../../src/db/seed.js';
import { createApp } from '../../src/app.js';
import { closePlatformQueue } from '../../src/jobs/queue.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';

interface TestIdentity {
  id: string;
  token: string;
}

const createdUserIds: string[] = [];
const createdSessionIds: string[] = [];
const createdCourseIds: string[] = [];
const createdThreadIds: string[] = [];
const createdPostIds: string[] = [];

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor' | 'admin'): Promise<TestIdentity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);
  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-8 ${roleName} ${id.slice(0, 6)}`,
    email: `p28-discussion-${roleName}-${id}@example.test`,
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

test('P2-8 threaded discussions enforce enrollment, course ownership, tenant and same-thread reply boundaries', async () => {
  const tenantId = await seedReferenceData();
  const instructor = await createIdentity(tenantId, 'instructor');
  const otherInstructor = await createIdentity(tenantId, 'instructor');
  const student = await createIdentity(tenantId, 'student');
  const otherStudent = await createIdentity(tenantId, 'student');
  const admin = await createIdentity(tenantId, 'admin');

  const [course] = await db.insert(courses).values({
    tenantId, instructorId: instructor.id, title: `Discussion Course ${randomUUID()}`, status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(course);
  createdCourseIds.push(course.id);
  const [otherCourse] = await db.insert(courses).values({
    tenantId, instructorId: instructor.id, title: `Other Discussion Course ${randomUUID()}`, status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(otherCourse);
  createdCourseIds.push(otherCourse.id);
  await db.insert(enrollments).values([
    { tenantId, userId: student.id, courseId: course.id },
    { tenantId, userId: otherStudent.id, courseId: course.id },
    { tenantId, userId: student.id, courseId: otherCourse.id },
  ]);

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
    return fetch(`${baseUrl}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }

  try {
    assert.equal((await request(`/courses/${course.id}/discussions`)).status, 401);

    const adminCanRead = await request(`/courses/${course.id}/discussions`, 'GET', undefined, admin.token);
    assert.equal(adminCanRead.status, 200);
    const adminCannotPost = await request(`/courses/${course.id}/discussions`, 'POST', {
      title: 'Admin post', content: 'Admin moderation is a separate PRD gap.',
    }, admin.token);
    assert.equal(adminCannotPost.status, 403);

    const wrongInstructor = await request(`/courses/${course.id}/discussions`, 'POST', {
      title: 'Wrong owner topic', content: 'This must be rejected.',
    }, otherInstructor.token);
    assert.equal(wrongInstructor.status, 403);

    const notEnrolledStudent = await request(`/courses/${course.id}/discussions`, 'GET', undefined, (await createIdentity(tenantId, 'student')).token);
    assert.equal(notEnrolledStudent.status, 404);

    const invalidThread = await request(`/courses/${course.id}/discussions`, 'POST', {
      title: 'x', content: 'Too short a title.',
    }, student.token);
    assert.equal(invalidThread.status, 400);

    const created = await request(`/courses/${course.id}/discussions`, 'POST', {
      title: 'How should I approach recursion?', content: 'I understand loops, but recursive calls are confusing me.',
    }, student.token);
    assert.equal(created.status, 201);
    const createdBody = await created.json() as {
      thread: { id: string; title: string };
      initial_post: { id: string; parent_post_id: string | null };
    };
    assert.equal(createdBody.thread.title, 'How should I approach recursion?');
    assert.equal(createdBody.initial_post.parent_post_id, null);
    createdThreadIds.push(createdBody.thread.id);
    createdPostIds.push(createdBody.initial_post.id);

    const secondThreadResponse = await request(`/courses/${course.id}/discussions`, 'POST', {
      title: 'Another question', content: 'This is another root post.',
    }, otherStudent.token);
    assert.equal(secondThreadResponse.status, 201);
    const secondThreadBody = await secondThreadResponse.json() as { thread: { id: string }; initial_post: { id: string } };
    createdThreadIds.push(secondThreadBody.thread.id);
    createdPostIds.push(secondThreadBody.initial_post.id);

    const crossThreadParent = await request(`/courses/${course.id}/discussions/${createdBody.thread.id}/posts`, 'POST', {
      content: 'This parent belongs to a different thread.', parent_post_id: secondThreadBody.initial_post.id,
    }, student.token);
    assert.equal(crossThreadParent.status, 404);

    const reply = await request(`/courses/${course.id}/discussions/${createdBody.thread.id}/posts`, 'POST', {
      content: 'Start with a base case, then reduce the input.', parent_post_id: createdBody.initial_post.id,
    }, otherStudent.token);
    assert.equal(reply.status, 201);
    const replyBody = await reply.json() as { post: { id: string; parent_post_id: string } };
    assert.equal(replyBody.post.parent_post_id, createdBody.initial_post.id);
    createdPostIds.push(replyBody.post.id);

    const nestedReply = await request(`/courses/${course.id}/discussions/${createdBody.thread.id}/posts`, 'POST', {
      content: 'That makes sense. Thank you!', parent_post_id: replyBody.post.id,
    }, student.token);
    assert.equal(nestedReply.status, 201);
    const nestedReplyBody = await nestedReply.json() as { post: { id: string; parent_post_id: string } };
    assert.equal(nestedReplyBody.post.parent_post_id, replyBody.post.id);
    createdPostIds.push(nestedReplyBody.post.id);

    const list = await request(`/courses/${course.id}/discussions?page=1&limit=20`, 'GET', undefined, student.token);
    assert.equal(list.status, 200);
    const listBody = await list.json() as { threads: Array<{ id: string; post_count: number }> };
    assert.equal(listBody.threads.length, 2);
    assert.ok(listBody.threads.some((item) => item.id === createdBody.thread.id && item.post_count === 3));

    const detail = await request(`/courses/${course.id}/discussions/${createdBody.thread.id}`, 'GET', undefined, student.token);
    assert.equal(detail.status, 200);
    const detailBody = await detail.json() as { posts: Array<{ id: string; parent_post_id: string | null }> };
    assert.equal(detailBody.posts.length, 3);
    assert.equal(detailBody.posts[0]?.parent_post_id, null);
    assert.equal(detailBody.posts[2]?.parent_post_id, replyBody.post.id);

    const wrongCourse = await request(`/courses/${otherCourse.id}/discussions/${createdBody.thread.id}`, 'GET', undefined, student.token);
    assert.equal(wrongCourse.status, 404);

    const auditEvents = await db.select({ action: auditLogs.action }).from(auditLogs).where(and(
      eq(auditLogs.tenantId, tenantId),
      inArray(auditLogs.entityId, createdThreadIds.concat(createdPostIds)),
    ));
    assert.ok(auditEvents.some((row) => row.action === 'discussion.thread.created'));
    assert.ok(auditEvents.some((row) => row.action === 'discussion.post.created'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  if (createdThreadIds.length > 0) {
    const tenantId = (await db.select({ tenantId: discussionThreads.tenantId }).from(discussionThreads)
      .where(inArray(discussionThreads.id, createdThreadIds)).limit(1))[0]?.tenantId;
    if (tenantId) {
      await db.delete(discussionPosts).where(and(eq(discussionPosts.tenantId, tenantId), inArray(discussionPosts.threadId, createdThreadIds)));
      await db.delete(discussionThreads).where(and(eq(discussionThreads.tenantId, tenantId), inArray(discussionThreads.id, createdThreadIds)));
    }
  }
  if (createdUserIds.length > 0) {
    const tenantId = (await db.select({ tenantId: users.tenantId }).from(users).where(inArray(users.id, createdUserIds)).limit(1))[0]?.tenantId;
    if (tenantId) {
      await db.delete(auditLogs).where(and(eq(auditLogs.tenantId, tenantId), inArray(auditLogs.actorId, createdUserIds)));
      await db.delete(enrollments).where(and(eq(enrollments.tenantId, tenantId), inArray(enrollments.userId, createdUserIds)));
      await db.delete(refreshSessions).where(and(eq(refreshSessions.tenantId, tenantId), inArray(refreshSessions.userId, createdUserIds)));
      await db.delete(userRoles).where(and(eq(userRoles.tenantId, tenantId), inArray(userRoles.userId, createdUserIds)));
      await db.delete(courses).where(and(eq(courses.tenantId, tenantId), inArray(courses.id, createdCourseIds)));
      await db.delete(users).where(and(eq(users.tenantId, tenantId), inArray(users.id, createdUserIds)));
    }
  }
  await closePlatformQueue();
  await closeRateLimitRedisClient();
  await databasePool.end();
});
