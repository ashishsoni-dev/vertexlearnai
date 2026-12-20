import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { Queue, QueueEvents } from 'bullmq';
import type { AiServiceClient } from '../../src/ai/ai-service-client.js';
import { enqueueSyntheticTranscriptionFixture, type PlatformJobData } from '../../src/jobs/queue.js';
import { getSyntheticTranscriptionFixture, SYNTHETIC_TRANSCRIPTION_FIXTURE_ID } from '../../src/jobs/transcription-fixtures.js';
import { createPlatformWorker } from '../../src/jobs/worker.js';

const timeoutMs = 15_000;
const transcript = 'A synthetic test transcript proving the BullMQ transcription and ingestion orchestration path.';

test('P4-5B fixed synthetic audio traverses BullMQ transcription and transcript preparation without provider/storage writes', async () => {
  const scope = {
    tenantId: randomUUID(),
    courseId: randomUUID(),
    moduleId: randomUUID(),
    lectureId: randomUUID(),
    requestedByUserId: randomUUID(),
    requestedByRole: 'instructor' as const,
  };
  const fixture = getSyntheticTranscriptionFixture(SYNTHETIC_TRANSCRIPTION_FIXTURE_ID);
  const audioHash = createHash('sha256').update(fixture.audioWav).digest('hex');
  const transcriptHash = createHash('sha256').update(Buffer.from(transcript, 'utf8')).digest('hex');
  const ingestionIdentity = JSON.stringify({
    course_id: scope.courseId,
    lecture_id: scope.lectureId,
    source_hash: transcriptHash,
    tenant_id: scope.tenantId,
  });
  const ingestionJobId = `aiingest_${createHash('sha256').update(ingestionIdentity).digest('hex').slice(0, 48)}`;
  let transcriptionCalls = 0;
  let ingestionCalls = 0;
  const aiClient: Pick<AiServiceClient, 'prepareIngestion'> & Partial<Pick<AiServiceClient, 'transcribeLecture'>> = {
    async transcribeLecture(input, requestId) {
      transcriptionCalls += 1;
      assert.equal(requestId, input.context.request_id);
      assert.equal(input.context.tenant_id, scope.tenantId);
      assert.equal(input.context.course_id, scope.courseId);
      assert.equal(input.context.module_id, scope.moduleId);
      assert.equal(input.context.lecture_id, scope.lectureId);
      assert.equal(input.context.user_id, scope.requestedByUserId);
      assert.equal(input.context.role, 'instructor');
      assert.equal(input.source_classification, 'synthetic');
      assert.equal(input.gemini_free_data_boundary_verified, true);
      assert.equal(input.audio_wav_base64, fixture.audioWav.toString('base64'));
      return {
        tenant_id: scope.tenantId, course_id: scope.courseId, module_id: scope.moduleId, lecture_id: scope.lectureId,
        source_title: fixture.sourceTitle, source_classification: 'synthetic', source_reference: null,
        source_sha256: audioHash, audio_duration_seconds: 1, transcript,
        model_id: 'gemini-3.5-transcribe', provider_input_tokens: 25,
      };
    },
    async prepareIngestion(input, requestId) {
      ingestionCalls += 1;
      assert.equal(requestId, ingestionJobId);
      assert.equal(input.file_name, 'synthetic-lecture-transcript.txt');
      assert.equal(input.source_bytes_base64, Buffer.from(transcript, 'utf8').toString('base64'));
      return {
        job_id: ingestionJobId, source_hash: transcriptHash, source_type: 'lecture_transcript',
        classification: 'synthetic', mime_type: 'text/plain', segments_extracted: 2,
        characters_extracted: transcript.length, chunks_prepared: 1,
      };
    },
  };

  const queueName = `vertexlearn-transcription-test-${randomUUID()}`;
  const worker = createPlatformWorker(aiClient, queueName);
  const queue = new Queue<PlatformJobData>(queueName, { connection: {} });
  let events: QueueEvents | null = null;
  let jobId: string | null = null;
  try {
    await worker.waitUntilReady();
    events = new QueueEvents(queueName, { connection: {} });
    await events.waitUntilReady();
    jobId = await enqueueSyntheticTranscriptionFixture(scope, queue);
    const queuedJob = await queue.getJob(jobId);
    assert.ok(queuedJob);
    assert.equal(queuedJob.name, 'transcription.prepare.synthetic-fixture');
    await queuedJob.waitUntilFinished(events, timeoutMs);

    const completedJob = await queue.getJob(jobId);
    assert.ok(completedJob);
    const progress = completedJob.progress as Record<string, unknown>;
    assert.equal(progress.status, 'prepared');
    assert.equal(progress.transcription_job_id, jobId);
    assert.equal(progress.audio_source_hash, audioHash);
    assert.equal(progress.transcript_hash, transcriptHash);
    assert.equal(progress.ingestion_job_id, ingestionJobId);
    assert.equal(progress.object_storage_writes, 0);
    assert.equal(progress.database_chunk_writes, 0);
    assert.equal(progress.embedding_provider_calls, 0);
    assert.equal(JSON.stringify(progress).includes(transcript), false);
    assert.equal(JSON.stringify(progress).includes(fixture.audioWav.toString('base64')), false);
    assert.equal(transcriptionCalls, 1);
    assert.equal(ingestionCalls, 1);

    const duplicateId = await enqueueSyntheticTranscriptionFixture(scope, queue);
    assert.equal(duplicateId, jobId);
    assert.equal(transcriptionCalls, 1, 'A duplicate completed fixture must not invoke the transcriber again.');
  } finally {
    if (events) await events.close();
    await worker.close();
    if (jobId) await queue.remove(jobId).catch(() => undefined);
    await queue.close();
  }
});
