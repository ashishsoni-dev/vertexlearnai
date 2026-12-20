import { createHash } from 'node:crypto';
import { createNodeRedisClient, Queue, RedisConnection } from 'bullmq';
import { createClient } from 'redis';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getSyntheticIngestionFixture, SYNTHETIC_INGESTION_FIXTURE_ID } from './ingestion-fixtures.js';
import { getSyntheticTranscriptionFixture, SYNTHETIC_TRANSCRIPTION_FIXTURE_ID } from './transcription-fixtures.js';

export const PLATFORM_QUEUE_NAME = 'vertexlearn-platform';
export const RECOMMENDATION_REFRESH_JOB = 'recommendations.refresh';
export const NOTIFICATION_EMAIL_JOB = 'notifications.email';
export const INGESTION_PREPARE_FIXTURE_JOB = 'ingestion.prepare.synthetic-fixture';
export const TRANSCRIPTION_PREPARE_FIXTURE_JOB = 'transcription.prepare.synthetic-fixture';

export interface RecommendationRefreshJobData {
  tenantId: string;
  userId: string;
}

export interface NotificationEmailJobData {
  tenantId: string;
  notificationId: string;
}

export interface SyntheticIngestionFixtureJobData {
  tenantId: string;
  courseId: string;
  moduleId: string;
  lectureId: string;
  fixtureId: typeof SYNTHETIC_INGESTION_FIXTURE_ID;
}

export interface SyntheticTranscriptionFixtureJobData {
  tenantId: string;
  courseId: string;
  moduleId: string;
  lectureId: string;
  requestedByUserId: string;
  requestedByRole: 'instructor' | 'admin';
  fixtureId: typeof SYNTHETIC_TRANSCRIPTION_FIXTURE_ID;
}

export type PlatformJobData = RecommendationRefreshJobData
  | NotificationEmailJobData
  | SyntheticIngestionFixtureJobData
  | SyntheticTranscriptionFixtureJobData;

let redisFactoryConfigured = false;
let platformQueue: Queue<PlatformJobData> | null = null;

export function configureBullMqRedisClient(): void {
  if (redisFactoryConfigured) return;

  RedisConnection.clientFactory = () => {
    const client = createClient({
      url: env.REDIS_URL,
      socket: {
        connectTimeout: 2_000,
      },
    });
    client.on('error', (error) => {
      logger.warn('BullMQ Redis connection error', { errorName: error.name });
    });
    return createNodeRedisClient(client);
  };

  redisFactoryConfigured = true;
}

export function createPlatformQueue(queueName: string = PLATFORM_QUEUE_NAME): Queue<PlatformJobData> {
  configureBullMqRedisClient();
  const queue = new Queue<PlatformJobData>(queueName, {
    connection: {},
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 1_000 },
      removeOnComplete: { count: 500 },
      removeOnFail: { count: 2_000 },
    },
  });
  queue.on('error', (error) => {
    logger.error('Platform queue error', { errorName: error.name });
  });
  return queue;
}

export function getPlatformQueue(): Queue<PlatformJobData> {
  if (!platformQueue) platformQueue = createPlatformQueue();
  return platformQueue;
}

export function recommendationRefreshJobId(tenantId: string, userId: string, sourceEventId: string): string {
  return `recommendations_${tenantId}_${userId}_${sourceEventId}`;
}

export function notificationEmailJobId(notificationId: string): string {
  return `notification_email_${notificationId}`;
}

/** Mirrors the Phase 3 Python build_ingestion_job_id canonical JSON identity. */
export function syntheticIngestionFixtureJobId(data: Omit<SyntheticIngestionFixtureJobData, 'fixtureId'>): string {
  const fixture = getSyntheticIngestionFixture(SYNTHETIC_INGESTION_FIXTURE_ID);
  const sourceHash = createHash('sha256').update(Buffer.from(fixture.content, 'utf8')).digest('hex');
  const identity = JSON.stringify({
    course_id: data.courseId,
    lecture_id: data.lectureId,
    source_hash: sourceHash,
    tenant_id: data.tenantId,
  });
  return `aiingest_${createHash('sha256').update(identity).digest('hex').slice(0, 48)}`;
}

/** Enqueue only the fixed, in-repository synthetic fixture while GAP-12 is open. */
export async function enqueueSyntheticIngestionFixture(
  data: Omit<SyntheticIngestionFixtureJobData, 'fixtureId'>,
  queue?: Queue<PlatformJobData>,
): Promise<string> {
  z.object({ tenantId: z.string().uuid(), courseId: z.string().uuid(), moduleId: z.string().uuid(), lectureId: z.string().uuid() }).strict().parse(data);
  const fixtureId = SYNTHETIC_INGESTION_FIXTURE_ID;
  const jobId = syntheticIngestionFixtureJobId(data);
  const jobData: SyntheticIngestionFixtureJobData = { ...data, fixtureId };
  const options = {
    jobId,
    attempts: 3,
    backoff: { type: 'exponential' as const, delay: 2_000 },
  };
  if (queue) {
    await queue.add(INGESTION_PREPARE_FIXTURE_JOB, jobData, options);
  } else {
    await getPlatformQueue().add(INGESTION_PREPARE_FIXTURE_JOB, jobData, options);
  }
  return jobId;
}

/**
 * A stable queue ID scoped to the fixed audio fixture, tenant/course/lecture
 * and the server-asserted requesting actor. The attempt-specific request ID
 * used for quota idempotency is derived separately in worker.ts.
 */
export function syntheticTranscriptionFixtureJobId(
  data: Omit<SyntheticTranscriptionFixtureJobData, 'fixtureId'>,
): string {
  const fixture = getSyntheticTranscriptionFixture(SYNTHETIC_TRANSCRIPTION_FIXTURE_ID);
  const sourceHash = createHash('sha256').update(fixture.audioWav).digest('hex');
  const identity = JSON.stringify({
    course_id: data.courseId,
    lecture_id: data.lectureId,
    module_id: data.moduleId,
    requested_by_role: data.requestedByRole,
    requested_by_user_id: data.requestedByUserId,
    source_hash: sourceHash,
    tenant_id: data.tenantId,
  });
  return `aitranscribe_${createHash('sha256').update(identity).digest('hex').slice(0, 48)}`;
}

/** Enqueue only the immutable silence WAV fixture; never accepts browser audio bytes. */
export async function enqueueSyntheticTranscriptionFixture(
  data: Omit<SyntheticTranscriptionFixtureJobData, 'fixtureId'>,
  queue?: Queue<PlatformJobData>,
): Promise<string> {
  z.object({
    tenantId: z.string().uuid(),
    courseId: z.string().uuid(),
    moduleId: z.string().uuid(),
    lectureId: z.string().uuid(),
    requestedByUserId: z.string().uuid(),
    requestedByRole: z.enum(['instructor', 'admin']),
  }).strict().parse(data);
  const fixtureId = SYNTHETIC_TRANSCRIPTION_FIXTURE_ID;
  const jobId = syntheticTranscriptionFixtureJobId(data);
  const jobData: SyntheticTranscriptionFixtureJobData = { ...data, fixtureId };
  const options = {
    jobId,
    attempts: 3,
    backoff: { type: 'exponential' as const, delay: 2_000 },
  };
  if (queue) {
    await queue.add(TRANSCRIPTION_PREPARE_FIXTURE_JOB, jobData, options);
  } else {
    await getPlatformQueue().add(TRANSCRIPTION_PREPARE_FIXTURE_JOB, jobData, options);
  }
  return jobId;
}

/** Queue a deterministic refresh. Database writes are transactional and idempotent. */
export async function enqueueRecommendationRefresh(tenantId: string, userId: string, sourceEventId: string): Promise<void> {
  const id = recommendationRefreshJobId(tenantId, userId, sourceEventId);
  const data: RecommendationRefreshJobData = { tenantId, userId };
  try {
    await getPlatformQueue().add(RECOMMENDATION_REFRESH_JOB, data, { jobId: id });
  } catch (error) {
    logger.warn('Recommendation refresh could not be queued', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}

/** Queue one email for each persisted in-app notification; job IDs prevent duplicate enqueue events. */
export async function enqueueNotificationEmails(
  tenantId: string,
  notificationIds: string[],
  queue?: Queue<PlatformJobData>,
): Promise<void> {
  if (notificationIds.length === 0) return;

  const jobs = notificationIds.map((notificationId) => ({
    id: notificationEmailJobId(notificationId),
    name: NOTIFICATION_EMAIL_JOB,
    data: { tenantId, notificationId } satisfies NotificationEmailJobData,
  }));

  try {
    if (queue) {
      await queue.addBulk(jobs.map((job) => ({
        name: job.name,
        data: job.data,
        opts: { jobId: job.id },
      })));
    } else {
      await getPlatformQueue().addBulk(jobs.map((job) => ({
        name: job.name,
        data: job.data,
        opts: { jobId: job.id },
      })));
    }
  } catch (error) {
    logger.warn('Notification emails could not be queued; in-app notifications remain available', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
      notificationCount: notificationIds.length,
    });
  }
}

export async function enqueueNotificationEmail(
  tenantId: string,
  notificationId: string,
  queue: Queue<PlatformJobData> = getPlatformQueue(),
): Promise<void> {
  await enqueueNotificationEmails(tenantId, [notificationId], queue);
}

export async function closePlatformQueue(): Promise<void> {
  if (platformQueue) await platformQueue.close();
  platformQueue = null;
}
