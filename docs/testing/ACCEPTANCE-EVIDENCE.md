# VertexLearn AI — P4-7G Acceptance Evidence Register

**Project phase:** P4 — System Integration & Testing\
**Evidence cut-off:** 4 December 2026\
**Status:** Evidence consolidated; Phase 4 is not yet declared complete\
**Authority:** LMS-AI PRD v1.0 for product scope; Master Development Plan v3.0 for technical execution and phase boundaries

> This register consolidates test results supplied from the owner's isolated P4 environment and the corresponding source/test work. It distinguishes passed local evidence from limited-scope results and provider proofs that remain blocked. A test is not described as passed unless a result was reported.

## 1. Executive assessment

P4 integration and regression coverage is substantial. The frontend, Express backend, AI service, local Redis/BullMQ workflow, P4 database isolation, browser role flows, accessibility automation, and a local 100-VU catalogue benchmark have passing owner-run evidence.

**P4-7G documentation is prepared, but the overall P4 exit condition remains conditional.** In particular:

- The k6 result covers one read-only catalogue endpoint under a warm application cache. It is not a whole-platform or production-capacity result.
- Local HLS handler tests are not proof of a deployed Cloudflare Worker, private OCI object origin, or real storage writes.
- Gmail/production SMTP and external provider quota/plan proofs have not been enabled or verified. Mailpit and synthetic fixtures are the P4-safe substitutes.
- Real uploads and storage writes remain disabled under GAP-12.
- On 4 December 2026 the owner confirmed that manual keyboard navigation and colour-contrast checks were satisfactory. The later Phase 5 handover records that the owner also completed the Windows Narrator review successfully. This is owner-reported evidence, not an independent screen-reader audit or WCAG certification.
- The frontend build passes, but Vite continues to warn that the CSS and JavaScript bundles exceed 500 kB after minification.

These limits are not reasons to invent missing product behavior or bypass the zero-spend safeguards. They must remain visible in the P4/P5 handover.

## 2. Acceptance evidence ledger

| Area | Owner-reported evidence | Status | Scope / limitation |
|---|---|---|---|
| Backend unit and static checks | 67 unit tests passed; TypeScript typecheck, ESLint and production build passed; `npm audit` reported 0 vulnerabilities | **Pass** | Owner-run local P4 environment; not independently rerun while compiling this register |
| Backend database/API integration | 26 tests passed, 0 failed, 0 skipped | **Pass** | Isolated PostgreSQL/Redis P4 test stack and synthetic records |
| Supertest API checks | 5 tests passed | **Pass** | Health, trusted/untrusted CORS origin, malformed login and refresh-cookie failure paths; no real user sign-in required for these checks |
| Frontend checks | Typecheck, ESLint and production build passed; 121 unit tests passed | **Pass** | Build retains the large-bundle warning recorded in Section 5 |
| Browser role-gate tests | 16 Playwright tests passed | **Pass** | Checks role-specific Dashboard links/routes and denial of other workspaces, including mobile navigation |
| Backend-backed browser workflow | 1 Playwright end-to-end workflow passed | **Pass** | Synthetic P4 accounts and isolated P4 backend; course create/approval/enrollment/lesson navigation and session flow |
| Automated accessibility | 8 Playwright/axe and keyboard/focus checks passed | **Pass** | Representative public, login, workspace, authoring and Admin review states; workspace scans include mocked API-failure states where noted in the test suite |
| Manual accessibility | Owner confirmed keyboard navigation, colour contrast and Windows Narrator review satisfactory on 4 December 2026 | **Partial / owner-confirmed** | Screen-reader result is owner-reported; no per-control transcript or independent accessibility certification supplied |
| AI service regression | 162 passed, 4 skipped, 2 warnings | **Pass with skips disclosed** | Four Phase 3-only database tests were intentionally skipped by the P4 database selector; they are not P4 passes |
| Focused AI security/retrieval | 16 tests passed | **Pass** | Includes P4 PostgreSQL retrieval-isolation coverage; Gemini remains disabled |
| BullMQ retry | 1 integration test passed | **Pass** | Actual local BullMQ worker test: synthetic transient notification-email send failure, retry, eventual completion, single successful delivery and duplicate enqueue identity; not a Gmail provider test |
| Mailpit notification delivery | Local Mailpit delivery and in-app notification checks passed in the DB integration suite | **Pass** | Local-only SMTP sink; no Gmail credentials or external SMTP operation |
| HLS gateway code-level proof | Existing handler tests exercise authorization, cache separation, range handling, CORS and quota/fail-closed branches | **Partial / provider-blocked** | Local handler/fake bindings only; not deployed Cloudflare Worker, verified private OCI origin, or production provider proof |
| P4 isolation negative tests | 3 PowerShell target checks passed; 5 Node validator tests passed | **Pass** | Valid P4 target accepted; non-P4 PostgreSQL/Redis, non-loopback load-test URL and enabled Gemini flags rejected; no database command or k6 request executed |
| k6 load test | 100 VUs; 7,500 requests; 7,498 iterations; 0% HTTP failures; 100% checks; catalogue p50 5.5774 ms, p95 7.1446 ms, p99 9.015966 ms | **Pass for this scenario** | One read-only public catalogue endpoint with 124 approved synthetic courses; 20s ramp-up, 60s steady, 10s ramp-down; warm-cache local test only |
| k6 evidence artifact | `P4-7-k6-summary.json`; ZIP SHA-256 `016D0F95A36E7A24D3E68AA9537C56B7527833D1C440D2D6F05DED2EF93E098A`; owner Git/local SHA-256 `D4A51B02624DFF81C504D5F58CB177918DE554FD8DC82A1D6F6F9B38ADDB3A6C` | **Source identity discrepancy** | ZIP entry and owner-verified `main`/`ccc7e6cb28a78c2de0561db0c04a9df85ce44cc6` Git object have different hashes. Local file matches Git object byte-for-byte. Preserve both; compare JSON content/provenance before resolving. Neither hash establishes whole-platform capacity |
| Dashboard navigation | Dashboard Button patch passed TypeScript, ESLint, 121 frontend unit tests, 16 Playwright tests and production build | **Pass** | Student, Instructor and Admin each route to their own Dashboard; same public Login entry point is used for all roles |

### 2.1 Latest P4 safety-guard negative-test result

The owner ran `scripts/Test-P4SafetyGuards.ps1` from the repository root. It loaded the P4 test environment and reported:

- Dedicated P4 PostgreSQL (`vertexlearn_phase4_test` on `127.0.0.1:5434`) and Redis (`127.0.0.1:6380`) accepted in validation-only mode.
- A non-P4 PostgreSQL target rejected before command execution.
- A non-P4 Redis target rejected before command execution.
- No npm, database or Redis command was run by the validation-only checks.

The owner also ran `node --test .\tests\load\p4-7-catalog-guard.test.mjs`: **5 passed, 0 failed**. The tests accept only the isolated local P4 environment and reject a non-loopback URL, non-P4 PostgreSQL, non-P4 Redis and any enabled Gemini flag.

## 3. Isolated P4 environment and safeguards

The P4 test stack is local and isolated:

- PostgreSQL: `127.0.0.1:5434`, database `vertexlearn_phase4_test`.
- Redis: `127.0.0.1:6380`.
- Mailpit: SMTP `127.0.0.1:1026`; UI `127.0.0.1:8026`.
- Backend: `http://127.0.0.1:4000`.
- Frontend: `http://localhost:5173` / `http://127.0.0.1:5173`.
- Gemini feature flags remain disabled for P4 verification.
- Tests use synthetic records and locally generated test secrets; secrets must not be copied into project documentation or committed.

The validation-only guard test did not execute a database or Redis command. The k6 negative validator tests did not launch k6 or send HTTP requests.

## 4. Known PRD gaps and explicit blockers

The following are deliberate fail-closed states, not defects to fix by guessing product behavior:

| Gap / issue | Current P4 treatment | Required boundary |
|---|---|---|
| GAP-06 mastery formula | Owner-approved learner/module formula is documented in the Phase 2 decision register and implemented as a read-only P3 calculation | Preserve the approved graded-answer-only formula; automatic refresh timing remains open under GAP-16 |
| GAP-07 quiz/short-answer review role conflict | Preserve current Instructor-only review behavior | Do not widen role permissions by assumption |
| GAP-09 analytics formulas | Analytics endpoint returns the documented pending/503 behavior | Do not invent DAU, completion, revenue or related formulas |
| GAP-10 HLS security proof | Local handler tests only; external deployment/origin proof remains conditional | No production/live provider claim without required proof |
| GAP-12 upload allowlist, size, retention and privacy rules | Upload operations fail closed; no real storage writes | Do not enable uploads or object storage writes until the policy is approved |
| GAP-13 leaderboard ranking | Ranking behavior remains unresolved | Do not invent ranking formula or ordering |
| GAP-14 destructive account deletion semantics | Destructive deletion behavior remains unresolved | Do not implement irreversible deletion semantics by assumption |
| GAP-15 Admin course-creation contradiction | Preserve Instructor-only course creation | Admin role assignment/approval does not silently grant course authoring |
| GAP-16 mastery auto-refresh timing | No automatic refresh trigger is invented | Keep refresh behavior blocked until timing/trigger is defined |
| Provider plan/quota verification | Gemini, Gmail, OCI, Neon and Cloudflare live usage stays disabled or conditional | Fail closed where plan, billable state, quota or reset window cannot be verified |

### 4.1 Zero-spend and provider restrictions

P4 must continue to operate at **₹0 / $0**. No paid plans, trials that create billing exposure, pay-as-you-go conversion, overages, automatic upgrades, paid fallbacks, paid runners, paid domains, or production provider calls are permitted. For any finite free quota that is eventually approved for use, apply the project rule: warn at 50% and hard-stop at 60%; fail closed if the real quota, plan, reset window or billing state cannot be verified.

Gmail, OCI Object Storage, Cloudflare Workers deployment and external AI provider calls have not been validated as production integrations by the local tests recorded here. Mailpit/local fakes are test infrastructure only.

## 5. Risks and limitations to carry forward

1. **Frontend bundle size:** the latest reported Vite build produced CSS around 1,064.78 kB minified and JavaScript around 1,172.35 kB minified. The build succeeds, but both exceed the 500 kB warning threshold. Keep this as a performance risk; do not suppress it by increasing the warning threshold. Any future splitting must remain within approved scope and be measured.
2. **Load-test scope:** the 100-VU result measures one public catalogue endpoint under warm-cache conditions. It does not prove cold-cache/database-heavy behavior, AI capacity, all API endpoints, or deployed production capacity.
3. **Load-test environment context:** hardware/CPU/RAM, Docker resource limits and observed resource headroom were not recorded in the supplied report evidence. Preserve this omission in any performance claim.
4. **HLS/provider proof:** local fake-binding tests cannot prove external Worker deployment, actual private object origin isolation or provider quota enforcement in a live account.
5. **Accessibility:** 8 automated accessibility/keyboard checks passed. The owner confirmed keyboard navigation, colour contrast and Windows Narrator review satisfactory on 4 December 2026. This is owner-reported evidence; no independent WCAG certification or exhaustive assistive-technology audit is claimed.
6. **Source revision identity:** a final post-patch repository ZIP hash, Git branch and commit hash were not supplied with the evidence set. The 3 December source archive hash belongs to that earlier snapshot and must not be presented as the hash of the current post-patch working tree.

## 6. P4 closeout checklist

| Exit item | State |
|---|---|
| Frontend-to-Express role workflows | **Pass** — owner-run browser-backed P4 workflow and role-gate suites |
| Core API, DB and RBAC/ownership tests | **Pass** — 26 DB/API integration tests plus 5 Supertest checks reported |
| AI service regression and retrieval isolation | **Pass with 4 disclosed Phase 3-only skips** |
| Redis/BullMQ retry and idempotency | **Pass** — local worker retry test |
| Quota and fail-closed negative cases | **Pass for tested local validators/guards** |
| Accessibility automation | **Pass** — 8 checks |
| Manual keyboard and contrast | **Reported pass** |
| Manual screen-reader review | **Owner-reported pass — Windows Narrator review completed 4 December 2026; no independent audit** |
| 100-concurrent-user measurement | **Pass for one warm-cache catalogue endpoint only** |
| Storage/upload provider proof | **Blocked by GAP-12 and provider safeguards; fail-closed state tested locally** |
| External HLS/provider proof | **Blocked / conditional; local handler tests only** |
| Gmail/production SMTP proof | **Not run; Mailpit and synthetic queue retry only** |
| Defects and known limitations | **Disclosed in this register** |

**P4-7G status:** this register records the available evidence and limitations. It does not by itself certify all P4 requirements as complete.

## 7. Phase boundary and P5 handover

P4 is System Integration & Testing. It does not include deployment or production readiness. Keep these tasks in P5:

- Deploy frontend and services to the approved hosting targets.
- Configure production secrets, HTTPS/domains, CI/CD, health checks, monitoring, backups and rollback.
- Enable live object storage, HLS Worker and Gmail only after their respective policy, quota, security and provider proofs are approved.
- Execute deployed-demo, backup/restore and rollback evidence.

No production deployment or live provider activation is authorized by this P4 register.

## 8. Evidence provenance and repository handover notes

- Results in this document are owner-run outputs supplied in the project conversation, not an independent rerun performed while writing this register.
- The P4-7 source audit reviewed the 3 December 2026 source archive with SHA-256 `B0DFD0FB6E34AE9E7DEF84916E478092FE25CE10B24BBA6E0B6F54A7D1A6F25B`. Subsequent patches and tests were applied after that archive; therefore, that hash is historical audit provenance only.
- No branch name or Git commit identifier was supplied. Record the current branch/commit and a clean final source archive SHA-256 during the final owner-side P4-8 handover.
- Retain raw test logs, `P4-7-k6-summary.json`, and the final source archive alongside this register. Do not include `.env`, credentials, tokens, private keys, local database volumes, `node_modules`, `.venv`, `dist` or other generated secrets/dependencies in the source archive.
