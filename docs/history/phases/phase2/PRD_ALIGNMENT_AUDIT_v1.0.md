> **Superseding decision — 2 December 2026:** The Phase 2-era note below describing a fractional mastery contribution from Instructor-awarded percentages is superseded by the owner-approved Phase 3 GAP-06 specification and Phase 3 Development Prompt v1.1. The operative Phase 3 rule includes a reviewed short-answer response only when the persisted final Boolean correctness result is explicit; it does not convert partial rubric/point scores into correctness. GAP-16 remains open and no automatic refresh trigger is approved. This dated audit remains below as a historical record.

# VertexLearn AI — Retrospective PRD Alignment Audit v1.0

**Audit date:** 1 December 2026\
**Product authority:** Vertexon Learning Technologies Pvt. Ltd., LMS-AI PRD v1.0 (Approved for Development)\
**Execution reference:** VertexLearn AI Master Development Plan v3.0 Final (subordinate only)\
**Project constraint:** ₹0 / $0 total spend; no paid tiers, trials, pay-as-you-go, overages or paid fallbacks.

## 1. Authority rule

The official company PRD is the absolute product authority for this project. The Master Development Plan, local implementation decisions, architecture notes and earlier assistant recommendations cannot override it. When the PRD is silent, record an ambiguity and distinguish an approved owner interpretation from a proposal. When the PRD contradicts itself, keep the contradiction visible and do not resolve it by silently preferring the Master Plan.

The zero-spend rule is an additional project constraint. It does not authorize paid usage or unapproved provider activation. Section 13 describes a suggested technology stack rather than a binding vendor mandate.

## 2. Executive result

The retrospective review found no reason to discard the implemented P2 foundation wholesale. The principal actionable problems were incorrect status/traceability documentation, permissions that exceeded the PRD's role descriptions, a certificate feature gated by an undocumented environment switch, and a unapproved provider selection in the Master Plan that needs an explicit P3 decision.

The current remediation patch:

1. Restricts manual assignment and manual quiz creation to the course-owning Instructor.
2. Restricts short-answer quiz review to the course-owning Instructor; removes Admin review and Admin individual-attempt inspection.
3. Restricts course-announcement publishing to the course-owning Instructor; Admin retains read access.
4. Preserves Admin assignment grading because the PRD role matrix explicitly grants it, while recording the conflicting API-table permission as a PRD inconsistency.
5. Enables automatic certificate issuance on the minimum course-completion interpretation described below and removes the undocumented environment gate.
6. Corrects authority and provider-selection wording; no AI provider is treated as owner-approved before P3.
7. Updates gap status records for GAP-02 through GAP-08 and adds newly discovered GAP-13, GAP-14, GAP-15 and GAP-16.

**Important verification boundary:** the owner supplied a successful 1 December 2026 full Phase 2 run (typecheck, lint, unit 23/23, build, migration/seed/db checks, DB integration 21/21 and audit 0 vulnerabilities) before this new remediation was applied. The new role and certificate regression tests in this patch have not yet been run by the owner. Do not mark this patch verified until that run passes.

## 3. Source-backed PRD traceability

| PRD requirement | PRD source | Current status | Remaining work / note |
|---|---|---|---|
| JWT auth and RBAC | FR-S1; Sections 6, 8.1, 11 | P2 backend implemented and locally tested | Secret rotation and Phase 4 frontend integration remain. |
| Student dashboard, enrollment, progress, streak | FR-S2 | Backend data/workflows implemented; frontend remains mock-driven | Phase 4 integration. |
| Catalogue rating filter/search | FR-S3 | GAP-05 owner-approved rating source implemented and owner-verified; API/catalogue backend works | Frontend wiring remains Phase 4. |
| Video resume and speed control | FR-S4 | Progress storage exists; production video delivery is not complete | GAP-10 / P4 proof and integration. |
| Timestamped notes/bookmarks | FR-S5 | P2 backend implemented and tested | Frontend integration remains P4. |
| Assignment uploads | FR-S6 | Not enabled | GAP-12 file extensions, size, storage, retention and audit policy remain open. |
| MCQ, multi-select, short answer; objective auto-grade | FR-S7 | Implemented with objective grading; current remediation narrows manual answer review to course Instructor | PRD does not define short-answer manual grading, partial credit or review roles; record Instructor review as implementation interpretation. |
| Certificate PDF on 100% module completion | FR-S8; certificate schema; Section 9.3 course-completion job | G08 code in this patch enables automatic one-per-course certificate issuance after all lectures are complete | Owner must verify patch; P4 must integrate authoritative player progress. |
| Badges | FR-S9 | P2 milestone awards implemented | Frontend integration remains P4. |
| Recommendations | FR-S10 | Deterministic quiz-based P2 recommendation path implemented | AI/embedding personalization belongs to P3. |
| AI tutor, RAG, summaries, study plans, generated quizzes, modes, flashcards, mastery | FR-A1–FR-A8 | Not implemented in P2 by design | P3. FR-A8 GAP-06 approved; module mastery formula documented for P3. |
| Instructor course creation/pricing | FR-I1 | Metadata and numeric price exist; thumbnail upload unavailable | GAP-12 upload policy; a price does not imply checkout. |
| Lecture video/PDF/slide uploads | FR-I2 | Not enabled | GAP-12 remains open. |
| Assignments/rubrics/deadlines | FR-I3 | Course-owning Instructor creates assignment; assignment grading is available to Instructor and Admin per the PRD role matrix | PRD Section 8.4 says Instructor-only grading while Section 11 grants Admin grading. See Section 5. |
| Manual/AI quiz authoring | FR-I4 | Instructor manual quiz creation implemented; AI quiz generation/review belongs to P3 | Admin role matrix includes AI-quiz approval; it does not grant Admin manual quiz creation. |
| Instructor analytics | FR-I5 | Route intentionally returns 503 | GAP-09 formulas and time window must be approved. |
| Announcements | FR-I6 | Course-owning Instructor publishes; Admin can read for oversight | Previous Admin publish permission removed in this patch. |
| Admin approval/user/role/governance | FR-AD1, FR-AD2, FR-AD4 | Course approval and user/role/suspend paths implemented | Account deletion is an unresolved PRD/API discrepancy (GAP-14). |
| Admin platform analytics/revenue | FR-AD3 | Route returns 503 | GAP-02 provides a payment record/revenue aggregation foundation; GAP-09 reporting window/currency/formulas remain unresolved. No synthetic or fabricated rows. |
| Reported forum moderation | FR-AD5 | GAP-04 implemented and owner-verified; resolve soft-hides and dismiss leaves visible | Frontend integration P4. |
| Threaded discussion forum | Section 3.1 | GAP-03 implemented and owner-verified | Frontend integration P4. |

## 4. Retrospective gap and implementation review

| Item | Alignment finding | Resolution / status |
|---|---|---|
| GAP-01 Multi-tenancy | PRD says multi-tenant-ready but does not prescribe tenant table/column layout. | Owner-approved one-default-tenant model implemented in P2-2. No tenant UI or billing. |
| GAP-02 Payments/revenue | Full payment gateway is explicitly out of scope, but PRD includes a payments entity and Admin revenue KPI. | Owner-approved no-checkout/no-processor rule; tenant payment records and successful-only aggregation added. Owner verified 1 Dec 2026. Revenue display remains blocked by GAP-09 and missing currency/window semantics. |
| GAP-03 Threaded discussions | PRD requires per-course threaded discussions; original DDL lacked parent-post relation. | Owner-approved nested-reply model implemented; owner verified. |
| GAP-04 Report moderation | FR-AD5 requires Admin moderation of reported forum content; original schema lacked a report workflow. | Owner-approved minimal report model and soft-hide workflow implemented; owner verified. |
| GAP-05 Ratings | FR-S3 requires a rating filter, but rating source is unspecified. | Owner-approved enrolled-Student star-rating source implemented; owner verified. This interpretation is not stated in the PRD. |
| GAP-06 Topic mastery | FR-A8 requires per-topic mastery; topic unit and formula were not specified in the PRD. | **Superseded by owner-approved Phase 3 GAP-06 (1 December 2026):** module-as-topic, learner/module aggregation; count an eligible answer only with an explicit final Boolean correctness value. Reviewed short answers do not derive correctness from awarded points. Pure read-only calculation is implemented in P3. |
| GAP-07 Short-answer grading | PRD says objective question types auto-grade; it does not define short-answer review roles. | This patch removes unsupported Admin quiz review and attempt inspection. Instructor review of a non-empty short answer is the conservative P2 workflow, explicitly an implementation interpretation. Owner verification required. |
| GAP-08 Certificate trigger | FR-S8 says 100% module completion; table is learner/course; Section 9.3 says course-completion job. | This patch enables automatic one-per-course issuance after all existing lecture learning units are completed. Empty modules add no lecture item; zero-lecture courses do not issue. This is the minimum interpretation needed to connect the PRD trigger and schema. Owner verification required. |
| GAP-09 Analytics | PRD names the metrics but not formulas, windows, denominators, timezone or currency. | Pending; Admin and Instructor analytics stay 503. A proposed definition set is in `GAP-09-analytics-proposal.md`; no metric is exposed until owner decision. |
| GAP-10 Video delivery | PRD mentions chunked/progressive playback and CDN/HLS design; implementation and access proof remain later-phase work. | Conditional P4 video pipeline/proof. Do not claim production HLS complete. |
| GAP-11 API coverage | Earlier API draft did not capture all later P1 UI/PRD workflows. | Keep OpenAPI synchronized with registered P2 routes; Phase 4 integration remains. GAP-13 through GAP-16 are separate newly identified source omissions and ambiguities. |
| GAP-12 Upload/privacy/retention | FR-S6/FR-I2 require uploads, but safe file policy/storage/retention specifics are absent. | Assignment, lecture and thumbnail upload paths remain blocked until exact policy decisions and private storage controls are approved. |

### Newly discovered PRD requirements / specification conflicts

| ID | PRD basis | Current finding | What is needed |
|---|---|---|---|
| GAP-13 — leaderboard | Section 8.6 explicitly lists `GET /leaderboard/:courseId` by quiz score/engagement. | Route is absent. Ranking formula, reporting window, eligibility, visibility and tie-break rules are unspecified. | Owner decision on ranking and privacy rules before implementation. |
| GAP-14 — account deletion | FR-AD2 says Admin can delete accounts; Section 8.7 does not list a delete endpoint or semantics. | No destructive endpoint exists, appropriately avoiding an irreversible assumption. | Company decision on soft deletion/anonymization, retention, cascades, reactivation and audit. |
| GAP-15 — Admin course creation | Section 5.3/8.2 describe Instructor course creation; Section 11 says Admin can create/edit any course. | Admin creation remains disabled; Admin editing existing courses/material follows the role matrix. | Company clarification on creation authority and Instructor ownership assignment. |
| GAP-16 — mastery update trigger | FR-A8 requires topic mastery to adapt chat/quiz difficulty; Section 9.2 says a background job updates mastery “based on the interaction” after an AI Tutor exchange. | P3 implements the owner-approved pure learner/module calculation and advisory difficulty output. Automatic refresh triggers/timing remain unresolved; do not infer a chat-, assessment-, grading- or schedule-trigger. | Owner clarification before an automatic refresh trigger is implemented. |

## 5. PRD internal contradictions and missing contract details

These are source-document issues, not permission to pick whichever side is convenient:

1. **Assignment grading:** Section 8.4 lists `PUT /submissions/:id/grade` as Instructor. Section 11 says Admin can grade assignments. The current backend preserves the explicit Admin permission in Section 11; this patch adds regression coverage. The company should reconcile the PRD text.
2. **Course edit and lecture upload:** Section 8.2 lists course/module/lecture write endpoints for the owning Instructor. Section 11 says Admin can edit any course and upload lecture material. Existing Admin course management follows the explicit role matrix. Clarification is needed if that matrix was not intended to authorize all such writes.
3. **Account deletion:** FR-AD2 says Admin can suspend/delete accounts. Section 8.7 lists account listing, role assignment and suspension but no delete operation. The deletion mode (soft delete, anonymization, cascade/retention, audit handling, reactivation) is unspecified. No DELETE API is added by assumption (GAP-14).
4. **Leaderboard:** Section 8.6 explicitly lists `GET /leaderboard/:courseId` “by quiz score/engagement.” The implementation lacks the route, and the PRD does not specify score/engagement weights, time window, tie-break rules or visibility scope. This is a missing explicit operation, not optional scope (GAP-13).
5. **Short-answer scoring:** FR-S7 supports short-answer questions but only says objective types auto-grade. It does not prescribe manual review, partial credit, timeout or answer key/review roles. Current Instructor-only review is an implementation choice, not company text. Separately, the owner-approved Phase 3 GAP-06 rule includes a short answer only after Instructor review and only when the persisted final Boolean `is_correct` value is explicit. Do not map awarded points/partial credit to a correctness value.
8. **Mastery update trigger:** Section 9.2 says the background job updates mastery “based on the interaction” after an AI Tutor exchange. The owner-approved GAP-06 numeric policy excludes raw chat text and uses graded assessment evidence. The P3 calculation now uses graded evidence only. The precise trigger/timing remains unresolved; do not add automatic recalculation until GAP-16 is clarified.
6. **Certificate denominator:** FR-S8 does not define what makes a module complete. The current data model persists lecture completion; the patch uses every lecture in the course as the denominator. Phase 4 must ensure player progress is not falsely asserted by the browser.
7. **Currency:** the payments entity has `amount` but no currency. Revenue cannot be safely combined or labeled across currencies without a company decision. No currency assumption is introduced.

## 6. Technology and zero-spend alignment

- PRD Section 13 labels its technology list as a suggested stack and names Anthropic API (Claude models); it does not impose a mandatory AI vendor. Gemini in the Master Plan is a proposal, not an owner-confirmed provider decision. No provider is activated in P2. The later Master Development Plan v3.0 Final selects Gemini API Free Tier conditionally. P3 implements guarded adapters, but all provider features remain disabled until live AI Studio model access, billing state, model-specific quotas and data-use terms are verified. No paid path is permitted.
- The selected Redis/BullMQ/PostgreSQL/Express stack is within the PRD's suggested options and is implemented locally. Exact cloud/free-tier choices remain subject to the zero-spend quota guardrails.
- Warn at 50% and hard-stop at 60% of finite free quotas; fail closed when usage is stale or unknown. No paid fallback is permitted.

## 7. Non-functional requirement verification status

| PRD NFR | Evidence/status | Remaining proof |
|---|---|---|
| p95 <300 ms under 100 concurrent users | Not yet load-tested against the final integrated system | P4/P5 load test; no claim of compliance now. |
| Stateless horizontal scaling | Core API is designed without process-local user session state; production multi-instance operation not proved | P5 deployment/load proof. |
| Password hashing, JWT, RBAC, input validation | Implemented and covered by local tests | Security review and secret rotation remain. |
| 99.5% uptime | Not measured; local phase cannot establish production SLO | P5 evidence; zero-spend hosting feasibility must be checked. |
| PII encrypted at rest | Not independently demonstrated in current local database environment | Verify database/storage encryption configuration before production. |
| Access logs retained | Structured request logging exists; retention/deletion policy is not defined | Set a retention policy and verify storage. |
| WCAG 2.1 AA | Owner-reported frontend accessibility checks exist; no independent conformance audit | P4 accessibility test and audit. |
| Structured logs/tracing/health checks | Structured logs, request IDs and liveness/readiness endpoints exist; distributed tracing not demonstrated | Add/verify tracing at integration if required. |
| Redis cache and rate limiting | Catalogue/cache and 10/min auth + 100/min authenticated rate limits implemented | Verify production quota/availability and leaderboard caching after GAP-13. |

## 8. P2-10 release gates

P2-10 remains open until the owner verifies the new G07/G08 remediation on Node 24 and the final extracted release package on a separate empty database. Also required: confirmation that the previously exposed JWT signing secret was rotated privately, OpenAPI/YAML and route alignment, and any final handover evidence required by the assessment. Do not claim full PRD completion, fresh-clone verification or Phase 2 completion before these gates pass.


## 9. Additional PRD internal conflict — Admin course creation

Section 5.3 and Section 8.2 describe course creation as Instructor functionality and make `POST /courses` Instructor-only. Section 11 instead gives Admin the capability “Create/edit own course — Yes (any course)”. Existing-courses Admin editing, module management and lecture metadata management are implemented. Course creation remains Instructor-only because the PRD does not say how an Admin-created course is assigned to an Instructor, and silently storing an Admin as the Instructor owner would change the meaning of the `instructor_id` field. Track this as GAP-15 for company clarification; do not claim it is resolved.
