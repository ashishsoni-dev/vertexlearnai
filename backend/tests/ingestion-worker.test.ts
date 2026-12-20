import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Job } from 'bullmq';
import type { PreparedIngestionResponse } from '../src/ai/ai-service-client.js';
import { getSyntheticIngestionFixture, SYNTHETIC_INGESTION_FIXTURE_ID } from '../src/jobs/ingestion-fixtures.js';
import { processPlatformJob } from '../src/jobs/worker.js';
import {
  INGESTION_PREPARE_FIXTURE_JOB,
  syntheticIngestionFixtureJobId,
  type PlatformJobData,
  type SyntheticIngestionFixtureJobData,
} from '../src/jobs/queue.js';

const ids = {
  tenantId: '00000000-0000-4000-8000-000000000001',
  courseId: '00000000-0000-4000-8000-000000000002',
  moduleId: '00000000-0000-4000-8000-000000000003',
  lectureId: '00000000-0000-4000-8000-000000000004',
};

// Deliberately omit attemptsMade: the BullMQ adapter must preserve the legacy
// local worker contract by treating an absent attempt count as the first attempt.
function makeJob(
  data: unknown,
  jobId: string,
  updateProgress: (value: unknown) => Promise<void> = async () => undefined,
): Job<PlatformJobData> {
  return {
    name: INGESTION_PREPARE_FIXTURE_JOB,
    data,
    id: jobId,
    updateProgress,
  } as unknown as Job<PlatformJobData>;
}

function makePrepared(data: { job_id: string; source_hash: string }): PreparedIngestionResponse {
  return {
    job_id: data.job_id,
    source_hash: data.source_hash,
    source_type: 'lecture_transcript',
    classification: 'synthetic',
    mime_type: 'text/vtt',
    segments_extracted: 3,
    characters_extracted: 254,
    chunks_prepared: 3,
  };
}

test('synthetic ingestion job ID matches the Phase 3 deterministic Python identity', () => {
  const fixture = getSyntheticIngestionFixture(SYNTHETIC_INGESTION_FIXTURE_ID);
  const sourceHash = createHash('sha256').update(Buffer.from(fixture.content, 'utf8')).digest('hex');
  const jobId = syntheticIngestionFixtureJobId(ids);
  assert.equal(sourceHash, '5344b36b2da8a150f78a9087447b4d088f385a46cd270f7a983a9a2751458227');
  assert.equal(jobId, 'aiingest_37cbb915adbf5bb8f62fd7cec5f978b67d261f37a7a6b1ed');
});

test('worker sends server-owned synthetic provenance and stores only preparation metadata', async () => {
  const data: SyntheticIngestionFixtureJobData = { ...ids, fixtureId: SYNTHETIC_INGESTION_FIXTURE_ID };
  const jobId = syntheticIngestionFixtureJobId(ids);
  const fixture = getSyntheticIngestionFixture(data.fixtureId);
  const sourceHash = createHash('sha256').update(Buffer.from(fixture.content, 'utf8')).digest('hex');
  let captured: unknown;
  let progress: unknown;

  await processPlatformJob(makeJob(data, jobId, async (value) => { progress = value; }), {
    async prepareIngestion(input, requestId) {
      captured = { input, requestId };
      return makePrepared({ job_id: jobId, source_hash: sourceHash });
    },
  });

  assert.deepEqual(captured, {
    input: {
      file_name: 'synthetic-http-lecture.vtt',
      source_bytes_base64: Buffer.from(fixture.content, 'utf8').toString('base64'),
      provenance: {
        tenant_id: ids.tenantId,
        course_id: ids.courseId,
        module_id: ids.moduleId,
        lecture_id: ids.lectureId,
        source_type: 'lecture_transcript',
        classification: 'synthetic',
        source_title: 'Synthetic HTTP fundamentals lecture',
      },
    },
    requestId: jobId,
  });
  assert.deepEqual(progress, {
    status: 'prepared',
    job_id: jobId,
    source_hash: sourceHash,
    mime_type: 'text/vtt',
    segments_extracted: 3,
    characters_extracted: 254,
    chunks_prepared: 3,
    provider_calls: 0,
    object_storage_writes: 0,
    database_chunk_writes: 0,
  });
  assert.equal(JSON.stringify(progress).includes(fixture.content), false);
});

test('worker fails closed for an altered deterministic job ID without calling FastAPI', async () => {
  const data: SyntheticIngestionFixtureJobData = { ...ids, fixtureId: SYNTHETIC_INGESTION_FIXTURE_ID };
  let called = false;
  await assert.rejects(
    processPlatformJob(makeJob(data, `aiingest_${'0'.repeat(48)}`), {
      async prepareIngestion() { called = true; throw new Error('must not run'); },
    }),
    /identity did not match/,
  );
  assert.equal(called, false);
});

test('worker rejects unsupported fixture IDs and unknown job fields', async () => {
  const valid: SyntheticIngestionFixtureJobData = { ...ids, fixtureId: SYNTHETIC_INGESTION_FIXTURE_ID };
  const unknownFixture = { ...valid, fixtureId: 'arbitrary-path' };
  const withInjectedData = { ...valid, sourceBytes: 'private upload bytes' };
  const jobId = syntheticIngestionFixtureJobId(ids);
  const noCall = { async prepareIngestion() { throw new Error('must not run'); } };

  await assert.rejects(processPlatformJob(makeJob(unknownFixture, jobId), noCall));
  await assert.rejects(processPlatformJob(makeJob(withInjectedData, jobId), noCall));
});

test('fixture identities remain isolated across tenant, course and lecture boundaries', () => {
  const base = syntheticIngestionFixtureJobId(ids);
  assert.notEqual(syntheticIngestionFixtureJobId({ ...ids, tenantId: randomUUID() }), base);
  assert.notEqual(syntheticIngestionFixtureJobId({ ...ids, courseId: randomUUID() }), base);
  assert.notEqual(syntheticIngestionFixtureJobId({ ...ids, lectureId: randomUUID() }), base);
});
