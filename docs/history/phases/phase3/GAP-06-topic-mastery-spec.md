# GAP-06 — Topic Mastery Specification

**Requirement:** PRD FR-A8 — per-topic mastery score feeding difficulty adjustment for chat and quizzes (Priority P1)\
**Decision status:** Owner-approved 1 December 2026\
**Implementation phase:** Phase 3 — AI Service\
**Current implementation status:** Implemented in P3-9 as a pure, read-only calculation over trusted, persisted answer outcomes. No automatic refresh trigger or scheduler is implemented.

## 1. Purpose

Track a learner's demonstrated mastery for each learning topic and use that result to adapt the difficulty of AI Tutor chat explanations and quizzes. The score must be based on persisted assessment outcomes rather than unverified assumptions about a learner's understanding.

## 2. Topic and record model

- The first topic unit is an existing course **module**. A separate topic taxonomy is not introduced for this scope.
- Store or derive one mastery result for each **learner-module** pair.
- Resolve the module through its course and tenant. Every read, write, aggregation and background job must remain within the authenticated learner's tenant/course/module scope.
- Do not expose another learner's mastery record or allow the client to supply an arbitrary learner or tenant identifier.

## 3. Calculation

For a learner and module:

`mastery_percent = (correct_eligible_graded_answers / total_eligible_graded_answers) * 100`

The result is cumulative across the learner's eligible graded answers from submitted quiz attempts associated with that module.

### Eligible evidence

- **MCQ and multi-select:** Include an answer only after the attempt is submitted and the answer has a final correctness value (`true` or `false`).
- **Short answer:** Exclude while pending Instructor review. After manual Instructor grading, include only when the stored result is an explicit final correct/incorrect outcome compatible with the same correctness calculation. Do not infer correctness from free-text feedback or convert partial rubric/point grades into a binary result without a separate approved rule. Do not use AI to grade short answers under this decision.
- **Incomplete/unsubmitted attempts:** Exclude.
- **Unanswered questions:** Exclude.
- **Retries/reprocessing:** A stored answer outcome contributes once. Background-job retries must not increment counters more than once; recompute from authoritative answer rows or use an idempotent event/update strategy.

### No-evidence state

When the learner has no eligible graded answers for a module, the result is `null` / `not_assessed`, not `0%`. A zero score is valid only when at least one eligible answer has been graded and none is correct.

## 4. Calculation and refresh boundary

- Ordinary chat messages and AI responses are not correctness evidence. They must not directly raise or lower the numeric mastery percentage.
- P3 implements a pure calculation that re-derives the learner/module result from trusted graded answer rows when requested by an authorized internal service call.
- No background refresh is enqueued by chat, quiz submission or manual grading in P3. No scheduler, periodic job or automatic trigger is implemented.
- The PRD Section 9.2 interaction-trigger wording remains recorded as GAP-16. Its precise relationship to a calculation based only on graded evidence has not been approved. Do not invent or activate a trigger until GAP-16 is resolved.
- Repeated reads recompute from authoritative answer rows; no counters are incremented, so calculation retries do not double-count evidence.

## 5. Adaptive difficulty consumers

Use the same learner-module mastery result as an input to:

1. AI chat explanation difficulty/depth.
2. Quiz difficulty selection or adjustment.

The exact numeric bands and their mapping to the PRD's chat/quiz difficulty settings are not defined by the PRD or the owner decision. They must be explicitly specified, deterministic, documented and tested as part of Phase 3 implementation. A missing (`null`) mastery score must use a documented neutral/default behaviour rather than being treated as 0%.

The AI service must use only the mastery value for the authenticated learner and authorized module/course. Do not mix scores across learners, modules, courses or tenants.

## 6. Required Phase 3 verification

Phase 3 tests must cover at least:

- Correct percentage for multiple submitted/graded attempts.
- Incorrect answers included in the denominator.
- Pending short answers and incomplete attempts excluded.
- Manually graded short answers included only for explicit final correctness outcomes.
- Unanswered items excluded.
- `null` / `not_assessed` when there is no eligible evidence; valid `0%` when graded evidence exists but none is correct.
- Reprocessing or retry does not double-count an answer.
- Learner, module, course and tenant isolation.
- The same mastery result is consumed by chat and quiz difficulty adaptation.
- Deterministic behaviour when mastery is missing and at every configured difficulty boundary.

## 7. Phase boundary

The pure mastery calculation, internal read path and advisory chat/quiz difficulty outputs are implemented in Phase 3. No schema migration or automatic refresh job was added for mastery. Phase 4 connects the existing internal contract to the Express and frontend workflows and verifies end-to-end authorization and display. GAP-16 remains open; Phase 4 must not create a refresh trigger unless it is explicitly resolved.

## 8. Source traceability

- **Official LMS-AI PRD v1.0:** FR-A8 requires per-topic mastery feeding difficulty adjustment for chat and quizzes; the AI Tutor request flow describes a background update after an interaction. The PRD does not define the topic entity or numeric formula.
- **Master Development Plan v3.0 Final:** GAP-06 proposes a module as the first topic unit and a learner-module score calculated from correct graded objective answers divided by all graded objective answers. The plan assigns FR-A8 to Phase 3 and marks the proposed interpretation as requiring owner confirmation.
- **Owner decision (1 December 2026):** Approves the interpretation recorded in this specification.
