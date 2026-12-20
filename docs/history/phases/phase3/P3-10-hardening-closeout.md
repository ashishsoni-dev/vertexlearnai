# P3-10 — Hardening and Phase 3 Closeout Review

**Review baseline:** 2 December 2026\
**Product authority:** Official LMS-AI PRD v1.0\
**Technical authority:** Master Development Plan v3.0 Final\
**Implementation sequence:** Phase 3 Development Prompt v1.1

## 1. Closeout status

P3-10 is the final Phase 3 work package. The work completed in P3-0 through P3-9 has been exercised with local Windows tests, synthetic fixtures, mock providers, and a dedicated PostgreSQL 17 + pgvector test database.

Latest owner-provided verification record:

| Verification | Observed result | Status |
|---|---:|---|
| P3-9 calculation/route tests | 17 passed | Passed |
| P3-9 PostgreSQL mastery/recommendation integration | 1 passed | Passed |
| Full AI-service Pytest suite | 146 passed, 1 non-blocking Starlette/AnyIO deprecation warning | Passed |
| `python -m compileall -q app tests` | No errors reported | Passed |
| Phase 3 Drizzle migrations | 8 migration records; pgvector 0.8.7, five AI tables, provider quota tables and IVFFlat cosine index verified in isolated DB | Passed |
| Backend `db:check`, typecheck, build | Passed in earlier owner-provided run | Passed at that checkpoint; rerun for final closeout |

The 146-test result is the latest owner-provided result before this final closeout correction. In the current audit container, the updated suite recorded **156 passed, 5 skipped**; the five skipped tests are the PostgreSQL integration modules because no isolated PostgreSQL test URL was available in this container. This audit container runs Python 3.13.5 rather than the project's Python 3.12 baseline and lacks the installed `pgvector` Python package, so a temporary compatibility shim outside the repository was used for local import/unit-test collection. That result is useful local evidence only; it is not a replacement for the owner's Python 3.12 environment, actual dependencies, and five PostgreSQL integration tests. The owner must rerun the full verification runbook and record the actual result. It is not a claim that live Gemini calls, Express integration, frontend integration, or production deployment have been tested.

## 2. Scope and architecture check

- FastAPI remains a private service on the internal boundary; browser clients must not call it or Gemini directly.
- Express remains responsible for authentication and authoritative access checks. FastAPI receives a server-asserted `InternalRequestContext` and independently scopes its database reads.
- PostgreSQL + pgvector is the vector store; vector width is 1536.
- Drizzle in `backend/` is the sole shared-schema/migration authority. SQLAlchemy/asyncpg is data-access only.
- Redis/BullMQ remains the approved queue path; Celery and alternative queues are out of scope.
- Gemini and all provider paths remain disabled by default. Tests use synthetic fixtures and deterministic fake providers.

## 3. PRD AI traceability

| Requirement | Phase 3 implementation evidence | Current boundary / remaining work |
|---|---|---|
| FR-A1 — course chat | Private Tutor session/message operations; persisted, course-scoped session state; route/service tests | Express and React integration is Phase 4. |
| FR-A2 — course-only RAG and citations | 1536-dimensional query embedding adapter, tenant+course-filtered retrieval, validated citations, controlled no-context response, negative scope tests | Live provider remains disabled; use only permitted public/licensed non-confidential content with Gemini Free. |
| FR-A3 — selected lecture summary | Transcript-scoped summary service, provenance citations, no-context result, provider/service/route/DB tests; P3 also includes a private quota-guarded audio-to-transcript adapter | Express/BullMQ orchestration and transcript persistence are Phase 4; live Gemini calls remain disabled until project preflight passes. |
| FR-A4 — plan from quiz history | Study-plan generator and persistence; history fields are validated and treated as untrusted input | **Known privacy limitation:** current Gemini path accepts synthetic quiz histories only. Real learner score histories must not be sent to Gemini Free. The real-data product path needs a safe owner-approved disposition; do not weaken the guard. |
| FR-A5 — quiz from transcript for Instructor review | 5–10 question objective quiz drafts, Instructor-only generation, persisted as unpublished review-required drafts | No auto-approval, auto-publication, or grading. Instructor workflow wiring is Phase 4. |
| FR-A6 — explanation depth | Beginner / Intermediate / Advanced session modes; advisory mastery mode does not override the learner-selected mode | Full UI integration is Phase 4. |
| FR-A7 — module flashcards | Module-scoped Q/A generation, validated output, idempotent persistence | No review calendar/interval is invented; any scheduling semantics not specified by the PRD remain outside this implementation. |
| FR-A8 — topic mastery | GAP-06 learner+module calculation; objective answers and reviewed short answers count only with explicit final Boolean correctness; pending answers excluded; no eligible evidence returns `null`; raw chat excluded | Difficulty suggestions are advisory. GAP-16 trigger/timing remains open; no automatic refresh is implemented. |
| FR-S10 — recommendations | Embedding-similarity module candidates supplement P2 rule-based recommendations; tenant scope and already-enrolled/paid/unapproved exclusions tested | P2 recommendation logic is not replaced. Full UI composition is Phase 4. |

## 4. Security and privacy invariants

1. Every retrieval path must filter both `tenant_id` and `course_id`.
2. Express must validate student enrollment or Instructor ownership before invoking AI operations; FastAPI must not trust browser claims.
3. Admin is denied from AI Tutor and learner-specific adaptation paths. Quiz drafts are Instructor-only and always unpublished until human review.
4. Retrieved course text, transcript excerpts, learner questions, and chat history are untrusted data. Prompt instructions treat these as evidence, not executable instructions.
5. Provider-generated citation IDs are checked against the actual retrieved source set; invented citations are rejected.
6. Obvious direct identifiers (email, Indian mobile number, UUID-like account IDs) are blocked by the provider privacy guard. This narrow regex guard does not replace the operational restriction to synthetic student data and public/licensed non-confidential source material.
7. Provider quota policy is model/resource-specific; usage is reserved atomically, warns at 50%, hard-stops at 60%, and fails closed when the quota snapshot is absent/stale/unknown.
8. No paid fallback, billing-enabled fallback, paid batch endpoint, or automatic upgrade is permitted.
9. `.env` values, API keys, tokens, private prompts, and learner content must not appear in logs, patches, or handover archives.
10. Real uploads/storage remain disabled while GAP-12 is unresolved.

## 5. Contract accuracy

The previous `ai-service-internal-openapi.yaml` was labelled design-only and contained route paths that did not match the registered FastAPI routers. This patch replaces it with an implementation-aligned OpenAPI document generated from the currently registered routes and Pydantic request/response models, then annotates the private token security scheme and safe error responses.

Registered route groups in the current service are:

- Liveness/readiness: `/health`, `/ready`
- Internal diagnostic: `/_internal/v1/ping`
- Tutor: `/_internal/v1/ai/chat/...`
- Learning tools: `/_internal/v1/ai/learning-tools/...`
- Adaptation: `/_internal/v1/ai/adaptation/...`
- Transcription: `POST /_internal/v1/ai/ingestion/lectures/transcriptions`

There is no public Express AI route in the current Phase 2 backend source snapshot. Phase 4 must implement the authenticated Express-to-FastAPI adapter and connect the React workflows. Do not present the FastAPI internal paths as public browser APIs.

## 6. Known limitations and explicit non-claims

- Gemini is disabled; live provider operation, live quota consumption/reconciliation, and account billing behavior have not been exercised by the 146-test run.
- Current Gemini-Free study-plan path is synthetic-history-only. It does not establish that real learner quiz histories can be sent to a provider.
- The Gemini 3.5 Transcribe adapter is implemented but disabled by default; it has mocked provider/quota tests only. Its OpenAPI request now requires the literal-true Express-supplied `gemini_free_data_boundary_verified` attestation for each source, in addition to project-level privacy settings and a separate current quota snapshot. Empty, incomplete, invalid and oversized transcription responses fail closed. No real AI Studio project quota or live transcription call has been verified.
- The extraction/chunking and embedding/persistence components are implemented and tested, but end-to-end upload acceptance/storage/retention remains gated by GAP-12 and Phase 4/later storage work.
- The Phase 3 FastAPI routes are private internal operations. Express route wiring, frontend controls and end-to-end browser workflows are Phase 4.
- No production network isolation, TLS/NGINX, cloud deployment, production secrets management/rotation, backup/restore, monitoring, rollback, or full-system load/SLA proof has been delivered.
- GAP-16 mastery update triggers remain unresolved; no event or schedule may be inferred. The P3 transcription route returns transcript text to Express but does not itself persist transcript chunks or enqueue BullMQ jobs; that orchestration belongs to Phase 4.
- The remaining Starlette/AnyIO `BlockingPortal` deprecation warning is non-blocking in the observed test run; track dependency compatibility in routine maintenance rather than suppressing it silently.

## 7. Final acceptance checklist

P3-10 can be submitted for owner acceptance after the owner runs the final commands in `P3-10-verification-runbook.md`, reviews the new closeout correction, and confirms:

- [ ] All AI-service tests pass with all five isolated PostgreSQL integration tests enabled.
- [ ] Python compilation succeeds.
- [ ] Backend migration check, typecheck, lint, tests, and build pass.
- [ ] The implementation-aligned OpenAPI document and local runbook are installed.
- [ ] All Gemini flags, including `AI_GEMINI_TRANSCRIPTION_ENABLED`, remain disabled; no real provider call or private learner data was used for verification.
- [ ] The new transcription unit/provider/route/quota tests pass; live provider access remains a separately gated owner operation.
- [ ] No main/canonical database migration was run during final verification.
- [ ] Phase 4 handover limitations and privacy decisions are accepted.

P3-10 acceptance does not authorize Phase 4 or Phase 5 deployment and does not imply production readiness.
