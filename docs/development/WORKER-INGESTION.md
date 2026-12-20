# P4-5A — Synthetic ingestion worker preparation

## Scope

P4-5A adds one local BullMQ job, `ingestion.prepare.synthetic-fixture`, to the existing `vertexlearn-platform` queue. It uses the existing FastAPI ingestion extraction and chunking implementation through a private server-to-server endpoint.

This is a **preparation proof only**. It does not implement user uploads, object storage, persisted `document_chunks`, embeddings, transcription, or HLS. GAP-12 remains open, and the Gemini embedding/transcription provider flags must remain disabled.

## Fixed fixture and job identity

The only supported P4-5A fixture is `synthetic-http-lecture-v1`, embedded in `backend/src/jobs/ingestion-fixtures.ts`. The enqueue helper accepts server-side tenant/course/module/lecture UUIDs, not a file path, URL, file body, MIME type, or user-provided source classification.

The BullMQ job ID mirrors Phase 3's Python `build_ingestion_job_id`: SHA-256 of canonical JSON containing `course_id`, `lecture_id`, `source_hash`, and `tenant_id`, with the same 48-hex-character suffix. A retry or duplicate enqueue of the same scoped fixture reuses the same ID. P4-5A uses three attempts with exponential backoff starting at two seconds.

## Private FastAPI contract

`POST /_internal/v1/ai/ingestion/prepare`

Required header: `X-Internal-Service-Token`.

The request contains a fixed filename, base64-encoded fixture bytes, and server-asserted `SourceProvenance`. Only `source_type=lecture_transcript` and `classification=synthetic` are accepted. The filename cannot contain path separators. The decoded body is limited to 1 MiB.

FastAPI calls `prepare_ingestion` in memory. It returns only the deterministic job ID, SHA-256, MIME type, and segment/character/chunk counts. It never returns extracted text or chunk content.

## Redis job result

The worker stores only non-content progress metadata: status, job ID, hash, MIME type, counts, and explicit zero values for provider calls, object-storage writes and database chunk writes. The source text and prepared chunks are not included in BullMQ job data or progress.

The endpoint is private and no public Express upload/enqueue route is added. The helper is an internal code boundary for the local synthetic-fixture integration test. Any future real-upload workflow remains blocked pending GAP-12 and provider/security approval.

## Tests

- `ai-service/tests/test_ingestion_routes.py`: private authentication, synthetic-only provenance, safe response shape, filename and base64 validation.
- `backend/tests/ingestion-worker.test.ts`: canonical ID parity, server-owned fixture metadata, safe progress payload, invalid fixture/job rejection and scope isolation.
- `backend/tests/integration/ingestion-worker.test.ts`: real Redis/BullMQ enqueue, worker processing, deterministic duplicate and content-free result. Uses an injected fake AI client; the FastAPI route is independently exercised by pytest.

No migrations, dependencies, provider calls, external services or object-storage writes are introduced.
