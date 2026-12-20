import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Queue, QueueEvents } from 'bullmq';
import type { AiServiceClient } from '../../src/ai/ai-service-client.js';
import { enqueueSyntheticIngestionFixture, type PlatformJobData } from '../../src/jobs/queue.js';
import { createPlatformWorker } from '../../src/jobs/worker.js';

const timeoutMs = 15_000;

test('P4-5A synthetic ingestion fixture is queued, processed once and exposes no source content', async () => {
  const scope = {
    tenantId: randomUUID(),
    courseId: randomUUID(),
    moduleId: randomUUID(),
    lectureId: randomUUID(),
  };
  let serviceCalls = 0;
  let receivedRequest: Record<string, unknown> | null = null;
  const aiClient: Pick<AiServiceClient, 'prepareIngestion'> = {
    async prepareIngestion(input, requestId) {
      serviceCalls += 1;
      receivedRequest = { ...input, requestId };
      return {
        job_id: requestId,
        source_hash: '5344b36b2da8a150f78a9087447b4d088f385a46cd270f7a983a9a2751458227',
        source_type: 'lecture_transcript' as const,
        classification: 'synthetic' as const,
        mime_type: 'text/vtt' as const,
        segments_extracted: 3,
        characters_extracted: 254,
        chunks_prepared: 3,
      };
    },
  };

  const queueName = `vertexlearn-ingestion-test-${randomUUID()}`;
  const worker = createPlatformWorker(aiClient, queueName);
  const queue = new Queue<PlatformJobData>(queueName, { connection: {} });
  let events: QueueEvents | null = null;
  let jobId: string | null = null;
  try {
    await worker.waitUntilReady();
    events = new QueueEvents(queueName, { connection: {} });
    await events.waitUntilReady();

    jobId = await enqueueSyntheticIngestionFixture(scope, queue);
    const job = await queue.getJob(jobId);
    assert.ok(job, 'BullMQ must persist the synthetic ingestion fixture job.');
    assert.equal(job.name, 'ingestion.prepare.synthetic-fixture');
    await job.waitUntilFinished(events, timeoutMs);

    const completedJob = await queue.getJob(jobId);
    assert.ok(completedJob);
    const progress = completedJob.progress as Record<string, unknown>;
    assert.equal(progress.status, 'prepared');
    assert.equal(progress.job_id, jobId);
    assert.equal(progress.chunks_prepared, 3);
    assert.equal(progress.provider_calls, 0);
    assert.equal(progress.object_storage_writes, 0);
    assert.equal(progress.database_chunk_writes, 0);
    assert.equal(JSON.stringify(progress).includes('HTTP requests contain'), false);
    assert.equal(serviceCalls, 1);
    assert.ok(receivedRequest);
    assert.equal(receivedRequest.requestId, jobId);

    const duplicateId = await enqueueSyntheticIngestionFixture(scope, queue);
    assert.equal(duplicateId, jobId, 'The same scoped fixture must reuse its deterministic ID.');
    assert.equal(serviceCalls, 1, 'Re-enqueueing a completed deterministic job must not process it again.');
  } finally {
    if (events) await events.close();
    await worker.close();
    if (jobId) await queue.remove(jobId).catch(() => undefined);
    await queue.close();
  }
});
