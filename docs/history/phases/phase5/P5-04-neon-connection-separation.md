# P5-04 — Neon pooled runtime and direct migration connections

**Status:** Local configuration patch prepared; owner-side application and verification pending.

## Approved connection contract

- `DATABASE_URL` is the production application/runtime connection and must use the Neon pooled endpoint (`-pooler` in the hostname).
- `DATABASE_MIGRATION_URL` is a separate direct Neon endpoint (no `-pooler`) used only by controlled Drizzle commands.
- The production backend environment parser does not include `DATABASE_MIGRATION_URL` in `AppConfig`.
- Drizzle configuration loads dotenv and reads only database-specific variables; it no longer imports the full application environment schema or requires JWT/AI/SMTP secrets merely to run a migration.
- The API and worker containers receive `DATABASE_URL`; the controlled migration/release step receives `DATABASE_MIGRATION_URL` separately.
- Development/test keeps the existing behavior: Drizzle falls back to the current `DATABASE_URL` when no separate migration URL is supplied.
- `DATABASE_MIGRATION_URL` must never be committed, printed, placed in an image layer, or included in a patch/archive.

## Reason

Neon uses PgBouncer transaction pooling for pooled endpoints. Neon documentation recommends direct connections for schema migrations and logical backups/restore operations that need a stable PostgreSQL session. The application uses pooling; Drizzle is the sole schema migration authority and runs from a controlled release step under the Master Development Plan.

## Local verification

From `backend/`:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Unit tests prove that production runtime configuration rejects a direct/non-Neon URL, Drizzle production configuration fails closed without `DATABASE_MIGRATION_URL`, direct Neon URLs are accepted for migrations, pooled Neon URLs are rejected for migrations, and credential values are not echoed in errors.

## Production secret placement

- API/worker secret set: `DATABASE_URL` only (pooled Neon URL).
- Controlled migration step: `NODE_ENV=production` and direct `DATABASE_MIGRATION_URL` for Drizzle; the migration process does not need the API's pooled URL or application secrets.
- Do not put `DATABASE_MIGRATION_URL` in the API/worker runtime environment.

No database connection is opened and no migration is run by this patch. It changes only configuration selection and tests.
