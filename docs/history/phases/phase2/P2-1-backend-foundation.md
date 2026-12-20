# P2-1 — Backend Foundation

**Checkpoint:** P2-1 — Backend skeleton and local service foundation\
**Status:** Owner-environment installation and automated verification passed (22 November 2026); separate live HTTP smoke-call output is not recorded in this checkpoint note\
**Scope:** Node.js 24, TypeScript, Express 5, validated configuration, errors, structured logs, HTTP middleware, health/readiness, local PostgreSQL/Redis Compose.

## Created files

- `backend/package.json`
- `backend/.npmrc`
- `backend/tsconfig.json`
- `backend/eslint.config.js`
- `backend/.env.example`
- `backend/README.md`
- `backend/src/app.ts`
- `backend/src/server.ts`
- `backend/src/config/env.ts`
- `backend/src/config/logger.ts`
- `backend/src/config/database.ts`
- `backend/src/config/redis.ts`
- `backend/src/middleware/request-id.ts`
- `backend/src/middleware/request-logger.ts`
- `backend/src/middleware/not-found.ts`
- `backend/src/middleware/error-handler.ts`
- `backend/src/routes/health.routes.ts`
- `backend/src/utils/app-error.ts`
- `backend/src/utils/redact.ts`
- `backend/tests/env.test.ts`
- `backend/tests/health.test.ts`
- `backend/tests/redact.test.ts`
- root `.nvmrc`
- root `compose.yaml`

## Runtime behaviour

- `GET /` returns API identity and links to the health endpoints.
- `GET /api/v1/health` is a liveness check and does not depend on the database or Redis.
- `GET /api/v1/ready` checks PostgreSQL with `SELECT 1` and Redis with `PING`; it returns `503` when either dependency is unavailable.
- CORS uses an exact origin allowlist. Requests without an `Origin` header remain usable for local command-line tools.
- Helmet sets HTTP security headers; Express's `X-Powered-By` header is disabled.
- Request IDs are returned in `X-Request-Id` and included in structured request logs and error responses.
- The error handler returns a consistent JSON shape and does not expose internal errors to callers.
- Log records redact sensitive values stored under password, token, authorization, cookie, API-key and database/Redis URL fields. Request bodies and headers are not logged.
- SIGINT and SIGTERM trigger graceful HTTP and PostgreSQL-pool shutdown.

## Local services

`compose.yaml` pins PostgreSQL to `17.12-bookworm` and Redis to `7.4.12-alpine3.22`. Both ports bind to loopback only and use named volumes. Compose is local-only; no Neon or cloud provisioning is required.

## Preparation-environment limitation (historical)

When this checkpoint note was first prepared, the preparation container had Node.js `22.16.0` rather than the required Node.js 24.x, no Docker executable, and no registry connectivity. Dependency installation, Docker startup and Node 24 checks could not be run in that preparation container. This limitation was specific to that environment and is superseded by the owner-run verification below.

## Owner verification (22 November 2026)

The owner supplied the following Windows environment results from the backend project:

- `npm ci` completed successfully; 257 packages were installed and the package audit reported 0 vulnerabilities.
- `npm run typecheck` passed.
- `npm run lint` passed.
- `npm test` passed: 23 tests, 23 passed, 0 failed.
- `npm run build` completed successfully.
- `npm audit` reported 0 vulnerabilities.
- PostgreSQL and Redis were started through Docker Compose; health/readiness handler tests are included in the passing backend test suite.

The evidence reviewed for this checkpoint does not include a separate live `curl` transcript for `GET /api/v1/health` and `GET /api/v1/ready`. The routes are implemented and their automated tests passed; the missing item is a separately captured live HTTP smoke-test transcript, not an observed handler failure.

The original owner verification gate is therefore satisfied for clean installation, automated checks and local service setup. Preserve the above distinction in the final handover rather than claiming a live HTTP call that is not in the evidence record.

No P2-2 schema or migration work is included in this checkpoint.
