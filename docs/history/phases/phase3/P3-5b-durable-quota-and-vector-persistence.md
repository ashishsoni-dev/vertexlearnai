# P3-5b — Durable quota ledger and vector persistence

## Data model

`provider_quota_buckets` stores one counter row for each provider/model/project-scope/metric/window. RPM and TPM windows are UTC minutes; RPD windows are Pacific-time calendar days, including daylight-saving transitions. Rows store the dashboard policy fingerprint, verified-at/valid-until timestamps and source label so a changed or stale snapshot cannot silently reset usage.

`provider_quota_reservations` stores the idempotency key and references the RPM, TPM and RPD buckets used for a provider attempt. A stuck `reserved` row is intentionally conservative: an interrupted process cannot know whether the external provider received the request, so the reservation is not automatically released.

## Transaction model

1. Reject missing, stale, time-zone-invalid or non-current policy snapshots.
2. Require the current policy to have been verified on the current Pacific-time quota day before opening a new RPD bucket.
3. Create or lock RPM, RPD and TPM buckets in a single globally consistent order.
4. Reject a mismatched policy fingerprint inside an active window.
5. Check projected usage against the 60% hard stop, record 50% warning metrics, and increment reserved counters.
6. Insert the stable idempotency key in the same transaction. The unique index is the final race guard across scopes.
7. After a provider response, persist the vector and settle the reservation in the same transaction. If the provider outcome is unknown, conservatively settle the estimate and mark the reservation unknown.

All database errors are translated to safe service errors; SQL details are not returned to request callers. No retry is performed automatically after an uncertain provider result or persistence failure.

## Vector persistence

The repository only writes prepared content classified as synthetic, public or licensed. The unique source/chunk key is `(tenant_id, course_id, lecture_id, source_hash, chunk_index)`. Every lookup includes tenant, course and lecture scope, source hash, chunk index and embedding model. Embeddings remain exactly 1536 dimensions. The SQLAlchemy mapping is DML-only; Drizzle remains the sole DDL owner.

## Runtime construction

`create_persistent_embedding_runtime()` refuses to construct while `AI_GEMINI_ENABLED` is false. When enabled, it requires a current dashboard-verified quota snapshot, a secret API key, and `AI_DATABASE_URL`; it wires `PostgresQuotaLedger` and `PostgresVectorRepository`. It does not make a provider call during construction.

Keep the flag disabled during P3-5b verification. The provider's Free-tier terms and user/audience eligibility must still be confirmed before any real request is permitted.

## Verification

- Default unit run: `python -m pytest -q` (the optional PostgreSQL integration test skips unless `AI_TEST_DATABASE_URL` is set).
- Compile check: `python -m compileall -q app tests`.
- After Drizzle generates and the owner/reviewer approves the new migration, apply it only to `vertexlearn_phase3_test` on host port 5433.
- Run `tests/test_persistent_postgres.py` with `AI_TEST_DATABASE_URL=postgresql+asyncpg://...@127.0.0.1:5433/vertexlearn_phase3_test`. This test uses a fake provider and synthetic content, checks vector dimensionality, idempotency, usage settlement and concurrent reservations, and cleans up its fixtures.
