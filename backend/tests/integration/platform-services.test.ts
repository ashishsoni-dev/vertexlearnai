import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { QueueEvents } from 'bullmq';
import { and, eq, inArray } from 'drizzle-orm';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { closeCourseCache, getCourseCache, setCourseCache, invalidateCourseCache } from '../../src/config/course-cache.js';
import { createClient } from 'redis';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import { courses, enrollments, notifications, recommendations, refreshSessions, roles, streaks, userBadges, userRoles, users } from '../../src/db/schema/index.js';
import { seedReferenceData } from '../../src/db/seed.js';
import { createApp } from '../../src/app.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import {
  closePlatformQueue,
  enqueueNotificationEmail,
  enqueueRecommendationRefresh,
  getPlatformQueue,
  PLATFORM_QUEUE_NAME,
  recommendationRefreshJobId,
} from '../../src/jobs/queue.js';
import { createPlatformWorker } from '../../src/jobs/worker.js';
import { sendNotificationEmail } from '../../src/jobs/email.service.js';

interface TestIdentity {
  id: string;
  token: string;
}

const createdUsers: string[] = [];
const createdSessions: string[] = [];
const createdCourses: string[] = [];

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor' | 'admin'): Promise<TestIdentity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);
  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-9 ${roleName} ${id.slice(0, 6)}`,
    email: `p29-${roleName}-${id}@example.test`,
    passwordHash: 'integration-test-only',
  });
  await db.insert(userRoles).values({ tenantId, userId: id, roleId: role.id });
  createdUsers.push(id);

  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  await db.insert(refreshSessions).values({
    id: sessionId,
    tenantId,
    userId: id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  createdSessions.push(sessionId);
  return { id, token: await createAccessToken({ userId: id, tenantId, sessionId }) };
}

test('P2-9 Redis user limits, analytics gates, cache TTL and BullMQ recommendation jobs work', async () => {
  const tenantId = await seedReferenceData();
  const student = await createIdentity(tenantId, 'student');
  const rateLimitedStudent = await createIdentity(tenantId, 'student');
  const deniedStudent = await createIdentity(tenantId, 'student');
  const admin = await createIdentity(tenantId, 'admin');
  const instructor = await createIdentity(tenantId, 'instructor');
  const otherInstructor = await createIdentity(tenantId, 'instructor');

  const [course] = await db.insert(courses).values({
    tenantId,
    instructorId: instructor.id,
    title: `P2-9 analytics gate ${randomUUID()}`,
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(course);
  createdCourses.push(course.id);

  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  async function get(path: string, token: string) {
    return fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  }

  let worker: ReturnType<typeof createPlatformWorker> | null = null;
  let events: QueueEvents | null = null;
  let queueEventError: Error | null = null;
  try {
    const statuses: number[] = [];
    for (let index = 0; index < 101; index += 1) {
      // Keep the intentional 100-request exhaustion isolated from the student
      // used later by the recommendation and notification/email integration checks.
      const response = await get('/auth/me', rateLimitedStudent.token);
      statuses.push(response.status);
      if (index === 0) {
        assert.equal(response.headers.get('ratelimit-limit'), '100');
        assert.equal(response.headers.get('ratelimit-remaining'), '99');
      }
    }
    assert.equal(statuses.slice(0, 100).every((status) => status === 200), true);
    assert.equal(statuses[100], 429);

    const independentUserRequest = await get('/auth/me', deniedStudent.token);
    assert.equal(independentUserRequest.status, 200);

    const deniedAnalytics = await get('/admin/analytics/overview', deniedStudent.token);
    assert.equal(deniedAnalytics.status, 403);

    const adminAnalytics = await get('/admin/analytics/overview', admin.token);
    assert.equal(adminAnalytics.status, 503);
    const adminAnalyticsBody = await adminAnalytics.json() as { error: { code: string } };
    assert.equal(adminAnalyticsBody.error.code, 'ANALYTICS_DEFINITION_PENDING');

    const courseAnalytics = await get(`/courses/${course.id}/analytics`, instructor.token);
    assert.equal(courseAnalytics.status, 503);
    const wrongOwnerAnalytics = await get(`/courses/${course.id}/analytics`, otherInstructor.token);
    assert.equal(wrongOwnerAnalytics.status, 403);

    const cacheKey = `p29-${randomUUID()}`;
    await setCourseCache(tenantId, cacheKey, { cached: true });
    const cacheInspector = createClient({ url: env.REDIS_URL });
    cacheInspector.on('error', () => undefined);
    await cacheInspector.connect();
    try {
      const keys = await cacheInspector.keys(`vertexlearn:course-cache:${tenantId}:*:${cacheKey}`);
      assert.equal(keys.length, 1);
      const ttl = await cacheInspector.ttl(keys[0] ?? '');
      assert.ok(ttl >= 295 && ttl <= 300, `Expected a five-minute TTL; got ${ttl}s`);
    } finally {
      await cacheInspector.quit();
    }
    await invalidateCourseCache(tenantId);
    assert.equal(await getCourseCache(tenantId, cacheKey), null);

    worker = createPlatformWorker();
    await worker.waitUntilReady();
    events = new QueueEvents(PLATFORM_QUEUE_NAME, { connection: {} });
    events.on('error', (error) => {
      queueEventError = error;
    });
    await events.waitUntilReady();
    const queue = getPlatformQueue();
    const sourceEventId = randomUUID();
    const jobId = recommendationRefreshJobId(tenantId, student.id, sourceEventId);
    await enqueueRecommendationRefresh(tenantId, student.id, sourceEventId);
    const job = await queue.getJob(jobId);
    assert.ok(job, 'The recommendation refresh job should be persisted in Redis.');
    assert.equal(job.name, 'recommendations.refresh');
    await job.waitUntilFinished(events, 15_000);
    await enqueueRecommendationRefresh(tenantId, student.id, sourceEventId);
    const duplicate = await queue.getJob(jobId);
    assert.equal(duplicate?.id, job.id);

    const mailpitApiBaseUrl = process.env.MAILPIT_HTTP_URL ?? 'http://127.0.0.1:8025';
    const emailTitle = `P2-9 Mailpit verification ${randomUUID()}`;
    const emailBody = 'This message was delivered by the local notification email worker.';
    const [emailNotification] = await db.insert(notifications).values({
      tenantId,
      userId: student.id,
      title: emailTitle,
      body: emailBody,
    }).returning({ id: notifications.id });
    assert.ok(emailNotification);
    await enqueueNotificationEmail(tenantId, emailNotification.id);
    const emailJobId = `notification_email_${emailNotification.id}`;
    const emailJob = await queue.getJob(emailJobId);
    assert.ok(emailJob, 'The notification email job should be persisted in Redis.');
    assert.equal(emailJob.opts.attempts, 5, 'Notification email delivery must have bounded retries.');
    assert.deepEqual(emailJob.opts.backoff, { type: 'exponential', delay: 1_000 });
    await emailJob.waitUntilFinished(events, 15_000);

    await enqueueNotificationEmail(tenantId, emailNotification.id);
    const duplicateEmailJob = await queue.getJob(emailJobId);
    assert.equal(duplicateEmailJob?.id, emailJobId, 'A duplicate enqueue must retain the deterministic job identity.');

    const mailpitSearch = await fetch(`${mailpitApiBaseUrl}/api/v1/search?query=${encodeURIComponent(`to:"p29-student-${student.id}@example.test" subject:"${emailTitle}"`)}`);
    assert.equal(mailpitSearch.status, 200, 'Mailpit must be available for local email integration tests.');
    const mailpitBody = await mailpitSearch.json() as { messages: Array<{ ID: string }> };
    assert.equal(mailpitBody.messages.length, 1, 'A duplicate enqueue must not send a second email.');
    const mailpitMessage = mailpitBody.messages[0];
    assert.ok(mailpitMessage, 'Mailpit should contain the queued notification email.');
    const storedEmail = await fetch(`${mailpitApiBaseUrl}/api/v1/message/${mailpitMessage.ID}`);
    assert.equal(storedEmail.status, 200);
    const storedEmailBody = await storedEmail.json() as { Text: string; Subject: string };
    assert.equal(storedEmailBody.Subject, emailTitle);
    assert.equal(storedEmailBody.Text.trimEnd(), emailBody.trimEnd());

    const failureTitle = `P4-6 synthetic SMTP failure ${randomUUID()}`;
    const [failureNotification] = await db.insert(notifications).values({
      tenantId,
      userId: student.id,
      title: failureTitle,
      body: 'This in-app notification must remain available when email delivery fails.',
    }).returning({ id: notifications.id });
    assert.ok(failureNotification);

    await assert.rejects(
      sendNotificationEmail(tenantId, failureNotification.id, {
        sendMail: async () => { throw new Error('Synthetic SMTP failure'); },
      }),
      /Synthetic SMTP failure/,
      'A delivery failure must be surfaced to the BullMQ processor for retry.',
    );

    const inAppAfterEmailFailure = await get('/notifications/me?status=unread', student.token);
    assert.equal(inAppAfterEmailFailure.status, 200);
    const inAppAfterEmailFailureBody = await inAppAfterEmailFailure.json() as {
      notifications: Array<{ id: string; title: string }>;
    };
    assert.ok(
      inAppAfterEmailFailureBody.notifications.some((item) => item.id === failureNotification.id && item.title === failureTitle),
      'The persisted in-app notification must remain readable after SMTP delivery fails.',
    );

    assert.equal(queueEventError, null, queueEventError?.message);
  } finally {
    if (events) await events.close();
    if (worker) await worker.close();
    await closePlatformQueue();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  const tenantId = (await db.select({ tenantId: users.tenantId }).from(users).where(inArray(users.id, createdUsers)).limit(1))[0]?.tenantId;
  if (tenantId && createdUsers.length > 0) {
    await db.delete(streaks).where(and(eq(streaks.tenantId, tenantId), inArray(streaks.userId, createdUsers)));
    await db.delete(userBadges).where(and(eq(userBadges.tenantId, tenantId), inArray(userBadges.userId, createdUsers)));
    await db.delete(enrollments).where(and(eq(enrollments.tenantId, tenantId), inArray(enrollments.userId, createdUsers)));
    await db.delete(notifications).where(and(eq(notifications.tenantId, tenantId), inArray(notifications.userId, createdUsers)));
    await db.delete(recommendations).where(and(eq(recommendations.tenantId, tenantId), inArray(recommendations.userId, createdUsers)));
    await db.delete(refreshSessions).where(and(eq(refreshSessions.tenantId, tenantId), inArray(refreshSessions.id, createdSessions)));
    await db.delete(userRoles).where(and(eq(userRoles.tenantId, tenantId), inArray(userRoles.userId, createdUsers)));
    await db.delete(courses).where(and(eq(courses.tenantId, tenantId), inArray(courses.id, createdCourses)));
    await db.delete(users).where(and(eq(users.tenantId, tenantId), inArray(users.id, createdUsers)));
  }
  await closeRateLimitRedisClient();
  await closeCourseCache();
  await databasePool.end();
});
