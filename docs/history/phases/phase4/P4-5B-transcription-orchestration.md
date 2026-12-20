# P4-5B — Synthetic lecture transcription orchestration proof

## Purpose and boundary

This slice wires the existing private Phase 3 transcription contract into the existing Node/BullMQ worker and then passes the returned transcript to the existing in-memory extraction/chunking endpoint. It implements the orchestration contract required by FR-A3 and the Phase 3 handover.

It is a **synthetic transport/orchestration proof only**. The only enqueueable input is an immutable one-second silent WAV generated in code. It contains no speech. Tests inject a fake private AI client and fake transcript; they do not call Gemini. The production transcription flag `AI_GEMINI_TRANSCRIPTION_ENABLED` remains disabled. The existing FastAPI route returns 503 when disabled, and no configuration change in this patch enables it.

No public Express endpoint, browser upload, user-supplied file, object-storage write, transcript persistence, `document_chunks` insert, embedding, external provider call, schema migration or Phase 5 deployment is added.

## Queue and idempotency

- Job: `transcription.prepare.synthetic-fixture` on the existing `vertexlearn-platform` BullMQ queue.
- Queue ID is deterministic across fixture hash, tenant, course, module, lecture and server-asserted actor.
- Retries are bounded to three attempts with exponential backoff.
- Each BullMQ attempt gets its own deterministic `context.request_id` so P3's durable transcription quota ledger never reuses a settled/unknown attempt idempotency key. The request ID remains within P3's 64-character contract.
- The helper is an internal code boundary only. Any future API caller must authenticate and reload the actor, confirm Instructor/Admin authority over the exact course, module and lecture, and create the trusted queue fields server-side. The browser must never construct this job payload or attestation.

## Processing sequence

1. Worker validates strict job fields, fixed fixture ID and recomputed deterministic queue ID before calling FastAPI.
2. Worker constructs `InternalRequestContext` from the server-owned job scope and asserts `source_classification=synthetic` and `gemini_free_data_boundary_verified=true` only for this in-repository synthetic fixture.
3. Backend-only `AiServiceClient` calls `POST /_internal/v1/ai/ingestion/lectures/transcriptions`, carrying the internal service token. It uses bounded 305-second timeout and 2.2 MB bounded response parsing to accommodate the P3 maximum 300-second model timeout and the 500,000-character transcript contract.
4. Worker verifies tenant/course/module/lecture, source title/classification, source audio SHA-256 and non-empty transcript.
5. Worker sends transcript bytes to the existing private `/ingestion/prepare` path through `AiServiceClient.prepareIngestion`, with synthetic lecture-transcript provenance. It verifies the Phase 3 deterministic ingestion job ID, source hash and `text/plain` result.
6. Redis progress contains hashes, counts and zero storage/database/embedding write counters only. It never contains audio bytes or transcript text.

## Verification coverage

- `backend/tests/ai-service-client.test.ts`: private route, internal token, request ID, strict response contract and safe scope rejection.
- `backend/tests/transcription-worker.test.ts`: deterministic identity, attempt-specific request IDs, exact trusted context, transcript-to-ingestion handoff, content-free progress and fail-closed scope/fixture validation.
- `backend/tests/integration/transcription-worker.test.ts`: real isolated BullMQ/Redis queue lifecycle with a fake AI client, deterministic duplicate enqueue and explicit zero write counters.
- `ai-service/tests/test_transcription.py`: existing P3 private authentication, disabled-by-default 503, injected-runtime route, mocked provider and quota guard tests.

The Node BullMQ integration test uses a fake AI client intentionally. It proves queue/worker orchestration, not FastAPI network interoperability, live Gemini access, provider quota consumption, or speech-recognition quality. Those remain blocked until the owner independently verifies the current account, model eligibility, billing-disabled state, data terms and current quota snapshot. GAP-12 remains open.
