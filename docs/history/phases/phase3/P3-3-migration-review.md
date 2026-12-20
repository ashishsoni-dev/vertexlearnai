# P3-3 Migration Review

## Review outcome

The submitted migrations are correctly ordered:

1. `0005_enable_pgvector_extension.sql` enables the `vector` extension.
2. `0006_phase3_ai_schema.sql` creates the Phase 3 AI schema and its indexes/constraints.

The AI schema adds five tables: `ai_chat_messages`, `ai_chat_sessions`, `document_chunks`, `flashcards`, and `study_plans`. It also adds quiz provenance fields and the composite keys needed for tenant-safe foreign keys. `document_chunks.embedding` is `vector(1536)` and has an IVFFlat cosine index, consistent with the approved 1536-dimensional schema decision.

The submitted 0006 migration unnecessarily dropped and recreated two existing Phase 2 moderation CHECK constraints (`discussion_posts_hidden_state_check` and `content_reports_review_state_check`) with the same expressions. This reviewed copy removes those four unrelated statements to avoid touching Phase 2 moderation constraints during P3-3. All AI schema statements remain unchanged.

## pgvector runtime requirement

At the time of this Phase 3 review, the default `compose.yaml` used `postgres:17.12-bookworm`, which did not include the pgvector extension binaries. The `0005` migration could not run against that image unless pgvector was separately installed. The accompanying `compose.phase3-test.yaml` starts a separate, isolated PostgreSQL 17 + pgvector test service on `127.0.0.1:5433` with a dedicated named volume.

**Current repository status (4 December 2026): resolved.** The default `compose.yaml` now uses `pgvector/pgvector:0.8.7-pg17-bookworm`, matching the PostgreSQL 17 + pgvector version used by the Phase 4 test stack. The standard local development database can therefore provide the extension required by migrations `0005` and `0006`; the separate test stacks remain isolated and unchanged.

## Safety

- Do not run migrations against the normal development database for this verification.
- Do not run `docker compose down -v`.
- Keep `.env` private. Set `DATABASE_URL` only in the current CMD session to point at the isolated test DB.
- Keep the test container/volume until P3-3 review is accepted; later cleanup can be explicit.
