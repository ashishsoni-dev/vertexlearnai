# Phase 3 PRD Traceability Snapshot

This is a Phase 3 traceability snapshot against the official LMS-AI PRD v1.0. It does not change PRD scope.

| PRD ID | Phase 3 evidence | Status for Phase 3 handover |
|---|---|---|
| FR-A1 | Internal course-scoped Tutor session and message operations; persistence tests | Implemented in AI service; Express/UI integration reserved for Phase 4 |
| FR-A2 | Course-only retrieval, tenant+course filters, citations checked against retrieved chunks, no-context response, malicious-source tests | Implemented and tested with synthetic/public-safe fixtures; live provider remains disabled |
| FR-A3 | Selected lecture transcript summary, key points and provenance citations; private quota-guarded Gemini 3.5 Transcribe adapter accepts the FFmpeg WAV output, verifies source provenance and data-boundary attestation, reserves/settles model quota, and returns a validated transcript | Summary and transcription adapters implemented; Express/BullMQ orchestration, transcript persistence and UI integration are Phase 4. The live provider remains disabled until project preflight passes |
| FR-A4 | Study-plan operation consumes validated quiz-history records and persists generated plan | Synthetic history only under current Gemini-Free privacy boundary; real-history path remains blocked pending owner-approved disposition |
| FR-A5 | 5–10 question quiz draft, Instructor-only generation, persisted unpublished/review-required state | Implemented; no auto-approval, auto-publication or AI grading |
| FR-A6 | Beginner / Intermediate / Advanced mode support; advisory mastery suggestion preserves explicit user-selected mode | Implemented in AI service; UI integration reserved for Phase 4 |
| FR-A7 | Module-scoped Q/A flashcard generation and persistence | Implemented; no unspecific spaced-repetition timing is invented |
| FR-A8 | Pure learner/module mastery calculation using GAP-06; quiz difficulty and explanation suggestion | Calculation/route implemented; no automatic update triggers because GAP-16 remains open |
| FR-S10 | Embedding-similarity module recommendations supplement existing rule-based recommendations | Implemented as a supplemental service; P2 recommendation logic is not replaced |

## Supporting platform requirements

- Python 3.12 + FastAPI private service: implemented.
- PostgreSQL + pgvector, 1536 dimensions: isolated DB migration and persistence verified.
- Tenant/course isolation: negative retrieval and adaptation tests passed.
- Provider quotas: persisted reservation/settlement; atomic concurrency test; 50% warning/60% hard-stop policy; fail-closed stale/unknown quota behavior.
- Provider privacy: no real learner PII/private score histories/confidential source content in Gemini-Free tests; live provider disabled. Every transcription request additionally requires a trusted Express `gemini_free_data_boundary_verified=true` attestation for that specific source.
- Migrations: Drizzle only; no Python schema mutation path.

## Explicit remaining limitations

1. No Express route or React integration in Phase 3; Phase 4 owns that work.
2. Real learner quiz-history study plans are blocked from Gemini Free; do not weaken the synthetic-only contract.
3. Real file upload and production content storage are blocked by GAP-12 and later-phase policy.
4. Mastery update trigger/timing is open under GAP-16.
5. No cloud/public deployment or production readiness proof is included.
