# P3-9 — Mastery, difficulty adaptation and embedding recommendations

**Work package:** P3-9 — Adaptation\
**PRD:** FR-A8 (module mastery feeding chat/quiz difficulty); FR-S10 (embedding similarity complements existing rule-based recommendations)\
**Authority:** Official LMS-AI PRD v1.0; Master Development Plan v3.0; Phase 3 Development Prompt v1.1; owner-approved GAP-06 specification dated 1 December 2026.

## 1. Mastery calculation

The first topic unit is the existing course module. Mastery is derived per authenticated learner and module from persisted `quiz_attempts`, `quiz_questions`, and `quiz_answers` data:

`mastery_percent = correctly answered eligible graded answers / total eligible graded answers * 100`

The calculation includes submitted objective answers with final boolean correctness and short answers only after manual Instructor review with a timestamp and explicit boolean correctness. It excludes in-progress/unsubmitted attempts, unanswered questions, pending short answers and any answer without a final correctness value. A module with no eligible evidence returns `null` / `not_assessed`, while a module with eligible answers and no correct answers returns a valid `0%`. Chat messages are never mastery evidence.

The service re-derives the result from unique answer rows on request; no counters are incremented and no update event/trigger is selected. GAP-16 remains open and unchanged.

## 2. Difficulty policy

The approved GAP-06 document requires deterministic bands but does not specify exact values. P3-9 therefore documents these Phase 3 engineering defaults:

- `null`: Intermediate (neutral default)
- `<40%`: Beginner
- `40%–<80%`: Intermediate
- `80%–100%`: Advanced

One pure helper returns both the suggested chat explanation mode and quiz difficulty. The Tutor response includes `recommended_mode` as an advisory alongside the learner's explicit session `mode`; the user's explicit selection is not overridden. The mastery API returns `recommended_quiz_difficulty` for the trusted Express flow to consume. Full app/quiz wiring remains Phase 4.

## 3. Embedding-similarity recommendations

The service identifies the learner's lowest-mastery assessed module in the authorized course. It builds a bounded, normalized centroid from that module's existing 1536-dimensional vectors and finds similar modules in other courses within the same tenant. Candidate courses must be approved, free and not already enrolled by the learner. This is a supplemental result for Express to combine with the existing P2 rule-based recommendations; P3 does not replace, overwrite or persist into the existing P2 recommendation table.

No provider call is used. Recommendations use vectors already stored in pgvector.

## 4. Internal API

| Method | Path | Purpose |
|---|---|---|
| POST | `/_internal/v1/ai/adaptation/module-mastery` | Current learner's mastery and suggested chat/quiz difficulty for the trusted module context |
| POST | `/_internal/v1/ai/adaptation/embedding-recommendations` | Supplemental similar modules based on the weakest assessed module in the trusted course context |

Both routes require the internal service token and a server-asserted context. Student role is required. The repository re-checks enrollment and enforces tenant/course predicates.

## 5. Schema and migration ownership

No database DDL is introduced. The AI service adds SQLAlchemy read-only mappings for existing P2 assessment tables and extends existing read-only mappings with `courses.price`. The shared schema remains Drizzle-owned in `backend/`. Do not run `db:generate` or `db:migrate` for P3-9.

## 6. Verification

Unit and route tests cover eligibility, percentages, no-evidence state, zero mastery, duplicate answer IDs, difficulty thresholds, internal auth, Admin denial, and Tutor advisory-mode behaviour. The isolated PostgreSQL test covers real answer aggregation, reviewed short answers, excluded pending/incomplete evidence, weak-module selection, vector similarity, same-tenant restriction, enrolled/paid candidate exclusion and authorization denials.

The PostgreSQL test is restricted to `127.0.0.1:5433/vertexlearn_phase3_test` and uses synthetic records only. It cleans up its test records. No migration is needed.
