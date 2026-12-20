# P2-2 — Database and Migrations

**Checkpoint:** P2-2 — Core PostgreSQL schema, Drizzle migrations and reference seed
**Status:** Schema, committed migration and repeatable seed verified in the owner environment (22 November 2026).

## What this checkpoint adds

- Drizzle ORM using the existing `pg` connection pool.
- Drizzle Kit as the only migration tool.
- UUID primary keys, tenant-scoped records, foreign keys, unique constraints, check constraints and query indexes.
- Core LMS tables for identity, courses, learning records, assessments, outcomes, communication and audit history.
- One repeatable default-tenant and role seed.
- Database integration tests for table creation, repeatable seed behaviour and tenant-safe foreign keys.

## Approved tenant model

GAP-01 is approved for this implementation. The seed creates one default tenant named `VertexLearn AI` with slug `vertexlearn-ai`. Tenant-owned rows include `tenant_id`. Cross-tenant relationships are also protected by composite foreign keys. Roles are shared definitions; user-role assignments are scoped to a tenant.

The backend must still apply tenant filters in every service query and must never accept an arbitrary tenant ID from a public request. Service enforcement is implemented in later P2 checkpoints.

## Files

- `backend/drizzle.config.ts`
- `backend/src/db/client.ts`
- `backend/src/db/seed.ts`
- `backend/src/db/schema/`
- `backend/tests/integration/database.test.ts`
- `backend/package.json`
- `backend/src/config/database.ts`
- `backend/src/server.ts`
- `backend/README.md`
- `docs/database/ERD.md`

## Apply the committed migration history

Run from `backend/` in CMD after updating dependencies:

```cmd
npm ci
npm run db:migrate
npm run db:seed
npm run db:check
npm run test:db
```

The initial migration is already committed under `backend/drizzle/`; clean setup applies it with `db:migrate`. Do not run `db:generate` during ordinary setup. Use `npm run db:generate` only after an intentional TypeScript schema change, then review and commit the generated SQL and migration metadata. Do not use `drizzle-kit push`; the committed migration history is the record of schema changes.

## GAP-02 payment-record schema extension

The approved GAP-02 interpretation is recorded in `PRD-GAP-DECISION-REGISTER.md`. The GAP-02 patch adds migration `0004_payment_records` for the PRD `payments` entity after the threaded-discussion, report-moderation and course-rating migrations. It stores tenant, user, course, positive decimal amount, `success`/`failed`/`refunded` status and creation time. Tenant-safe foreign keys bind the payment row to a User and Course in the same tenant.

Owner-run migration and integration-test verification is pending. The table itself does not verify provider authenticity. It has no client-facing write API and is not populated by the application seed. Any future separately approved payment-provider integration must verify a transaction before inserting a record.

## Scope exclusions

No checkout, payment processing, subscription, payout or payment-write API is added. Course prices remain informational and paid-course enrollment stays blocked with `PAYMENT_REQUIRED`. No sample or fabricated application/demo payment rows are seeded. No AI/RAG tables or vector extension are added in P2-2.

## Owner verification (22 November 2026)

The owner verified both the existing development database and a separate temporary empty database:

- `npm run db:check` completed with Drizzle's “Everything's fine” result.
- The committed migration applied successfully to a newly created empty database named `vertexlearn_p2_10_verify`.
- `npm run db:seed` was run twice against that fresh database. Both runs succeeded and returned the same default tenant ID, confirming repeatable seed behavior.
- `npm run test:db` passed against the fresh database: 14 tests, 14 passed, 0 failed.
- The temporary verification database was then dropped. A PostgreSQL query confirmed that `vertexlearn_dev` remained and `vertexlearn_p2_10_verify` no longer existed.

This is the recorded evidence for empty-database migration, repeatable seed, integration tests and cleanup. No hosted database or paid service was required.
