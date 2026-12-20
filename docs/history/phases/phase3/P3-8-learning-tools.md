# P3-8 — Learning Tools

## Scope

This implementation covers the Phase 3 learning-tool services mapped to PRD FR-A3, FR-A4, FR-A5 and FR-A7:

- Summarize a selected lecture transcript into key points.
- Generate a study plan from quiz-score history, subject to the Free-tier privacy gate below.
- Generate a 5–10 question objective quiz draft from a selected lecture transcript for Instructor review.
- Generate question/answer flashcards from a module's permitted lecture transcripts.

This is an internal FastAPI capability only. It does not wire the Phase 1 frontend or expose a browser-facing route. Express remains the external authentication and authorization boundary; internal requests must carry server-validated tenant, course, user, role and resource scope.

## Internal routes

All routes are under `/_internal/v1/ai/learning-tools` and require the existing private service authentication dependency:

| Method | Path | Purpose |
|---|---|---|
| POST | `/lectures/summary` | Selected-lecture summary with verified source-chunk citations |
| POST | `/lectures/quiz-drafts` | Instructor-only 5–10 question unpublished quiz draft |
| POST | `/modules/flashcards` | Q/A flashcards for the selected module |
| POST | `/study-plans` | Study plan from an explicitly synthetic quiz-score history |

The `context` object is an internal server-to-server contract. Do not accept browser-authored tenant, course, user, role, module or lecture claims as trusted authorization data.

## Authorization and source restrictions

- Students must be enrolled in the approved course; instructors must own the course. Admin is denied from these learning-tool operations.
- Module IDs are checked against the same tenant and course before transcript/resource access.
- Lecture transcript reads require both `tenant_id` and `course_id`, plus selected module and lecture scope.
- Only transcript chunks whose provenance classification is `synthetic`, `public` or `licensed` are eligible. Records marked confidential (including `is_confidential`) are rejected.
- Direct identifiers detected by the existing provider privacy guard (email addresses, Indian mobile numbers and UUID-like identifiers) are rejected before provider calls. This is an additional guard, not a substitute for the source-classification requirement.
- Prompt inputs are serialized as untrusted JSON data. Transcript and history fields are never placed in instruction position.

## Free-tier privacy limitation — study plans

The PRD requires study plans based on quiz-score history (FR-A4). The approved Gemini Free privacy boundary prohibits sending real learner score histories, personal records or other private learner data to the provider. Accordingly, this P3 implementation accepts **synthetic quiz history only** (`history_data_classification: "synthetic"`) and rejects other classifications.

Do not relabel real learner history as synthetic. Real-history study-plan generation remains disabled until an owner-approved privacy-compliant provider or processing approach is available within the zero-spend policy. No paid fallback is implemented.

Lecture summaries, quiz drafts and flashcards likewise require synthetic, public or licensed non-confidential transcript content. Real private uploads/storage remain gated by the unresolved GAP-12 policy.

## Quiz draft safeguards

- Only the owning Instructor may request a quiz draft. Student and Admin requests are rejected.
- The requested question count is constrained to 5–10.
- Only objective MCQ and multi-select question forms are created.
- The draft is stored in the existing Drizzle-owned `quizzes`, `quiz_questions` and `quiz_options` tables with `is_ai_generated = true`, `generated_from_lecture_id` set and `is_published = false`.
- The result status is `review_required`. It is never auto-approved, auto-published or auto-graded. Instructor review remains mandatory (GAP-07).

## Persistence and ownership

The Python SQLAlchemy definitions in `app/db/schema.py` are data-access mappings only. Existing tables are reused:

- `quizzes`, `quiz_questions`, `quiz_options`
- `flashcards`
- `study_plans`
- `document_chunks`, `lectures`, `modules`, `courses`, `enrollments`

No new table or migration is introduced by P3-8. Drizzle in `backend/` remains the only authority for shared database schema changes. Quiz and flashcard generation use deterministic identifiers/unique constraints to make retries idempotent. Study plans are scoped to tenant, learner and course.

## Provider and quota behavior

- `AI_GEMINI_LEARNING_TOOLS_ENABLED` defaults to `false`.
- Provider construction also requires the existing Gemini enablement, API key, age/data-boundary confirmations, database connection and current shared Tutor/Gemini generation quota snapshot.
- Learning tools share the existing Gemini generation quota ledger and scope with Tutor so separate feature counters cannot oversubscribe the same model quota.
- Reservation occurs before the provider call; actual prompt-token usage is settled afterward. Unknown quota state fails closed. There is no paid model fallback or unbounded retry.
- No real Gemini request is required or made for the included tests.

## Deliberate non-scope

- Frontend wiring and browser-facing integration (Phase 4).
- A spaced-repetition calendar/interval algorithm; FR-A7 requires module Q/A flashcards, but does not define interval semantics.
- Any automatic quiz approval, publishing or grading.
- AI grading of short answers, voice chat, web-search grounding or unrelated AI features.
- Real private course uploads or storage while GAP-12 remains unresolved.
