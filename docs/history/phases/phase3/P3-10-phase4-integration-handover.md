# Phase 4 Integration Handover — VertexLearn AI

**Handover point:** after Phase 3 owner acceptance\
**Governing scope:** Official LMS-AI PRD v1.0 and Master Development Plan v3.0 Final

## 1. What Phase 3 provides

Phase 3 supplies a private FastAPI AI service with internal-token protection, source extraction/chunking, FFmpeg audio extraction, a private quota-guarded Gemini 3.5 Transcribe adapter, embedding/quota abstractions, PostgreSQL/pgvector persistence and retrieval, Tutor operations, learning-tool operations, mastery calculation, and embedding-similarity recommendations.

The service contract is documented in `ai-service-internal-openapi.yaml`. It is an internal Express-to-FastAPI contract, not a public browser API.

## 2. Required Phase 4 trust boundary

1. The browser calls only the Core LMS Express API.
2. Express authenticates the current user and derives tenant/user/role from the verified session; never accept these claims from the browser body.
3. Before forwarding an AI operation, Express verifies tenant membership, course enrollment for students, or course ownership for instructors, as applicable.
4. Express constructs the trusted `InternalRequestContext` and forwards it with `X-Internal-Service-Token` over a private service connection. For Gemini-Free transcription only, Express must also set `gemini_free_data_boundary_verified=true` after checking that this specific source is synthetic or public/licensed, non-confidential, and does not contain prohibited learner personal/private data. Never accept this attestation from the browser.
5. FastAPI independently enforces role, course scope, and tenant/course filters. It must not become a public endpoint.
6. Never place the internal token or Gemini key in frontend bundles, browser storage, URLs, analytics, or client logs.

## 3. Integration responsibilities by capability

| Capability | Express responsibility | Frontend responsibility |
|---|---|---|
| Tutor chat (FR-A1/A2/A6) | Create/load session under verified user+course; forward trusted context and request ID; preserve authorization failures; avoid logging message content | Call Express only; display answer, explicit mode, no-context state and verified citations; do not construct citation IDs or tenant scope |
| Lecture summary / transcription (FR-A3) | Resolve selected lecture inside authorized course; for audio use the private P3 transcription route with `gemini_free_data_boundary_verified=true` only after per-source review, then pass transcript text into existing ingestion/summary pipeline; keep queue work in existing Node/BullMQ worker | Show summary and source anchors for the selected lecture |
| Study plan (FR-A4) | Read quiz history from trusted server-side records; do not accept client-supplied scores as authoritative | Show plan only after Express authorizes the learner and history source |
| Quiz draft (FR-A5) | Require owning Instructor; preserve draft/review-required state; never auto-publish/approve/grade | Show draft in Instructor review workflow; approval remains an explicit Instructor action |
| Flashcards (FR-A7) | Verify module access and learner/instructor role; scope stored cards by tenant/course/module | Render Q/A revision cards; do not invent spaced-repetition intervals not defined by the approved requirements |
| Mastery/adaptation (FR-A8) | Supply learner/course/module context from trusted records; do not create a periodic update trigger under GAP-16 | Show `null` as not assessed, not 0%; treat recommended mode/difficulty as advisory unless the approved workflow says otherwise |
| Embedding recommendations (FR-S10) | Merge supplemental embedding results with P2 rule-based recommendations without replacing or mutating P2 logic | Present the combined results according to the approved UI design; preserve source distinction if needed |

## 4. Privacy gate for study plans and provider use

Current Gemini-Free policy permits only synthetic student data and public/licensed non-confidential course material. The Phase 3 study-plan provider contract is explicitly restricted to `history_data_classification: synthetic`.

**Do not pass real learner quiz histories to Gemini Free.** Before FR-A4 can operate on real score histories, the owner must approve a safe disposition consistent with the zero-spend rule and privacy requirements. A local/deterministic alternative must not be added as a silent substitute; treat it as a scoped design decision.

Before any provider flag is enabled, re-check current AI Studio model access, billing disabled state, model/resource RPM/TPM/RPD, quota reset window, privacy/data-use terms, 50% warning and 60% hard-stop wiring. If any value is stale or unknown, fail closed.

## 5. Ingestion and asynchronous work

- Do not enable real uploads or production object storage until GAP-12 and the applicable later-phase storage/security requirements are resolved.
- Use public/licensed, non-confidential source material or synthetic fixtures for any provider-backed pre-production test.
- When asynchronous ingestion/transcription is integrated, use the existing Redis 7.4 + Node/BullMQ 5 queue path. The P3 FastAPI transcription route is an authenticated internal operation, not a browser endpoint or queue consumer. Express/worker must pass only approved synthetic/public/licensed source material until the Gemini Free data-use restriction can be met. Do not introduce Celery, a Python queue, or a second system of record.
- Preserve deterministic source hashes, provenance, idempotency keys, and the existing tenant/course constraints.

## 6. Phase 4 entry checklist

- [ ] Owner has accepted Phase 3 closeout and its limitations.
- [ ] Express AI route design is reviewed against the implementation-aligned OpenAPI contract.
- [ ] User/tenant/course authorization is tested before every AI request.
- [ ] Service-to-service token is configured server-side only and private connectivity is established.
- [ ] Real learner score history remains blocked from Gemini Free until an approved privacy-safe disposition exists.
- [ ] GAP-12 upload/storage requirements are resolved before real upload enablement.
- [ ] GAP-16 triggers remain untouched unless the owner explicitly resolves them.
- [ ] Browser-to-FastAPI and browser-to-Gemini direct access are prohibited by design and tests.

Phase 4 integration is not included in the Phase 3 patch. No production release is implied.
