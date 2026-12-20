import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { QueueEvents } from 'bullmq';
import { env } from '../../src/config/env.js';
import {
  createPlatformQueue,
  configureBullMqRedisClient,
  enqueueNotificationEmail,
  notificationEmailJobId,
} from '../../src/jobs/queue.js';
import { createPlatformWorker } from '../../src/jobs/worker.js';

function assertIsolatedP4Redis(): void {
  if (process.env.P4_TEST_MODE !== 'true' || env.NODE_ENV !== 'test' || process.env.P4_TEST_DATABASE_NAME !== 'vertexlearn_phase4_test') {
    throw new Error('BullMQ retry integration test requires the guarded P4 test environment.');
  }
  const geminiFlags = [
    process.env.AI_GEMINI_ENABLED,
    process.env.AI_GEMINI_TUTOR_ENABLED,
    process.env.AI_GEMINI_LEARNING_TOOLS_ENABLED,
    process.env.AI_GEMINI_TRANSCRIPTION_ENABLED,
  ];
  if (geminiFlags.some((flag) => String(flag).toLowerCase() !== 'false')) {
    throw new Error('BullMQ retry integration test requires all Gemini feature flags to be false.');
  }
  const databaseUrl = new URL(env.DATABASE_URL);
  const redisUrl = new URL(env.REDIS_URL);
  if (
    databaseUrl.hostname !== '127.0.0.1' || databaseUrl.port !== '5434' ||
    databaseUrl.pathname !== '/vertexlearn_phase4_test' || databaseUrl.username !== 'vertexlearn_phase4_test' ||
    redisUrl.protocol !== 'redis:' || redisUrl.hostname !== '127.0.0.1' || redisUrl.port !== '6380'
  ) throw new Error('BullMQ retry integration test refused a non-P4 database or Redis target.');
}

test('BullMQ retries a notification email job after a transient send failure, then completes once', async () => {
  assertIsolatedP4Redis();
  configureBullMqRedisClient();

  const queueName = `vertexlearn-notification-retry-${randomUUID()}`;
  const queue = createPlatformQueue(queueName);
  const queueEvents = new QueueEvents(queueName, { connection: {} });
  const attempts: Array<{ tenantId: string; notificationId: string; at: number }> = [];
  let successfulDeliveries = 0;
  const tenantId = randomUUID();
  const notificationId = randomUUID();
  const jobId = notificationEmailJobId(notificationId);

  const worker = createPlatformWorker(undefined, queueName, async (receivedTenantId, receivedNotificationId) => {
    attempts.push({ tenantId: receivedTenantId, notificationId: receivedNotificationId, at: Date.now() });
    if (attempts.length === 1) throw new Error('Synthetic transient Mailpit delivery failure.');
    successfulDeliveries += 1;
  });

  let completionTimeout: NodeJS.Timeout | undefined;

  try {
    await queueEvents.waitUntilReady();
    await worker.waitUntilReady();

    const completion = new Promise<void>((resolve, reject) => {
      completionTimeout = setTimeout(() => reject(new Error('Timed out waiting for the retried notification job to complete.')), 20_000);
      worker.on('completed', (completedJob) => {
        if (completedJob.id !== jobId) return;
        if (completionTimeout) clearTimeout(completionTimeout);
        resolve();
      });
      worker.on('failed', (failedJob, error) => {
        if (failedJob?.id !== jobId || failedJob.attemptsMade < (failedJob.opts.attempts ?? 1)) return;
        if (completionTimeout) clearTimeout(completionTimeout);
        reject(error);
      });
    });

    await enqueueNotificationEmail(tenantId, notificationId, queue);
    const job = await queue.getJob(jobId);
    assert.ok(job, 'Expected the production notification enqueue helper to create a BullMQ job.');
    await completion;
    const finishedJob = await queue.getJob(jobId);
    assert.ok(finishedJob, 'Expected the completed notification job to remain inspectable in the queue.');

    assert.equal(attempts.length, 2, 'the failed first attempt should be retried once and then succeed');
    assert.equal(successfulDeliveries, 1, 'only the second attempt should be recorded as delivered');
    assert.ok(attempts.every((attempt) => attempt.tenantId === tenantId && attempt.notificationId === notificationId));
    assert.equal(await finishedJob.getState(), 'completed');
    assert.equal(finishedJob.attemptsMade, 2, 'BullMQ counts both the initial failed execution and the successful retry as processing attempts');
    assert.equal(finishedJob.opts.attempts, 5, 'The production queue retry limit should be retained.');
    assert.deepEqual(finishedJob.opts.backoff, { type: 'exponential', delay: 1_000 });

    // Re-enqueueing the same persisted notification must retain its deterministic job identity.
    await enqueueNotificationEmail(tenantId, notificationId, queue);
    const duplicateJob = await queue.getJob(jobId);
    assert.equal(duplicateJob?.id, jobId);
    assert.equal(attempts.length, 2, 'duplicate enqueue must not send the same completed notification again');
  } finally {
    if (completionTimeout) clearTimeout(completionTimeout);
    await worker.close();
    await queueEvents.close();
    const job = await queue.getJob(jobId);
    if (job) await job.remove();
    await queue.close();
  }
});
