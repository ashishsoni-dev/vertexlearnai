# P3-6 — Retrieval and security

## Scope

This package implements the private AI service's PostgreSQL/pgvector retrieval core and a second authorization check. It does not add a browser route, chat generation, a relevance threshold, or a database migration.

## Authorization

- Express remains the public authentication and authorization boundary. The browser must never call FastAPI or provide trusted identity claims directly.
- FastAPI continues to require the internal service token on private routes.
- Before retrieval, the AI service checks the server-asserted context against the existing Core LMS tables:
  - Student: the course must be approved and the student must have an enrollment in the same tenant and course.
  - Instructor: `courses.tenant_id`, `courses.id`, and `courses.instructor_id` must match the asserted context.
  - Admin: denied on the AI Tutor retrieval path.
- Unauthorized requests fail before the vector search. The error does not disclose whether a different tenant's course exists.

## Retrieval

- Every vector search filters on both `document_chunks.tenant_id` and `document_chunks.course_id`.
- `module_id` and `lecture_id` are additional optional narrowing filters from the trusted server context.
- Only non-null vectors created with the configured `gemini-embedding-2` model are considered.
- Query vectors must be exactly 1536 finite values and non-zero.
- Cosine distance is ordered ascending; results return similarity (`1 - distance`) plus chunk content and citation coordinates.
- `top_k` is bounded to 1–10 (default 5).
- Lecture title is joined using tenant, module and lecture identifiers; citation metadata is not looked up by an unscoped ID.

## Deliberate non-decisions

The PRD does not specify a numeric minimum similarity threshold. This package does not invent one. It returns ranked similarities. P3-7 must handle an empty retrieval result as no-context; any numerical relevance cutoff should be explicitly decided rather than silently guessed.

## Schema and migrations

`app/db/schema.py` adds read-only SQLAlchemy Core mappings for existing `tenants`, `users`, `courses`, `modules`, `lectures` and `enrollments` tables. These mappings do not create or alter schema. Drizzle remains the only migration authority. No SQL migration is required for P3-6.

## Verification

Unit/security tests:

```cmd
python -m pytest -q tests\test_retrieval_security.py
```

PostgreSQL integration test (synthetic rows only; strict guard permits only the isolated localhost test database):

```cmd
set AI_TEST_DATABASE_URL=postgresql+asyncpg://vertexlearn_test:vertexlearn_test_only@127.0.0.1:5433/vertexlearn_phase3_test
python -m pytest -q tests\test_retrieval_postgres.py
```

Full suite with both P3-5b and P3-6 PostgreSQL integration tests enabled:

```cmd
python -m pytest -q
python -m compileall -q app tests
set AI_TEST_DATABASE_URL=
```

The integration test creates uniquely named synthetic tenant/user/course/module/lecture rows and deletes its test rows in `finally`. It does not call Gemini.

## Phase boundary

P3-7 will add grounded Tutor orchestration and citations/no-context response behavior using this retrieval core. Frontend wiring, Express public API integration and end-to-end browser flows remain Phase 4.
