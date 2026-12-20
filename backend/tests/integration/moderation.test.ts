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
  contentReports,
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
const createdReportIds: string[] = [];

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor' | 'admin'): Promise<TestIdentity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);
  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-8 ${roleName} ${id.slice(0, 6)}`,
    email: `p28-moderation-${roleName}-${id}@example.test`,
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

test('P2-8 report moderation enforces reporter access, instructor ownership, Admin scope and soft hiding', async () => {
  const tenantId = await seedReferenceData();
  const instructorA = await createIdentity(tenantId, 'instructor');
  const instructorB = await createIdentity(tenantId, 'instructor');
  const studentA = await createIdentity(tenantId, 'student');
  const studentB = await createIdentity(tenantId, 'student');
  const outsider = await createIdentity(tenantId, 'student');
  const admin = await createIdentity(tenantId, 'admin');

  const [courseA] = await db.insert(courses).values({
    tenantId, instructorId: instructorA.id, title: `Moderation Course A ${randomUUID()}`, status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(courseA);
  createdCourseIds.push(courseA.id);
  const [courseB] = await db.insert(courses).values({
    tenantId, instructorId: instructorB.id, title: `Moderation Course B ${randomUUID()}`, status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(courseB);
  createdCourseIds.push(courseB.id);
  await db.insert(enrollments).values([
    { tenantId, userId: studentA.id, courseId: courseA.id },
    { tenantId, userId: studentB.id, courseId: courseB.id },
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

  async function createThread(courseId: string, token: string) {
    const response = await request(`/courses/${courseId}/discussions`, 'POST', {
      title: `Moderation thread ${randomUUID()}`,
      content: `A post for moderation testing ${randomUUID()}`,
    }, token);
    assert.equal(response.status, 201);
    const body = await response.json() as { thread: { id: string }; initial_post: { id: string } };
    createdThreadIds.push(body.thread.id);
    return { threadId: body.thread.id, postId: body.initial_post.id };
  }

  try {
    const postA = await createThread(courseA.id, studentA.token);
    const postB = await createThread(courseB.id, studentB.token);

    const invalidReason = await request(
      `/courses/${courseA.id}/discussions/${postA.threadId}/posts/${postA.postId}/reports`,
      'POST', { reason: '   ' }, studentA.token,
    );
    assert.equal(invalidReason.status, 400);

    const reportAResponse = await request(
      `/courses/${courseA.id}/discussions/${postA.threadId}/posts/${postA.postId}/reports`,
      'POST', { reason: 'This post includes content that should be reviewed.' }, studentA.token,
    );
    assert.equal(reportAResponse.status, 201);
    const reportABody = await reportAResponse.json() as { report: { id: string; status: string } };
    assert.equal(reportABody.report.status, 'pending');
    createdReportIds.push(reportABody.report.id);

    const instructorCannotReportOtherCourse = await request(
      `/courses/${courseA.id}/discussions/${postA.threadId}/posts/${postA.postId}/reports`,
      'POST', { reason: 'This instructor does not own the course.' }, instructorB.token,
    );
    assert.equal(instructorCannotReportOtherCourse.status, 403);

    const instructorOwnReport = await request(
      `/courses/${courseA.id}/discussions/${postA.threadId}/posts/${postA.postId}/reports`,
      'POST', { reason: 'The course instructor is also flagging this post for review.' }, instructorA.token,
    );
    assert.equal(instructorOwnReport.status, 201);
    const instructorOwnReportBody = await instructorOwnReport.json() as { report: { id: string; status: string } };
    assert.equal(instructorOwnReportBody.report.status, 'pending');
    createdReportIds.push(instructorOwnReportBody.report.id);

    const reportBResponse = await request(
      `/courses/${courseB.id}/discussions/${postB.threadId}/posts/${postB.postId}/reports`,
      'POST', { reason: 'Please review this course discussion post.' }, studentB.token,
    );
    assert.equal(reportBResponse.status, 201);
    const reportBBody = await reportBResponse.json() as { report: { id: string; status: string } };
    assert.equal(reportBBody.report.status, 'pending');
    createdReportIds.push(reportBBody.report.id);

    const outsiderReport = await request(
      `/courses/${courseA.id}/discussions/${postA.threadId}/posts/${postA.postId}/reports`,
      'POST', { reason: 'I cannot access this course.' }, outsider.token,
    );
    assert.equal(outsiderReport.status, 404);

    const adminCannotReport = await request(
      `/courses/${courseA.id}/discussions/${postA.threadId}/posts/${postA.postId}/reports`,
      'POST', { reason: 'Admins are moderators, not report submitters.' }, admin.token,
    );
    assert.equal(adminCannotReport.status, 403);

    const studentCannotList = await request('/moderation/reports', 'GET', undefined, studentA.token);
    assert.equal(studentCannotList.status, 403);

    const instructorAQueue = await request('/moderation/reports?status=pending', 'GET', undefined, instructorA.token);
    assert.equal(instructorAQueue.status, 200);
    const instructorAQueueBody = await instructorAQueue.json() as { reports: Array<{ id: string }> };
    assert.deepEqual(
      instructorAQueueBody.reports.map((item) => item.id).sort(),
      [reportABody.report.id, instructorOwnReportBody.report.id].sort(),
    );

    const instructorCannotUseAdminQueue = await request('/admin/moderation/flagged-posts', 'GET', undefined, instructorA.token);
    assert.equal(instructorCannotUseAdminQueue.status, 403);

    const instructorBQueue = await request('/moderation/reports?status=pending', 'GET', undefined, instructorB.token);
    assert.equal(instructorBQueue.status, 200);
    const instructorBQueueBody = await instructorBQueue.json() as { reports: Array<{ id: string }> };
    assert.deepEqual(instructorBQueueBody.reports.map((item) => item.id), [reportBBody.report.id]);

    const adminQueue = await request('/moderation/reports?status=pending', 'GET', undefined, admin.token);
    assert.equal(adminQueue.status, 200);
    const adminQueueBody = await adminQueue.json() as { reports: Array<{ id: string }> };
    assert.equal(adminQueueBody.reports.length, 3);

    const prdAdminQueue = await request('/admin/moderation/flagged-posts?status=pending', 'GET', undefined, admin.token);
    assert.equal(prdAdminQueue.status, 200);
    const prdAdminQueueBody = await prdAdminQueue.json() as { reports: Array<{ id: string }> };
    assert.equal(prdAdminQueueBody.reports.length, 3);
    assert.equal(prdAdminQueue.headers.get('cache-control'), 'private, no-store');

    const wrongInstructorReview = await request(`/moderation/reports/${reportABody.report.id}`, 'PATCH', {
      decision: 'resolve', resolution_note: 'Wrong course owner.',
    }, instructorB.token);
    assert.equal(wrongInstructorReview.status, 403);

    const resolved = await request(`/moderation/reports/${reportABody.report.id}`, 'PATCH', {
      decision: 'resolve', resolution_note: 'Reviewed and hidden under the moderation policy.',
    }, instructorA.token);
    assert.equal(resolved.status, 200);
    const resolvedBody = await resolved.json() as { report: { status: string; post_hidden: boolean } };
    assert.equal(resolvedBody.report.status, 'resolved');
    assert.equal(resolvedBody.report.post_hidden, true);

    const hiddenPost = await db.select({ isHidden: discussionPosts.isHidden }).from(discussionPosts).where(and(
      eq(discussionPosts.tenantId, tenantId),
      eq(discussionPosts.threadId, postA.threadId),
      eq(discussionPosts.id, postA.postId),
    )).limit(1);
    assert.equal(hiddenPost[0]?.isHidden, true);

    const threadAResponse = await request(
      `/courses/${courseA.id}/discussions/${postA.threadId}`,
      'GET', undefined, studentA.token,
    );
    assert.equal(threadAResponse.status, 200);
    const threadABody = await threadAResponse.json() as { posts: Array<{ id: string; content: string; is_hidden: boolean }> };
    assert.equal(threadABody.posts[0]?.is_hidden, true);
    assert.equal(threadABody.posts[0]?.content, '[This post has been hidden by a moderator.]');

    const replyToHidden = await request(`/courses/${courseA.id}/discussions/${postA.threadId}/posts`, 'POST', {
      content: 'I am trying to reply to a post that has been hidden.', parent_post_id: postA.postId,
    }, studentA.token);
    assert.equal(replyToHidden.status, 409);

    const dismissed = await request(`/moderation/reports/${reportBBody.report.id}`, 'PATCH', {
      decision: 'dismiss', resolution_note: 'The post does not violate the discussion rules.',
    }, admin.token);
    assert.equal(dismissed.status, 200);
    const dismissedBody = await dismissed.json() as { report: { status: string; post_hidden: boolean } };
    assert.equal(dismissedBody.report.status, 'dismissed');
    assert.equal(dismissedBody.report.post_hidden, false);

    const threadBResponse = await request(
      `/courses/${courseB.id}/discussions/${postB.threadId}`,
      'GET', undefined, studentB.token,
    );
    assert.equal(threadBResponse.status, 200);
    const threadBBody = await threadBResponse.json() as { posts: Array<{ content: string; is_hidden: boolean }> };
    assert.equal(threadBBody.posts[0]?.content.startsWith('A post for moderation testing'), true);
    assert.equal(threadBBody.posts[0]?.is_hidden, false);

    const duplicateReview = await request(`/moderation/reports/${reportBBody.report.id}`, 'PATCH', {
      decision: 'resolve',
    }, admin.token);
    assert.equal(duplicateReview.status, 409);

    const auditEvents = await db.select({ action: auditLogs.action }).from(auditLogs).where(and(
      eq(auditLogs.tenantId, tenantId),
      inArray(auditLogs.entityId, createdReportIds.concat([postA.postId])),
    ));
    assert.ok(auditEvents.some((row) => row.action === 'content_report.created'));
    assert.ok(auditEvents.some((row) => row.action === 'content_report.resolved'));
    assert.ok(auditEvents.some((row) => row.action === 'content_report.dismissed'));
    assert.ok(auditEvents.some((row) => row.action === 'discussion.post.hidden'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  if (createdReportIds.length > 0) {
    const tenantId = (await db.select({ tenantId: contentReports.tenantId }).from(contentReports)
      .where(inArray(contentReports.id, createdReportIds)).limit(1))[0]?.tenantId;
    if (tenantId) {
      await db.delete(contentReports).where(and(eq(contentReports.tenantId, tenantId), inArray(contentReports.id, createdReportIds)));
    }
  }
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
