# P3-5a — Embedding provider and quota guard

## Scope

P3-5a prepares the provider boundary and quota rules. It does not enable external calls, persist vectors, or introduce database migrations.

## Provider

- Model: `gemini-embedding-2`.
- Endpoint: standard `embedContent` REST operation only.
- Requested output: 1536 dimensions.
- API key: `x-goog-api-key` header; never put it in a URL, logs, source file, or chat.
- No Batch API, paid model, paid fallback, auto-upgrade, or provider retry is included.
- Provider errors are mapped to safe error codes without logging response bodies or user content.
- The provider factory refuses to build while `AI_GEMINI_ENABLED=false`.

Google's asymmetric retrieval text format is used for document inputs: `title: <title> | text: <content>`. All returned vectors are checked for exactly 1536 finite numeric values.

## Quota guard

`QuotaPolicy` requires an explicit model-specific snapshot, timezone-aware `verified_at` and `valid_until`, and a source label. Missing, stale, expired, or timezone-invalid policy fails closed.

- Warning threshold: projected usage at 50%.
- Hard stop: do not reserve an operation that would push projected usage above 60%.
- Metrics: RPM, TPM, and RPD are checked independently.
- Daily reset: `America/Los_Angeles`.
- Estimated input tokens use a padded UTF-8 byte heuristic before the request; provider-reported token usage reconciles it after success. An unknown provider outcome keeps the estimate reserved rather than releasing usage optimistically.

The owner-provided AI Studio screenshot for `Default Gemini Project` showed Gemini Embedding 2 at 100 RPM, 30,000 TPM, and 1,000 RPD on 2026-12-01. These values are not compiled into the code; reverify and expire the policy snapshot explicitly.

## Security and privacy

Only prepared content classified as `synthetic`, `public`, or `licensed` is accepted. Do not send learner PII, private course uploads, confidential content, private assignments, or secrets to Gemini Free. No upload API or persistent source-document storage is added here.

## Test-only status

`InMemoryQuotaLedger` is single-process and marked `test_only`. It is not a production quota control. `EmbeddingService` rejects it by default; tests must explicitly opt in. This patch has no provider calls in tests: `httpx.MockTransport` supplies a synthetic response.

## P3-5b required before live enablement

1. Persist policy snapshots, reservations, settlements, and usage events in the approved PostgreSQL model using atomic transactions/locking that remain correct across workers.
2. Keep Drizzle as the only migration authority. Generate and review any migration from the Core LMS backend; do not use Alembic.
3. Add a controlled, idempotent pgvector write adapter using tenant/course/lecture provenance and the existing source/chunk uniqueness key.
4. Verify the full lifecycle against the isolated PostgreSQL 17 + pgvector 0.8.7 test database.
5. Keep `AI_GEMINI_ENABLED=false` until those checks and privacy/billing/quota revalidation pass.
