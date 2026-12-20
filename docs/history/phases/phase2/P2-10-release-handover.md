# VertexLearn AI — Phase 2 Release Handover

**Review date:** 1 December 2026\
**Release package:** Phase 2 source candidate\
**Status:** P2-10 remains open. This handover records verified implementation and test evidence; it is not a declaration that every PRD requirement or Phase 2 exit gate is complete.

## 1. Project contents

The package contains the product README, approved PRD copy, React frontend, Express backend, PostgreSQL schema and active Drizzle migration, Docker Compose configuration, OpenAPI contract, ERD, Phase 2 checkpoint records, lockfiles, environment examples and tests.

The root `README.md` remains a product-facing description of VertexLearn AI. Local setup, environment and test instructions are in `backend/README.md`; API and architecture references are under `docs/`.

## 2. Stack and local services

| Layer | Included technology |
|---|---|
| Runtime | Node.js 24.x, TypeScript |
| Frontend | React 18, Vite, React Router, TanStack Query, Zustand |
| Backend | Express 5 |
| Database | PostgreSQL 17, Drizzle ORM / Drizzle Kit |
| Cache and jobs | Redis server 7.4, BullMQ 5.81.5, Redis client 5.12.4 |
| Email development | Nodemailer with local Mailpit capture |
| Validation / security | Zod, bcryptjs, JWT access tokens, refresh-session persistence, Helmet, CORS and rate limiting |

`compose.yaml` starts PostgreSQL, Redis and Mailpit. The supplied Compose file binds the service ports to loopback. PostgreSQL and Redis define Docker healthchecks; Mailpit does not define a Compose healthcheck. Mailpit's local inbox is exposed at `http://127.0.0.1:8025`.

The project uses no paid hosted service in this Phase 2 package. The `.env.example` contains local placeholders only. A real `.env`, generated JWT secret, account credentials and other secrets are not included.

## 3. Database and migration record

- The active schema is under `backend/src/db/schema/` and contains 34 Phase 2 tables after the GAP-05 course-rating and GAP-02 payment-record migrations.
- The configured migration directory is `backend/drizzle/`.
- The migration history contains `backend/drizzle/0000_motionless_kat_farrell.sql`, `backend/drizzle/0001_threaded_discussions.sql`, `backend/drizzle/0002_reported_content_moderation.sql`, `backend/drizzle/0003_course_ratings.sql` and `backend/drizzle/0004_payment_records.sql`, with snapshots under `backend/drizzle/meta/`.
- Migration `0001` adds tenant-scoped `discussion_threads` and `discussion_posts`, including a composite self-reference that restricts each reply to a parent post in the same tenant and thread. Migration `0002` adds tenant-scoped `content_reports`, a composite report-to-post reference, report review-state checks, and soft-hide state (`is_hidden`, `hidden_at`, `hidden_by`) for posts. Migration `0003` adds tenant-scoped `course_ratings`, ties each rating to the matching Student enrollment, enforces one rating per student/course and the 1–5 whole-star range, and supports database-derived course averages/counts. Migration `0004` adds the tenant-scoped PRD `payments` entity with a positive `NUMERIC(10,2)` amount, `success`/`failed`/`refunded` status and tenant-safe references to the user and course. It adds no checkout, payment processor, write API or seed rows.
- Obsolete alternate review migration snapshots are excluded from this package; the original `0000` migration is unchanged.
- `npm run db:seed` creates the default tenant and the three platform roles (`student`, `instructor`, `admin`) and was run twice successfully with the same default tenant.
- Baseline verification before GAP-03: a separate empty database, `vertexlearn_p2_10_verify`, was created on 22 November 2026; the original `0000` migration was applied, the seed was run twice, and the database integration suite passed 14/14. That temporary database was dropped at that time.
- **Owner verification on 22 November 2026:** after applying the GAP-03 patch, the owner ran `npm run db:check` before and after migration, `npm run db:migrate`, `npm run db:seed`, and `npm run test:db`. The migration/seed chain completed successfully and the expanded database suite passed 16/16, including the threaded-discussion API and same-thread/tenant-boundary constraint tests. The owner also reported TypeScript, lint and build passing; unit tests 23/23; and `npm audit` with 0 vulnerabilities.
- The 22 November checks above are historical checkpoint evidence. On 1 December 2026, the owner applied the GAP-02 payment migration, reran migration/seed and verified the combined current working tree: typecheck, lint, unit tests (23/23), build, database integration tests (21/21), db:check and npm audit (0 vulnerabilities) all passed. That later run also exercised GAP-02 payment/revenue, GAP-03 discussions, GAP-04 moderation and GAP-05 ratings. It was run on the configured local working database, not on a fresh extraction of the final remediation patch.

PostgreSQL is the system of record. Redis is used for cache, rate limits and job processing; it is not the permanent application database.

## 4. API inventory

The API prefix is `/api/v1`. The current OpenAPI document at `docs/api-spec.yaml` has been reconciled with the registered Phase 2 operations; the exact path/operation count must be recomputed after final remediation and validation. Four moderation operations were added for GAP-04 and two course-rating operations were added for GAP-05. GAP-02 deliberately adds no payment-write or checkout operation; the payment record/query foundation remains internal. Public catalogue and course-detail operations expose database-derived rating aggregates; catalogue requests support minimum-rating and unrated filters. The YAML parses; a full OpenAPI semantic-schema validation has not been run.

| Area | Registered operations |
|---|---|
| Authentication | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| Courses and course administration | `GET /courses` (search/category/difficulty plus `min_rating` or `unrated`), `POST /courses`, `GET /courses/{id}` (includes rating aggregate), `PUT /courses/{id}`, `GET /instructor/courses`, `GET /instructor/courses/{id}`, `POST /courses/{id}/modules`, `PATCH /modules/{id}`, `PUT /courses/{id}/modules/order`, `POST /modules/{id}/lectures`, `PATCH /lectures/{id}`, `PUT /modules/{id}/lectures/order`, `GET /admin/courses/pending`, `POST /courses/{id}/approve`, `GET /courses/{id}/rating/me`, `PUT /courses/{id}/rating` |
| Admin users | `GET /admin/users`, `PUT /admin/users/{id}/role`, `PUT /admin/users/{id}/suspend` |
| Student learning | `POST /courses/{id}/enroll`, `GET /enrollments/me`, `POST /lectures/{id}/progress`, `GET /notes/me`, `GET /bookmarks/me`, `GET` and `POST /lectures/{id}/notes`, `GET` and `POST /lectures/{id}/bookmarks` |
| Assessments | `POST /assignments`, `GET /assignments/me`, `GET /courses/{courseId}/assignments`, `GET /assignments/{id}`, `GET /assignments/{id}/submissions`, `POST /assignments/{id}/submit`, `PUT /submissions/{id}/grade`, `POST /quizzes`, `GET /quizzes/me/attempts`, `GET /courses/{courseId}/quizzes`, `GET /quizzes/{id}`, `POST /quizzes/{id}/attempt`, `GET /quizzes/{id}/reviews`, `GET /attempts/{id}`, `POST /attempts/{id}/submit`, `PUT /quiz-answers/{id}/review` |
| Learning outcomes | `GET /certificates/me`, `GET /certificates/{id}/download`, `GET /users/me/badges`, `GET /users/me/streak`, `GET /recommendations/me` |
| Communication | `POST` and `GET /courses/{courseId}/announcements`, `GET /notifications/me`, `PATCH /notifications/{id}/read`, `POST /notifications/read-all`, `DELETE /notifications/{id}` |
| Analytics gates | `GET /admin/analytics/overview`, `GET /courses/{courseId}/analytics` — both return `503 ANALYTICS_DEFINITION_PENDING` until GAP-09 is approved |
| Community discussions | `GET/POST /courses/{courseId}/discussions`, `GET /courses/{courseId}/discussions/{threadId}`, `POST /courses/{courseId}/discussions/{threadId}/posts` — all require authentication and course access; enrolled Students and the owning Instructor can create threads/replies, while Admins have read access for oversight; posts support nested replies through `parent_post_id`. |
| Report moderation | `POST /courses/{courseId}/discussions/{threadId}/posts/{postId}/reports`, `GET /moderation/reports`, `GET /admin/moderation/flagged-posts` (PRD route), `PATCH /moderation/reports/{reportId}`. Instructors see/moderate own-course reports; Admins see/moderate reports across the tenant. Resolve soft-hides; dismiss leaves visible. |
| Course ratings | `GET /courses/{id}/rating/me` (enrolled Student's own rating) and `PUT /courses/{id}/rating` (create/update 1–5 whole-star rating). Public catalogue supports `min_rating` or `unrated=true`; rating aggregate is average to one decimal plus count. |
| Health | `GET /health`, `GET /ready` |

The application also provides `GET /` as a root informational response outside the `/api/v1` API prefix. The OpenAPI YAML parses successfully. A dedicated full OpenAPI semantic-schema validator was not available for this review; YAML parsing and exact route comparison are not claimed as a full schema-validation run.

## 5. Owner-run verification evidence

The following sections retain historical checkpoint evidence for traceability. The consolidated 1 December 2026 verification is recorded after them and supersedes older test counts where later migrations expanded the suite.

### Backend

| Command | Recorded result |
|---|---|
| `npm ci` | Passed; 257 packages added; 0 vulnerabilities reported |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm test` | 23 passed, 0 failed |
| `npm run build` | Passed |
| `npm run test:db` | 14 passed, 0 failed |
| `npm run db:check` | Drizzle reported “Everything's fine” |
| `npm run db:migrate` | Completed without a reported error |
| `npm run db:seed` twice | Both runs succeeded; same default tenant reported |
| `npm audit` | 0 vulnerabilities |

### Frontend

| Command | Recorded result |
|---|---|
| `npm ci` | Passed; 211 packages added; 0 vulnerabilities reported |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm test` | 16 passed, 0 failed |
| `npm run build` | Passed |
| `npm audit` | 0 vulnerabilities |

The frontend production build emitted a non-fatal bundle-size warning: JavaScript was approximately 1.15 MB before gzip (314 kB gzipped), and CSS approximately 1.03 MB before gzip (145 kB gzipped). This is a performance/code-splitting follow-up, not a build failure.

The backend clean install emitted deprecation warnings for `@esbuild-kit/esm-loader`, `@esbuild-kit/core-utils` and `node-abort-controller`. Installation and audit still passed.

### Fresh database test

The separate empty-database verification passed in the owner's environment: migration completed; `db:seed` succeeded twice; `npm run test:db` returned 14 tests, 14 passed and 0 failed; the temporary database was dropped; and the owner confirmed that only `vertexlearn_dev` remained. This establishes fresh-database migration and seed reproducibility in the owner's environment.

### Current working-tree verification — GAP-03 and GAP-04 (22 November 2026)

After the GAP-04 moderation patch and its one-file TypeScript unused-import correction were applied, the owner ran the full backend command chain on the configured local development database.

| Command/check | Result |
|---|---|
| Docker Compose services | Mailpit, PostgreSQL and Redis reported running |
| `npm run db:check` before migration | Passed |
| `npm run db:migrate` | Completed successfully |
| `npm run db:seed` | Passed |
| `npm run db:check` after migration | Passed |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm test` | 23 passed, 0 failed |
| `npm run build` | Passed |
| `npm run test:db` | 18 passed, 0 failed |
| `npm audit` | 0 vulnerabilities |

The 18 database integration tests include the GAP-04 moderation API test for reporter access, Instructor course ownership, Admin tenant-wide scope and soft hiding, plus the database constraint test for report tenant/thread consistency and review state. The logged Redis-unavailable readiness event is part of the explicit negative-path readiness test, which passed; it is not evidence that the Compose Redis service failed to start.

These checks establish owner verification for GAP-03 and GAP-04 on the configured working-tree database. They are not a clean-clone test and do not establish that the complete source ZIP was installed and tested from a fresh extraction on an empty database.

### Current working-tree verification — GAP-05 (22 November 2026)

The owner applied migration `0003_course_ratings` and ran the database checks/migration/seed chain successfully. The first integration attempt exposed a catalogue-query regression; the corrected `course.service.ts` was then applied with the properly rooted one-file patch. After that correction, the owner reran TypeScript, lint, unit tests, production build, database integration tests and audit.

| Command/check | Result |
|---|---|
| Docker Compose services | PostgreSQL, Redis and Mailpit reported running during migration setup |
| `npm run db:check` before migration | Passed |
| `npm run db:migrate` | Passed; `0003_course_ratings` applied |
| `npm run db:seed` | Passed |
| `npm run db:check` after migration | Passed |
| `npm run typecheck` | Passed on corrected code |
| `npm run lint` | Passed on corrected code |
| `npm test` | 23 passed, 0 failed |
| `npm run build` | Passed |
| `npm run test:db` | 20 passed, 0 failed |
| `npm audit` | 0 vulnerabilities |

The 20 passing database integration tests include the GAP-05 end-to-end rating test for enrolled-Student eligibility, update-in-place, aggregate accuracy and public catalogue filtering; a database constraint test for enrollment linkage, the 1–5 range and uniqueness; and the existing course authoring/catalogue/approval regression test. These results verify GAP-05 on the configured local development database. They do not establish a fresh extraction or an empty-database run of the exact final release ZIP.

### GAP-02 payment records — owner verification completed (1 December 2026)

The GAP-02 patch adds migration `0004_payment_records`, the tenant-scoped `payments` schema, and `getSuccessfulPaymentRevenue(tenantId)`. The aggregation includes only `success` rows for the requested tenant, returns exact decimal text, excludes failed/refunded rows, and reports unavailable/null when no successful records exist. The test suite adds cases for empty/failed/refunded data, decimal aggregation, tenant isolation, positive amounts and tenant-safe references. The owner applied migration `0004_payment_records`, ran migration/seed checks and completed the full backend verification on 1 December 2026. The payment/revenue integration scenario passed as part of the 21/21 DB suite. This does not prove a fresh extraction of the remediation patch. No payment data is seeded or accepted from an application API. The Admin analytics endpoint remains `503 ANALYTICS_DEFINITION_PENDING` until GAP-09 reporting-period and currency semantics are approved.

### Consolidated owner verification — 1 December 2026 (pre-remediation baseline)

The owner supplied the complete Windows verification output for the combined P2 backend after applying GAP-02 through GAP-05: Docker Compose PostgreSQL/Redis/Mailpit services were running; `db:check`, migration and seed passed; TypeScript, lint and production build passed; unit tests passed 23/23; database integration tests passed 21/21; and `npm audit` reported 0 vulnerabilities. The run included the payment/revenue, threaded discussion, moderation and course-rating scenarios. It is evidence for the then-current working tree only. The later G07/G08 role and certificate corrections in this release candidate have not yet been included in that owner run.

### Release archive checks

The source candidate was rebuilt from the reviewed source archive with the documentation/API patch overlaid. The package builder validated the archive's file list and confirmed that the obsolete alternate migration folders, stale patch-installation files and old P2-2 patch manifest are absent. The final ZIP passed archive integrity and was extracted to a separate directory for structural inspection.

**Not yet performed on this exact extracted release ZIP:** fresh `npm ci` and the full Node/Docker-backed test run. The package-building environment has Node.js 22 rather than the project's required Node.js 24 and does not have Docker Compose available. The owner's earlier clean installs and test results were from the working project tree, not from this exact final ZIP extraction. Run the handover verification commands from a fresh extraction using Node 24 and Docker Desktop before treating this as a fully fresh-clone-verified submission.

## 6. Role and access boundaries

| Role | Implemented access | Restrictions and gates |
|---|---|---|
| Student | Register/login; read public approved catalogue; enroll in eligible free courses; access own progress, notes, bookmarks, assignment and quiz activity, outcomes and notifications; read announcements; create discussion threads and replies in enrolled courses. | Cannot assign own role or tenant; cannot access another learner's private records; cannot administer courses or users; paid checkout is blocked (GAP-02); assignment/file uploads are blocked (GAP-12). |
| Instructor | Create and manage owned courses, modules and lecture metadata; manage assessments for owned courses; grade submissions and review short answers; publish announcements; create/reply in own-course discussions; report and moderate reported content only in own courses. | Cannot manage another instructor's courses or moderate their reports; upload policies remain blocked (GAP-12); course analytics returns 503 pending GAP-09. |
| Admin | Review and approve/reject courses; list/search tenant users; assign/revoke roles; suspend/reactivate accounts; view and edit any existing tenant course, manage its modules and lecture metadata (per the PRD role matrix; course creation remains Instructor-only pending GAP-15); read course discussions and moderate reported content across the tenant; grade assignment submissions (explicitly granted in PRD role matrix). | Cannot create discussion threads/replies, create manual assignments/quizzes, inspect/grade quiz short answers or publish course announcements. Destructive user deletion is not exposed (GAP-14); analytics returns 503 pending GAP-09. |

The test suites include positive and negative role/ownership cases, cross-tenant constraints, report submission eligibility, Instructor own-course moderation, Admin tenant-wide moderation, resolve/dismiss outcomes, soft hiding, duplicate-review prevention, refresh-session revocation, suspension and role changes, course ownership, enrollment, assessment grading and per-user notification privacy.

## 7. PRD implementation status and known scope gates

| PRD requirement | Phase 2 status |
|---|---|
| FR-S1 | Registration, login, refresh rotation, logout, current-user and session checks implemented and tested. |
| FR-S2 | Backend enrollment/progress/streak data is available. Phase 1 UI remains demo-backed until Phase 4 integration. |
| FR-S3 | Search/category/difficulty and database-backed rating filters are implemented under GAP-05; frontend catalogue wiring remains Phase 4. |
| FR-S4 | Server-side progress/resume position exists; production video streaming/HLS proof remains outstanding under GAP-10. |
| FR-S5 | Timestamped notes and bookmarks implemented and tested. |
| FR-S6 | Assignment file submission is deliberately blocked pending upload/storage/retention policy approval (GAP-12). |
| FR-S7 | Manual quizzes, objective grading and instructor short-answer review implemented and tested. |
| FR-S8 | Automatic certificate issuance is enabled under the lecture-based course-completion interpretation; learner-owned PDF download remains available. Owner verification of the current remediation patch is required. |
| FR-S9 | Badge and streak rules implemented and tested. |
| FR-S10 | Deterministic non-AI recommendations implemented and tested. |
| FR-A1–FR-A8 | AI Tutor, RAG, generation and adaptive assistance belong to Phase 3; no AI runtime service is implemented in this Phase 2 backend. |
| FR-I1 | Course metadata create/update supported; thumbnail upload is blocked (GAP-12); stored price does not mean payment processing is enabled (GAP-02). |
| FR-I2 | Video/PDF/slide file upload is not enabled pending GAP-12. |
| FR-I3 | Course-owning Instructor can create assignments. Admins can grade submissions under the PRD role matrix. Student file submission remains blocked pending GAP-12. |
| FR-I4 | Manual quizzes supported; AI-generated quiz flow belongs to Phase 3. |
| FR-I5 | Analytics route is registered but returns `503 ANALYTICS_DEFINITION_PENDING` until metric formula, window, timezone and denominator are approved (GAP-09). |
| FR-I6 | Course-owning Instructors publish announcements; Students receive persistent in-app notifications. Admins may read but not publish. Email jobs are captured by local Mailpit only. |
| FR-AD1 | Course review/approval/rejection implemented and tested. |
| FR-AD2 | Admin user list/search, role changes and suspend/reactivate implemented; destructive account deletion is deferred. |
| FR-AD3 | Admin analytics remains 503 pending GAP-09. GAP-02 adds the tenant-scoped payment-record table and successful-only aggregation service, but there is no checkout, provider, payment-write API or seeded transaction. Genuine successful rows are not assumed; currency/reporting period are not specified. |
| FR-AD4 | Role assignment/revocation implemented and tested. |
| FR-AD5 | Report submission and Instructor-own-course/Admin-tenant moderation are implemented and owner-verified in the backend under GAP-04. Resolve soft-hides the post/reply; dismiss leaves it visible. Thread and reply creation/reading are implemented and owner-verified under GAP-03. Frontend wiring remains Phase 4. |

Other limitations: GAP-02 through GAP-05 backend changes were owner-verified on the configured database on 1 December 2026; the current role/certificate remediation still requires re-verification. Frontend wiring remains Phase 4. Paid checkout/provider processing remains excluded, and no payment seed/write API exists. File upload policy/provider (GAP-12), analytics definitions (GAP-09), leaderboard semantics (GAP-13), account-deletion semantics (GAP-14), Admin course-creation clarification (GAP-15), mastery update-trigger clarification (GAP-16), and production media delivery (GAP-10) remain open. No synthetic analytics, revenue or course ratings are generated.

## 8. Decisions, security and performance follow-ups

1. **BullMQ alignment — corrected.** The backend pins BullMQ 5.81.5 with Redis client 5.12.4. This matches the Master Development Plan's BullMQ 5 major-version baseline; no version-deviation approval is outstanding.
2. **JWT secret rotation — verify locally.** A JWT signing secret was previously exposed in the conversation. Ensure that exact value has been rotated in the private local `backend/.env`; do not include the replacement secret in this package or send it in chat.
3. Audit log retention has no approved deletion period; audit rows are not automatically deleted.
4. API p95 under 300 ms at 100 concurrent users, 99.5% availability, production TLS/encryption, backup/restore, rollback and load testing have not been measured or proven in Phase 2.
5. Mail delivery is local-only via Mailpit. No real SMTP provider, paid service, hosted queue, production object storage, cloud resource, AI runtime or deployment is activated by this Phase 2 source.
6. Repository URL, branch and commit SHA are unknown because the reviewed source archive contains no `.git` metadata. Do not invent these values; record them only after the repository is actually pushed and verified.
7. A demo recording or execution screenshots have not been included in this package and remain a submission-handover item if required by the assessment.

## 9. Package cleanup performed

The release copy excludes:

- `backend/drizzle_review_old/` and `backend/drizzle_review_v1_3/` — obsolete alternate migration-review snapshots not selected by the active Drizzle configuration.
- Root `PATCH_FILES.txt` and `PATCH_INSTRUCTIONS.md` — patch-delivery artifacts, not product source.
- `docs/phase2/P2-2-patch-manifest.md` — historical patch application instructions no longer needed in the release source.
- The empty `VertexLearn_AI_Development_Archive/` directory structure from the reviewed source ZIP.

The active `backend/drizzle/` migration, its metadata, all application source files, frontend files, package manifests, lockfiles, `.env.example`, Compose configuration, PRD, ERD and current checkpoint documentation are retained. No working project directory or database was modified by this cleanup; it was performed in a separate release staging copy.

## 10. Phase boundary and remaining P2-10 exit gates

- P2-1 through P2-9 have implementation checkpoints; the PRD-alignment remediation described in this release candidate must pass its owner-run regression tests before these corrections are considered verified.
- P2-10 closeout remains open pending: owner-run verification of this PRD-alignment remediation patch; fresh-install verification from the exact extracted final source ZIP using Node 24 and Docker (including the complete migration chain on a separate empty database); confirmation of JWT secret rotation; and final submission evidence (screenshots/demo and GitHub details if applicable). The 1 December 2026 owner run passed typecheck, lint, unit tests 23/23, build, DB migration/seed/checks, DB integration tests 21/21 and npm audit (0 vulnerabilities) before this remediation patch. This earlier pass is not evidence that the new role/certificate corrections work, nor is it fresh-extraction verification.
- Phase 3 AI work, Phase 4 frontend/API integration, and Phase 5 deployment are **not started** by this handover.

**Current decision:** GAP-02 through GAP-05 are implemented and owner-verified on the configured local development database in the 1 December 2026 run. This release candidate additionally corrects unsupported Admin assessment/announcement permissions, enables automatic certificate issuance under the documented GAP-08 interpretation, and corrects the Phase 1 mastery preview under GAP-06; those changes await owner verification. GAP-06 is owner-approved for P3 and has not been implemented early. GAP-09, GAP-12 through GAP-16 remain open. The Phase 1 mastery preview has also been aligned with the approved GAP-06 formula; its frontend regression tests must pass before that change is verified. This is not a claim of full PRD completion or a Phase 2 completion certificate. Keep P2-10 open until the remediation test run, exact-extraction/fresh-empty-database check, JWT secret-rotation confirmation and remaining submission evidence gates are resolved.

## 11. Owner verification from the exact extracted release ZIP

Use a fresh extraction directory and Node.js 24.x. Do not copy the existing `.env` into the release ZIP or share its contents. In the fresh copy, create a private local environment file:

```cmd
cd backend
copy .env.example .env
```

Generate a new local `JWT_ACCESS_SECRET` using the command in `backend/README.md` and place it only in that local `.env`. Keep the secret private.

From the extracted project root, start the local services:

```cmd
docker compose up -d
docker compose ps
```

From `backend/`, run the clean install and non-database checks:

```cmd
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm audit
```

For a fresh migration/seed/integration check, open a CMD at the extracted project root and create a separate temporary database:

```cmd
docker compose exec -T postgres createdb -U vertexlearn_dev vertexlearn_p2_10_release_verify
cd backend
set DATABASE_URL=postgresql://vertexlearn_dev:vertexlearn_local_only@127.0.0.1:5432/vertexlearn_p2_10_release_verify
npm run db:migrate
npm run db:seed
npm run db:seed
npm run db:check
npm run test:db
set DATABASE_URL=
cd ..
docker compose exec -T postgres dropdb -U vertexlearn_dev vertexlearn_p2_10_release_verify
```

After the drop command, verify that only the intended databases remain:

```cmd
docker compose exec -T postgres psql -U vertexlearn_dev -d postgres -c "SELECT datname FROM pg_database WHERE datname IN ('vertexlearn_dev','vertexlearn_p2_10_release_verify');"
```

The result should list only `vertexlearn_dev` after the temporary database is removed.

From `frontend/`, run:

```cmd
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm audit
```

For live local health probes, start the backend API with `npm run dev` from `backend/`, then run from another CMD:

```cmd
curl.exe -i http://127.0.0.1:4000/api/v1/health
curl.exe -i http://127.0.0.1:4000/api/v1/ready
```

Save the terminal outputs and, if required by the submission, capture application screenshots or a short demonstration. Do not report these exact-extraction checks as passed until the outputs have been reviewed.
