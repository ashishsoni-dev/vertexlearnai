# P4-4C — AI Learning Tools Proxy and Student UI

## Scope

This increment connects two existing Phase 3 learning-tool capabilities through the approved browser → Express → private FastAPI boundary:

- Lecture summaries for an enrolled Student or owning Instructor.
- Persisted module flashcards for an enrolled Student or owning Instructor.

The same Express proxy also exposes the existing Instructor-only unpublished quiz-draft capability so its security boundary and internal contract are ready for the next UI slice. The current Student UI does not create or publish quizzes.

## Public Express routes

- `POST /api/v1/ai/lectures/{lectureId}/summary`
- `POST /api/v1/ai/modules/{moduleId}/flashcards` with optional `card_count` (1–30, default 10).
- `POST /api/v1/ai/lectures/{lectureId}/quiz-drafts` — Instructor owner only; optional `question_count` (5–10, default 5); always stored unpublished for instructor review.

The browser sends only resource IDs and bounded options. Express resolves course/module/lecture relationships from tenant-scoped database records, checks approved-course enrollment or Instructor ownership, derives the authenticated actor context, and supplies a trusted request ID. Browser-supplied `tenant_id`, `user_id`, role and internal context are rejected.

## Private FastAPI calls

- `POST /_internal/v1/ai/learning-tools/lectures/summary`
- `POST /_internal/v1/ai/learning-tools/modules/flashcards`
- `POST /_internal/v1/ai/learning-tools/lectures/quiz-drafts`

The internal token and request ID are sent only by Express. The Node client validates bounded response schemas, applies the existing timeout/response-size/error policy, and never returns raw provider detail.

## UI behaviour

The Student AI Tutor adds lecture-summary and module-flashcard actions. A lecture with no indexed transcript returns an explicit `no_context` state with no generated points or citations. Flashcards are shown from the persisted response and can be revealed one at a time. When the private service/provider is unavailable, the UI shows the safe API error; no mock answer or local fake deck is substituted.

## Explicit restrictions

- Gemini/provider flags remain unchanged and disabled. No live provider call is enabled by this patch.
- Study-plan generation from real learner history is not exposed because FR-A4 permits only synthetic quiz history to Gemini Free; no fabricated synthetic dataset is introduced.
- Mastery refresh triggers are not added under GAP-16.
- AI quiz drafts remain `is_published: false`, `status: review_required`; no automatic approval, publication or grading is added.
- No database migration, new package or new provider is introduced.
