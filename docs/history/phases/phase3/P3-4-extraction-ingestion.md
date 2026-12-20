# P3-4 — Extraction and ingestion preparation

## Scope delivered

- Local text extraction from PDF (`pypdf`), PPTX (`python-pptx`), plain text transcripts, WebVTT and SRT.
- PDF page numbers, PPTX slide numbers, and transcript cue start timestamps are preserved as source provenance.
- UTF-8, line endings, Unicode and whitespace are normalized deterministically.
- SHA-256 source hashing and a scope-specific, BullMQ-safe deterministic job ID make repeated requests identifiable.
- Text is split into deterministic bounded chunks while retaining page/timestamp provenance. P3-5 owns embeddings and database vector writes.
- Audio/video audio-track extraction uses FFmpeg to create mono 16 kHz PCM WAV. The P3 transcription adapter accepts this WAV output and returns a verbatim transcript through a private FastAPI route. The adapter uses stateless inline audio input, a model-specific durable quota reservation/settlement, and fail-closed response validation. Gemini transcription remains disabled until its actual project quota and privacy gates are verified.
- Private/unclassified source material is not representable in the provenance contract. Public and licensed sources require a reference. Tests use synthetic fixtures only.

## Explicit boundaries

- This package prepares extracted text/chunks in memory. It does not expose a browser upload route, fetch URLs, persist source files, or write PostgreSQL rows. A separate transcription adapter can call Gemini only when explicitly enabled after the complete project quota/privacy preflight; all Gemini flags remain disabled by default.
- GAP-12 remains open: do not ingest real private course uploads or assignment files. Use only synthetic, public, or licensed non-confidential fixtures for this phase's tests.
- `job_id` is intended for the existing Node/BullMQ queue's `jobId` option. BullMQ remains the job-state owner; do not add Celery or a second queue. The P2 queue worker is not changed in this checkpoint.
- Audio extraction is implemented behind a local FFmpeg adapter. P3 now includes a separate quota-guarded Gemini 3.5 Transcribe adapter and private internal route. The adapter does not enable the provider or perform a live provider call by default. It accepts only synthetic/public/licensed non-confidential source classification, uses inline audio data (no Files API persistence), and requires a separate dashboard-verified RPM/TPM/RPD snapshot before any call. The Express/BullMQ orchestration and persistence of returned transcript/chunks remain Phase 4 integration work.
- OCR/scanned-image PDF extraction is not included. PDFs without extractable text fail closed; do not silently OCR.

## P3-3 schema mapping

`PreparedIngestion` maps to `document_chunks`: tenant/course/module/lecture scope, source type/hash, chunk index/content, page/timestamp fields, and metadata (`source_title`, `source_type`, `mime_type`, `original_hash`, `source_reference`). The existing unique index `(tenant_id, course_id, lecture_id, source_hash, chunk_index)` is the database idempotency guard when chunks are persisted.

P3-5 will add dimension-validated embeddings and controlled vector writes.

## Technical defaults

- Chunk size: 1,200 characters; overlap: 150 characters.
- Chunks never cross PDF pages, PPTX slides or transcript cues.
- PDF page/PPTX slide ceiling: 500 per document.
- Audio extraction: mono, 16 kHz, signed 16-bit PCM WAV, no shell invocation, 120-second default timeout.

These are implementation defaults, not new PRD requirements.

## Audio transcription adapter

- Private route: `POST /_internal/v1/ai/ingestion/lectures/transcriptions` (requires `X-Internal-Service-Token`).
- Trusted Express context must include the tenant, user, role, course, module, lecture and request ID. Instructor/Admin callers are accepted only through the private server-to-server boundary; Express remains responsible for actual ownership/permission checks. The request also requires `gemini_free_data_boundary_verified=true`, which Express may set only after confirming that the source is synthetic or public/licensed, non-confidential, and contains no prohibited learner personal/private data. This is a trusted server attestation, not a browser-supplied checkbox.
- Audio must be mono, 16 kHz, signed 16-bit PCM WAV. Public/licensed sources require a provenance reference. The audio file is sent inline and statelessly to avoid Gemini Files API temporary file retention.
- Transcription model quota must be separately verified; the service reserves estimated input tokens before the call and settles actual usage or conservatively retains the reservation when usage is unknown. The local adapter enforces a 50 MiB raw WAV limit so inline base64 requests stay below the documented 100 MB payload ceiling; this is stricter than the model’s one-hour duration limit.
- Gemini Free is not confidential-data processing: real student information and private/confidential course content remain prohibited.

## Verification

From `vertexlearnai\ai-service` with Python 3.12 activated:

```cmd
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

Tests create PDF/PPTX/transcript fixtures in memory and make no provider calls. FFmpeg is mocked in tests; installing FFmpeg is required only for a real permitted audio extraction.

`PreparedIngestion.job_state` provides the initial waiting state and the deterministic job ID. The actual durable state transitions remain owned by the existing BullMQ queue when the P3 worker adapter is connected; this extraction module does not create a second queue or pretend its in-memory receipt is persistent.
