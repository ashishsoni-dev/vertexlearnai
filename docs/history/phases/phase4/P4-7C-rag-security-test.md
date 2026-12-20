# P4-7C — AI retrieval security integration test

## Purpose

Run the AI service's real PostgreSQL retrieval isolation test against the isolated P4 test database. The test creates synthetic tenants, users, courses, modules, lectures, enrollments and vector-bearing document chunks, then verifies tenant/course scoping and role authorization against PostgreSQL + pgvector.

## Safety boundaries

- The only accepted P4 database target is `postgresql+asyncpg` on `127.0.0.1:5434`, database and username `vertexlearn_phase4_test`.
- `P4_TEST_MODE=true` and `P4_TEST_DATABASE_NAME=vertexlearn_phase4_test` are required.
- The existing P3 test selector `AI_TEST_DATABASE_URL` is deliberately unset in the P4 environment. Other Phase 3-only database tests therefore remain skipped unless run separately against their own P3 target.
- Gemini feature flags must all be explicitly `false`.
- This test performs local database operations only. It does not call Gemini, Gmail, OCI, Neon, Cloudflare Workers or any external provider. No real learner data, private course content, uploads or object-storage writes are used.
- The integration test deletes its synthetic test rows in a `finally` block.

## Run

From the repository root in a PowerShell terminal:

```powershell
. .\scripts\Set-P4TestEnvironment.ps1
.\scripts\Invoke-P4AiSecurityTests.ps1
```

The runner refuses to start if the P4 guard, database URL, legacy P3 variable, Gemini flags or Python virtual-environment path are not correct.

## Coverage

- Internal FastAPI service-token missing/invalid/configured behavior and fail-closed configuration.
- Retrieval request bounds and 1536-dimensional embedding validation.
- Mandatory tenant and course filters in compiled retrieval SQL.
- Student enrollment and approved-course checks, Instructor ownership, and Admin denial.
- Real PostgreSQL retrieval isolation across two tenants and three courses, including same-tenant cross-course denial, cross-tenant mismatch returning no rows, and optional module scoping.

## Interpretation

A passing run provides evidence for this AI retrieval boundary and its database scoping under the local P4 test environment. It is not a full security certification, penetration test, production test, or verification of deployed cloud infrastructure.
