# P2-9 — Platform Services

## Scope

P2-9 adds shared platform controls and background processing around the existing Core LMS APIs. It does not start Phase 3 AI services or Phase 4 frontend integration.

## Implemented in this checkpoint

- Redis-backed fixed-window limits: 10 authentication requests per minute per IP and 100 authenticated API requests per minute per user.
- Rate limiting fails closed with `503 RATE_LIMIT_UNAVAILABLE` when Redis cannot enforce the limit. Exceeded limits return `429`, `RateLimit-*` headers and `Retry-After`.
- Course catalogue/course metadata cache default TTL is 300 seconds, with tenant-scoped version invalidation. The PRD explicitly lists `GET /leaderboard/:courseId` in Section 8.6, so this operation is a missing requirement (now tracked as GAP-13), not an optional/unapproved endpoint. It remains blocked until its score/engagement combination, time window, access scope and tie-break rules are defined; a cache TTL alone cannot define the ranking.
- BullMQ worker for deterministic recommendation refresh after a quiz attempt becomes fully reviewed, plus notification email delivery. Recommendation jobs carry tenant/user IDs; email jobs carry tenant/notification IDs and retrieve the recipient and message from PostgreSQL. Both use retry/backoff and deterministic job IDs.
- BullMQ is aligned to the Master Plan baseline at 5.81.5 with Redis client 5.12.4.
- Notification emails are sent only to the local Mailpit SMTP service. Mailpit captures messages for inspection; no real SMTP provider or external email address delivery is enabled. In-app notifications remain the source of truth if an email queue operation is unavailable. Queue retries provide at-least-once delivery; SMTP acknowledgement loss can rarely cause a duplicate email. No exactly-once delivery or durable email outbox is claimed.
- Additional transactional audit events for assignment grading, quiz attempt submission, short-answer review and announcement publication. Existing authentication, Admin and course events remain in place.
- Admin overview and instructor course analytics endpoints are registered but return `503 ANALYTICS_DEFINITION_PENDING`; they do not return sample, zero-filled or fabricated metrics. The GAP-02 patch adds a separate revenue aggregation service: it sums only genuine `success` rows for the authenticated tenant and returns an unavailable/null amount when none exist. Admin dashboard exposure remains gated until GAP-09 definitions, reporting window and currency semantics are approved. The GAP-02 migration and integration tests were owner-verified on 1 December 2026 as part of the 21/21 DB integration suite.
- OpenAPI describes rate-limit responses, the analytics gates, and platform behavior.

## Local worker

From `backend/`:

```cmd
npm run worker:dev
```

Production build worker command:

```cmd
npm run build
npm run worker
```

Run the API in a separate terminal with `npm run dev`. Redis and Mailpit must be running for the worker, caches, rate limiting and local email verification. Open the Mailpit inbox at `http://127.0.0.1:8025`. The Compose file binds Mailpit SMTP (1025) and web/API (8025) to loopback only.

## Analytics decision gate — GAP-09

The current proposal and unresolved choices are recorded in [`GAP-09-analytics-proposal.md`](GAP-09-analytics-proposal.md). It is a proposal only, not an approved metric contract.

Before enabling analytics results, the owner must approve each metric's formula, reporting window, timezone and denominator. The pending reports include DAU, course enrollment/completion/drop-off/time-on-task, quiz averages and platform revenue. GAP-02 now provides the storage/query foundation for revenue, but the complete dashboard remains gated by GAP-09. The table does not validate transaction authenticity; a separately approved provider integration must verify records before insertion. Revenue must remain unavailable when there are no genuine successful payment records. The PRD payment schema does not define a currency or reporting period; do not label or publish a currency/time-window total until those semantics are approved. No synthetic figures are allowed.

## Deferred / bounded behavior

- This increment processes recommendation-refresh and notification-email jobs. Email is captured locally by Mailpit only; real provider delivery remains out of scope. Media processing and AI ingestion remain separate jobs for their respective approved scopes.
- GAP-13 records the PRD-listed leaderboard API as outstanding because the PRD names quiz score and engagement but does not define their weighting, window, privacy scope or tie-break behavior.
- Audit records are not automatically deleted. Retention period remains to be approved.
- The P2-9 rate-limit/cache/job increment itself adds no database migration or table. The separate GAP-02 follow-up adds migration `0004_payment_records` and the PRD `payments` entity.
- No paid service, hosted queue, real email provider or remote infrastructure is activated.
- Express trusts forwarded client IP headers only from loopback, matching the approved same-VM NGINX reverse-proxy topology; direct remote requests use their socket IP.

## Verification

The checkpoint requires typecheck, lint, unit tests, build, database integration tests and `npm audit`. The integration suite requires PostgreSQL and Redis from Docker Compose; the platform-services email test also requires the local Mailpit service.

### Owner verification (22 November 2026)

- Backend clean install (`npm ci`) completed successfully; 257 packages were installed and the package audit reported 0 vulnerabilities.
- `npm run typecheck`, `npm run lint` and `npm run build` passed.
- `npm test` passed: 23 tests, 23 passed, 0 failed.
- `npm run test:db` passed: 14 tests, 14 passed, 0 failed. The platform-services scenario passed its Redis-backed rate-limit/cache and BullMQ job checks; worker logs recorded successful recommendation and notification-email jobs.
- Mailpit's local HTTP API returned HTTP 200 at `http://127.0.0.1:8025/api/v1/messages` after the Compose service was started.
- `npm audit` reported 0 vulnerabilities.

The 1 December 2026 owner-run full Phase 2 verification later passed the post-GAP-02 test set (unit 23/23 and database integration 21/21), after migration and seed. Those results are recorded in the P2-10 handover; they do not prove fresh extraction of the final remediation patch.

A separate temporary fresh-database run also passed the same 14/14 database integration tests after migrations and repeatable seeding. The owner then dropped the temporary database and confirmed that only the original `vertexlearn_dev` database remained. No real SMTP provider or paid external service was used.
