# P3-10 Final Verification Runbook (Windows CMD)

Run after installing the P3-10 documentation patch. Do not change `.env` or run migrations during these checks.

## A. Start the isolated Phase 3 PostgreSQL database

From `vertexlearnai` root:

```cmd
docker compose -f compose.phase3-test.yaml up -d
docker compose -f compose.phase3-test.yaml ps
docker compose -f compose.phase3-test.yaml exec -T postgres pg_isready -U vertexlearn_test -d vertexlearn_phase3_test
```

Wait for `healthy` and `accepting connections`.

## B. Run the complete AI-service suite with database tests enabled

From `vertexlearnai\ai-service`:

```cmd
.venv\Scripts\activate
set AI_TEST_DATABASE_URL=postgresql+asyncpg://vertexlearn_test:vertexlearn_test_only@127.0.0.1:5433/vertexlearn_phase3_test
python -m pytest -q tests/test_transcription.py
python -m pytest -q
python -m compileall -q app tests
set AI_TEST_DATABASE_URL=
```

Expected: all tests pass with the five PostgreSQL integration tests enabled. The 2 December audit-container run recorded **156 passed, 5 skipped**, but the skipped tests were the PostgreSQL integration modules because no test database URL was available there. That container also used Python 3.13.5 and a temporary external `pgvector` import shim; it is not the authoritative result. The owner must run on the project's Python 3.12 environment with the real installed dependencies and isolated port-5433 test DB, then record the actual total. Do not use the earlier 146 count as the expected total.

## C. Run final Core LMS backend checks

From `vertexlearnai\backend`:

```cmd
npm ci
npm run db:check
npm run typecheck
npm run lint
npm test
npm run build
```

`db:check` checks migration metadata only; it does not apply migrations. No `db:migrate`, `db:generate`, Python schema creation, or Alembic command is part of this final runbook.

## D. Confirm safe provider state without printing secrets

Do not run commands that print `.env` values. Confirm locally in your editor that:

- `AI_GEMINI_ENABLED=false`
- `AI_GEMINI_TUTOR_ENABLED=false`
- `AI_GEMINI_LEARNING_TOOLS_ENABLED=false`
- `AI_GEMINI_TRANSCRIPTION_ENABLED=false`

Do not disclose the service token or API key.

## E. Report back

Share only command outputs, test totals, warnings, and error messages. Redact any unexpected secret or database credential before sharing. Do not upload `.env`.
