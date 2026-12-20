import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Job } from 'bullmq';
import type { LectureTranscriptionResponse, PreparedIngestionResponse } from '../src/ai/ai-service-client.js';
import { getSyntheticTranscriptionFixture, SYNTHETIC_TRANSCRIPTION_FIXTURE_ID } from '../src/jobs/transcription-fixtures.js';
import { processPlatformJob } from '../src/jobs/worker.js';
import {
  syntheticTranscriptionFixtureJobId,
  TRANSCRIPTION_PREPARE_FIXTURE_JOB,
  type PlatformJobData,
  type SyntheticTranscriptionFixtureJobData,
} from '../src/jobs/queue.js';

const ids = {
  tenantId: '00000000-0000-4000-8000-000000000001',
  courseId: '00000000-0000-4000-8000-000000000002',
  moduleId: '00000000-0000-4000-8000-000000000003',
  lectureId: '00000000-0000-4000-8000-000000000004',
  requestedByUserId: '00000000-0000-4000-8000-000000000005',
  requestedByRole: 'instructor' as const,
};
const syntheticTranscript = 'A synthetic test transcript for verifying private transcription orchestration and chunk preparation.';

function makeJob(
  data: unknown,
  jobId: string,
  attemptsMade = 0,
  updateProgress: (value: unknown) => Promise<void> = async () => undefined,
): Job<PlatformJobData> {
  return {
    name: TRANSCRIPTION_PREPARE_FIXTURE_JOB,
    data,
    id: jobId,
    attemptsMade,
    updateProgress,
  } as unknown as Job<PlatformJobData>;
}

function makeTranscription(data: {
  jobId: string;
  audioHash: string;
  transcript?: string;
}): LectureTranscriptionResponse {
  return {
    tenant_id: ids.tenantId,
    course_id: ids.courseId,
    module_id: ids.moduleId,
    lecture_id: ids.lectureId,
    source_title: 'Synthetic lecture audio transport fixture',
    source_classification: 'synthetic',
    source_reference: null,
    source_sha256: data.audioHash,
    audio_duration_seconds: 1,
    transcript: data.transcript ?? syntheticTranscript,
    model_id: 'gemini-3.5-transcribe',
    provider_input_tokens: 25,
  };
}

function expectedTranscriptIngestionJobId(transcript: string): { jobId: string; hash: string } {
  const hash = createHash('sha256').update(Buffer.from(transcript, 'utf8')).digest('hex');
  const identity = JSON.stringify({
    course_id: ids.courseId,
    lecture_id: ids.lectureId,
    source_hash: hash,
    tenant_id: ids.tenantId,
  });
  return { jobId: `aiingest_${createHash('sha256').update(identity).digest('hex').slice(0, 48)}`, hash };
}

const baseData: SyntheticTranscriptionFixtureJobData = {
  ...ids,
  fixtureId: SYNTHETIC_TRANSCRIPTION_FIXTURE_ID,
};

test('synthetic transcription queue identity is deterministic and isolated by tenant, course, lecture and actor', () => {
  const base = syntheticTranscriptionFixtureJobId(ids);
  assert.match(base, /^aitranscribe_[a-f0-9]{48}$/);
  assert.equal(syntheticTranscriptionFixtureJobId(ids), base);
  assert.notEqual(syntheticTranscriptionFixtureJobId({ ...ids, tenantId: randomUUID() }), base);
  assert.notEqual(syntheticTranscriptionFixtureJobId({ ...ids, courseId: randomUUID() }), base);
  assert.notEqual(syntheticTranscriptionFixtureJobId({ ...ids, moduleId: randomUUID() }), base);
  assert.notEqual(syntheticTranscriptionFixtureJobId({ ...ids, lectureId: randomUUID() }), base);
  assert.notEqual(syntheticTranscriptionFixtureJobId({ ...ids, requestedByUserId: randomUUID() }), base);
  assert.notEqual(syntheticTranscriptionFixtureJobId({ ...ids, requestedByRole: 'admin' }), base);
});

test('worker transcribes the fixed synthetic WAV then prepares transcript chunks without storing content', async () => {
  const fixture = getSyntheticTranscriptionFixture(SYNTHETIC_TRANSCRIPTION_FIXTURE_ID);
  const audioHash = createHash('sha256').update(fixture.audioWav).digest('hex');
  const queueJobId = syntheticTranscriptionFixtureJobId(ids);
  const transcriptIdentity = expectedTranscriptIngestionJobId(syntheticTranscript);
  let transcriptionRequest: unknown;
  let ingestionRequest: unknown;
  let progress: unknown;

  await processPlatformJob(makeJob(baseData, queueJobId, 0, async (value) => { progress = value; }), {
    async transcribeLecture(input, requestId) {
      transcriptionRequest = { input, requestId };
      return makeTranscription({ jobId: queueJobId, audioHash });
    },
    async prepareIngestion(input, requestId) {
      ingestionRequest = { input, requestId };
      return {
        job_id: transcriptIdentity.jobId,
        source_hash: transcriptIdentity.hash,
        source_type: 'lecture_transcript',
        classification: 'synthetic',
        mime_type: 'text/plain',
        segments_extracted: 2,
        characters_extracted: syntheticTranscript.length,
        chunks_prepared: 1,
      } satisfies PreparedIngestionResponse;
    },
  });

  const transcribeCaptured = transcriptionRequest as { input: Record<string, unknown>; requestId: string };
  const context = transcribeCaptured.input.context as Record<string, unknown>;
  assert.equal(transcribeCaptured.requestId, context.request_id);
  assert.equal(context.tenant_id, ids.tenantId);
  assert.equal(context.user_id, ids.requestedByUserId);
  assert.equal(context.role, 'instructor');
  assert.equal(context.course_id, ids.courseId);
  assert.equal(context.module_id, ids.moduleId);
  assert.equal(context.lecture_id, ids.lectureId);
  assert.equal(transcribeCaptured.input.source_classification, 'synthetic');
  assert.equal(transcribeCaptured.input.gemini_free_data_boundary_verified, true);
  assert.equal(transcribeCaptured.input.audio_wav_base64, fixture.audioWav.toString('base64'));

  const preparedCaptured = ingestionRequest as { input: Record<string, unknown>; requestId: string };
  assert.equal(preparedCaptured.requestId, transcriptIdentity.jobId);
  assert.equal(preparedCaptured.input.file_name, 'synthetic-lecture-transcript.txt');
  assert.equal(preparedCaptured.input.source_bytes_base64, Buffer.from(syntheticTranscript, 'utf8').toString('base64'));
  assert.deepEqual(preparedCaptured.input.provenance, {
    tenant_id: ids.tenantId,
    course_id: ids.courseId,
    module_id: ids.moduleId,
    lecture_id: ids.lectureId,
    source_type: 'lecture_transcript',
    classification: 'synthetic',
    source_title: fixture.sourceTitle,
  });

  assert.deepEqual(progress, {
    status: 'prepared',
    transcription_job_id: queueJobId,
    transcription_request_id: transcribeCaptured.requestId,
    ingestion_job_id: transcriptIdentity.jobId,
    audio_source_hash: audioHash,
    transcript_hash: transcriptIdentity.hash,
    audio_duration_seconds: 1,
    transcript_characters: syntheticTranscript.length,
    model_id: 'gemini-3.5-transcribe',
    provider_input_tokens: 25,
    segments_extracted: 2,
    chunks_prepared: 1,
    ai_transcription_requests: 1,
    object_storage_writes: 0,
    database_chunk_writes: 0,
    embedding_provider_calls: 0,
  });
  assert.equal(JSON.stringify(progress).includes(syntheticTranscript), false);
  assert.equal(JSON.stringify(progress).includes(fixture.audioWav.toString('base64')), false);
});

test('worker uses a distinct request identity per BullMQ attempt for durable quota idempotency', async () => {
  const fixture = getSyntheticTranscriptionFixture(SYNTHETIC_TRANSCRIPTION_FIXTURE_ID);
  const audioHash = createHash('sha256').update(fixture.audioWav).digest('hex');
  const queueJobId = syntheticTranscriptionFixtureJobId(ids);
  const requests: string[] = [];
  const transcriptJob = expectedTranscriptIngestionJobId(syntheticTranscript);
  const fakeClient = {
    async transcribeLecture(_input: unknown, requestId: string) {
      requests.push(requestId);
      return makeTranscription({ jobId: queueJobId, audioHash });
    },
    async prepareIngestion() {
      return {
        job_id: transcriptJob.jobId, source_hash: transcriptJob.hash,
        source_type: 'lecture_transcript' as const, classification: 'synthetic' as const,
        mime_type: 'text/plain' as const, segments_extracted: 1,
        characters_extracted: syntheticTranscript.length, chunks_prepared: 1,
      };
    },
  };
  await processPlatformJob(makeJob(baseData, queueJobId, 0), fakeClient);
  await processPlatformJob(makeJob(baseData, queueJobId, 1), fakeClient);
  assert.notEqual(requests[0], requests[1]);
  assert.match(requests[0] ?? '', /^aitranscribe_[a-f0-9]{48}$/);
  assert.match(requests[1] ?? '', /^aitranscribe_[a-f0-9]{48}$/);
});

test('worker fails closed before transcription for altered identity, unsupported fixture or untrusted fields', async () => {
  const queueJobId = syntheticTranscriptionFixtureJobId(ids);
  let calls = 0;
  const noCall = {
    async transcribeLecture() { calls += 1; throw new Error('must not call'); },
    async prepareIngestion() { throw new Error('must not call'); },
  };
  await assert.rejects(processPlatformJob(makeJob(baseData, `aitranscribe_${'0'.repeat(48)}`), noCall), /identity did not match/);
  await assert.rejects(processPlatformJob(makeJob({ ...baseData, fixtureId: 'arbitrary' }, queueJobId), noCall));
  await assert.rejects(processPlatformJob(makeJob({ ...baseData, audioBytesBase64: 'private' }, queueJobId), noCall));
  await assert.rejects(processPlatformJob(makeJob({ ...baseData, requestedByRole: 'student' }, queueJobId), noCall));
  assert.equal(calls, 0);
});

test('worker rejects cross-scope transcription responses and never prepares their transcript', async () => {
  const fixture = getSyntheticTranscriptionFixture(SYNTHETIC_TRANSCRIPTION_FIXTURE_ID);
  const audioHash = createHash('sha256').update(fixture.audioWav).digest('hex');
  const queueJobId = syntheticTranscriptionFixtureJobId(ids);
  let prepareCalls = 0;
  await assert.rejects(processPlatformJob(makeJob(baseData, queueJobId), {
    async transcribeLecture() {
      return { ...makeTranscription({ jobId: queueJobId, audioHash }), tenant_id: randomUUID() };
    },
    async prepareIngestion() { prepareCalls += 1; throw new Error('must not run'); },
  }), /outside the trusted synthetic fixture scope/);
  assert.equal(prepareCalls, 0);
});
