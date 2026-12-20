import { createHash } from 'node:crypto';
import { Worker, type Job } from 'bullmq';
import { z } from 'zod';
import { logger } from '../config/logger.js';
import { aiServiceClient, type AiServiceClient } from '../ai/ai-service-client.js';
import { getMyRecommendations } from '../outcomes/outcomes.service.js';
import { sendNotificationEmail } from './email.service.js';
import {
  configureBullMqRedisClient,
  PLATFORM_QUEUE_NAME,
  RECOMMENDATION_REFRESH_JOB,
  NOTIFICATION_EMAIL_JOB,
  INGESTION_PREPARE_FIXTURE_JOB,
  TRANSCRIPTION_PREPARE_FIXTURE_JOB,
  type PlatformJobData,
  type SyntheticIngestionFixtureJobData,
  type SyntheticTranscriptionFixtureJobData,
  syntheticIngestionFixtureJobId,
  syntheticTranscriptionFixtureJobId,
} from './queue.js';
import { getSyntheticIngestionFixture, SYNTHETIC_INGESTION_FIXTURE_ID } from './ingestion-fixtures.js';
import { getSyntheticTranscriptionFixture, SYNTHETIC_TRANSCRIPTION_FIXTURE_ID } from './transcription-fixtures.js';

const recommendationJobSchema = z.object({
  tenantId: z.string().uuid(),
  userId: z.string().uuid(),
}).strict();

const notificationEmailJobSchema = z.object({
  tenantId: z.string().uuid(),
  notificationId: z.string().uuid(),
}).strict();

const syntheticTranscriptionFixtureJobSchema = z.object({
  tenantId: z.string().uuid(),
  courseId: z.string().uuid(),
  moduleId: z.string().uuid(),
  lectureId: z.string().uuid(),
  requestedByUserId: z.string().uuid(),
  requestedByRole: z.enum(['instructor', 'admin']),
  fixtureId: z.literal(SYNTHETIC_TRANSCRIPTION_FIXTURE_ID),
}).strict();

const syntheticIngestionFixtureJobSchema = z.object({
  tenantId: z.string().uuid(),
  courseId: z.string().uuid(),
  moduleId: z.string().uuid(),
  lectureId: z.string().uuid(),
  fixtureId: z.literal(SYNTHETIC_INGESTION_FIXTURE_ID),
}).strict();

type WorkerAiServiceClient = Pick<AiServiceClient, 'prepareIngestion'> & Partial<Pick<AiServiceClient, 'transcribeLecture'>>;


export type NotificationEmailSender = (tenantId: string, notificationId: string) => Promise<void>;

export interface PlatformJobEnvelopeInput {
  id: string;
  name: string;
  data: unknown;
}

export interface PlatformJobExecutionContext {
  attemptsMade: number;
  updateProgress?: (progress: object) => Promise<void>;
}

export interface PlatformJobProcessorDependencies {
  aiClient?: WorkerAiServiceClient;
  notificationEmailSender?: NotificationEmailSender;
  recommendationRefresher?: (tenantId: string, userId: string) => Promise<unknown>;
}

/**
 * Shared platform-job processor used by the BullMQ worker.
 */
export async function processPlatformJobEnvelope(
  envelope: PlatformJobEnvelopeInput,
  context: PlatformJobExecutionContext,
  dependencies: PlatformJobProcessorDependencies = {},
): Promise<void> {
  if (!envelope.id || !Number.isSafeInteger(context.attemptsMade) || context.attemptsMade < 0) {
    throw new Error('Platform job execution context is invalid.');
  }

  const aiClient = dependencies.aiClient ?? aiServiceClient;
  const notificationEmailSender = dependencies.notificationEmailSender ?? sendNotificationEmail;
  const recommendationRefresher = dependencies.recommendationRefresher ?? getMyRecommendations;
  const updateProgress = context.updateProgress ?? (async () => undefined);
  const jobId = envelope.id;
  const jobName = envelope.name;
  const jobData = envelope.data;

  if (jobName === RECOMMENDATION_REFRESH_JOB) {
    const data = recommendationJobSchema.parse(jobData);
    await recommendationRefresher(data.tenantId, data.userId);
    return;
  }

  if (jobName === NOTIFICATION_EMAIL_JOB) {
    const data = notificationEmailJobSchema.parse(jobData);
    await notificationEmailSender(data.tenantId, data.notificationId);
    return;
  }

  if (jobName === INGESTION_PREPARE_FIXTURE_JOB) {
    const data = syntheticIngestionFixtureJobSchema.parse(jobData) as SyntheticIngestionFixtureJobData;
    const fixture = getSyntheticIngestionFixture(data.fixtureId);
    const sourceBytes = Buffer.from(fixture.content, 'utf8');
    const expectedJobId = syntheticIngestionFixtureJobId(data);
    if (jobId !== expectedJobId) {
      throw new Error('Synthetic ingestion job identity did not match its immutable source.');
    }

    const prepared = await aiClient.prepareIngestion({
      file_name: fixture.fileName,
      source_bytes_base64: sourceBytes.toString('base64'),
      provenance: {
        tenant_id: data.tenantId,
        course_id: data.courseId,
        module_id: data.moduleId,
        lecture_id: data.lectureId,
        source_type: 'lecture_transcript',
        classification: 'synthetic',
        source_title: fixture.sourceTitle,
      },
    }, jobId);

    if (prepared.job_id !== expectedJobId || prepared.classification !== 'synthetic') {
      throw new Error('AI ingestion preparation returned an inconsistent fixture result.');
    }

    // Keep only non-content metadata in queue progress. Source text and prepared
    // chunks are never written to the queue result or persisted by this job.
    await updateProgress({
      status: 'prepared',
      job_id: prepared.job_id,
      source_hash: prepared.source_hash,
      mime_type: prepared.mime_type,
      segments_extracted: prepared.segments_extracted,
      characters_extracted: prepared.characters_extracted,
      chunks_prepared: prepared.chunks_prepared,
      provider_calls: 0,
      object_storage_writes: 0,
      database_chunk_writes: 0,
    });
    return;
  }

  if (jobName === TRANSCRIPTION_PREPARE_FIXTURE_JOB) {
    const data = syntheticTranscriptionFixtureJobSchema.parse(jobData) as SyntheticTranscriptionFixtureJobData;
    const fixture = getSyntheticTranscriptionFixture(data.fixtureId);
    const audioHash = createHash('sha256').update(fixture.audioWav).digest('hex');
    const expectedJobId = syntheticTranscriptionFixtureJobId(data);
    if (jobId !== expectedJobId) {
      throw new Error('Synthetic transcription job identity did not match its immutable source.');
    }
    if (typeof aiClient.transcribeLecture !== 'function') {
      throw new Error('The private AI transcription client is unavailable.');
    }

    // P3 quota reservations are uniquely keyed. Use a distinct bounded request
    // identity per queue delivery attempt so a settled/unknown prior provider
    // attempt is never silently reused or double-settled by a retry.
    const attemptNumber = context.attemptsMade;
    const transcriptionRequestId = `aitranscribe_${createHash('sha256')
      .update(`${expectedJobId}:${attemptNumber}`)
      .digest('hex')
      .slice(0, 48)}`;

    const transcription = await aiClient.transcribeLecture({
      context: {
        tenant_id: data.tenantId,
        user_id: data.requestedByUserId,
        role: data.requestedByRole,
        course_id: data.courseId,
        module_id: data.moduleId,
        lecture_id: data.lectureId,
        request_id: transcriptionRequestId,
      },
      audio_wav_base64: fixture.audioWav.toString('base64'),
      source_classification: 'synthetic',
      gemini_free_data_boundary_verified: true,
      source_title: fixture.sourceTitle,
    }, transcriptionRequestId);

    if (
      transcription.tenant_id !== data.tenantId
      || transcription.course_id !== data.courseId
      || transcription.module_id !== data.moduleId
      || transcription.lecture_id !== data.lectureId
      || transcription.source_title !== fixture.sourceTitle
      || transcription.source_classification !== 'synthetic'
      || transcription.source_reference !== null
      || transcription.source_sha256 !== audioHash
      || transcription.audio_duration_seconds !== fixture.durationSeconds
      || !transcription.transcript.trim()
    ) {
      throw new Error('AI transcription returned a response outside the trusted synthetic fixture scope.');
    }

    const transcriptBytes = Buffer.from(transcription.transcript, 'utf8');
    const transcriptHash = createHash('sha256').update(transcriptBytes).digest('hex');
    const expectedIngestionJobId = `aiingest_${createHash('sha256').update(JSON.stringify({
      course_id: data.courseId,
      lecture_id: data.lectureId,
      source_hash: transcriptHash,
      tenant_id: data.tenantId,
    })).digest('hex').slice(0, 48)}`;

    const prepared = await aiClient.prepareIngestion({
      file_name: 'synthetic-lecture-transcript.txt',
      source_bytes_base64: transcriptBytes.toString('base64'),
      provenance: {
        tenant_id: data.tenantId,
        course_id: data.courseId,
        module_id: data.moduleId,
        lecture_id: data.lectureId,
        source_type: 'lecture_transcript',
        classification: 'synthetic',
        source_title: fixture.sourceTitle,
      },
    }, expectedIngestionJobId);

    if (
      prepared.job_id !== expectedIngestionJobId
      || prepared.source_hash !== transcriptHash
      || prepared.source_type !== 'lecture_transcript'
      || prepared.classification !== 'synthetic'
      || prepared.mime_type !== 'text/plain'
    ) {
      throw new Error('AI ingestion preparation returned an inconsistent synthetic transcript result.');
    }

    // Do not persist audio or transcript text in queue progress/result data.
    await updateProgress({
      status: 'prepared',
      transcription_job_id: expectedJobId,
      transcription_request_id: transcriptionRequestId,
      ingestion_job_id: prepared.job_id,
      audio_source_hash: audioHash,
      transcript_hash: transcriptHash,
      audio_duration_seconds: transcription.audio_duration_seconds,
      transcript_characters: transcription.transcript.length,
      model_id: transcription.model_id,
      provider_input_tokens: transcription.provider_input_tokens ?? null,
      segments_extracted: prepared.segments_extracted,
      chunks_prepared: prepared.chunks_prepared,
      ai_transcription_requests: 1,
      object_storage_writes: 0,
      database_chunk_writes: 0,
      embedding_provider_calls: 0,
    });
    return;
  }

  throw new Error(`Unsupported platform job: ${jobName}`);
}


/** Preserve the established BullMQ worker contract for local development. */
export async function processPlatformJob(
  job: Job<PlatformJobData>,
  aiClient: WorkerAiServiceClient = aiServiceClient,
  notificationEmailSender: NotificationEmailSender = sendNotificationEmail,
): Promise<void> {
  await processPlatformJobEnvelope(
    { id: String(job.id), name: job.name, data: job.data },
    {
      // Lightweight legacy BullMQ job fixtures may omit this runtime field.
      // Treat an absent value as the first delivery; explicit invalid values
      // still reach the queue-neutral processor and fail its strict check.
      attemptsMade: job.attemptsMade ?? 0,
      updateProgress: (progress) => job.updateProgress(progress),
    },
    { aiClient, notificationEmailSender },
  );
}

export function createPlatformWorker(
  aiClient: WorkerAiServiceClient = aiServiceClient,
  queueName: string = PLATFORM_QUEUE_NAME,
  notificationEmailSender: NotificationEmailSender = sendNotificationEmail,
): Worker<PlatformJobData> {
  configureBullMqRedisClient();
  const worker = new Worker<PlatformJobData>(
    queueName,
    (job) => processPlatformJob(job, aiClient, notificationEmailSender),
    { connection: {}, concurrency: 5 },
  );

  worker.on('ready', () => logger.info('Platform job worker is ready'));
  worker.on('error', (error) => {
    logger.error('Platform worker error', { errorName: error.name });
  });
  worker.on('completed', (job) => {
    logger.info('Platform job completed', { jobName: job.name, jobId: job.id });
  });
  worker.on('failed', (job, error) => {
    logger.error('Platform job failed', {
      jobName: job?.name,
      jobId: job?.id,
      errorName: error.name,
    });
  });

  return worker;
}
