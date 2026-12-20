# P4-2A — Student dashboard integration

> **Historical checkpoint status:** The status line below records the state when this implementation slice was prepared. It is not the current integrated verification result. For current owner-run test results, limitations and blocked items, use [`../../../testing/ACCEPTANCE-EVIDENCE.md`](../../../testing/ACCEPTANCE-EVIDENCE.md) and [`P4-8-final-closeout-and-handover.md`](P4-8-final-closeout-and-handover.md).

**Status:** Implemented in the Phase 4 working checkpoint; awaiting owner-machine typecheck, lint, build and browser verification.\
**Scope:** Student dashboard data only. This does not complete P4-2.

## Product requirements

- **FR-S2:** The Student dashboard shows enrolled courses, per-course progress and a learning-streak counter.
- **FR-S10:** The recommendation widget suggests courses/topics based on quiz performance.

## Data sources

The frontend calls the existing public Express API only:

| Dashboard data | Express endpoint | Source behaviour |
|---|---|---|
| Signed-in learner name | `/auth/me` session state | Server-issued authenticated user |
| Enrollments and progress | `GET /enrollments/me` | Tenant/user-scoped enrollments and server-calculated lecture progress |
| Learning streak | `GET /users/me/streak` | Server-calculated current/longest streak; UTC dates |
| Recommendations | `GET /recommendations/me` | Suggestions from fully reviewed quiz attempts; approved, free, not-yet-enrolled courses in the same category |

No browser-supplied user ID, tenant ID or role is used to select account data. The existing Axios client attaches the in-memory access token and sends the HttpOnly refresh cookie where needed.

## UI behaviour

- Replaced the fixed sample learner name with the authenticated user's first name.
- Replaced local enrollment fixtures and local quiz scoring with the authenticated Student API responses.
- Progress and lesson totals use the server-returned enrollment records.
- Added loading, empty, retry and unavailable states.
- Removed fixed sample task reminders and states that the Student assessment feeds are not yet connected.
- The AI Tutor card remains explicitly marked as a preview; live AI calls are not enabled.
- Course cards are read-only for this slice because the existing course-player and My Courses screens are still mock-backed. They must be integrated before adding course-specific navigation from these cards.
- Study time and weekly goals remain unavailable because no corresponding Student API fields are supplied by the current contract.

## Files

- `frontend/src/services/api/studentDashboardApi.ts` — typed API models and request functions.
- `frontend/src/features/student/studentDashboardModel.ts` — pure progress aggregation and formatting helpers.
- `frontend/src/features/student/StudentDashboardPage.tsx` — connected dashboard UI.
- `frontend/tests/student-dashboard-model.test.mjs` — focused model tests.

No backend code, database schema, Drizzle migration, environment secret or provider configuration was changed.

## Verification evidence

- Focused dashboard model tests: **5 passed, 0 failed**.
- TypeScript/TSX parser check: all three changed TypeScript files parsed without syntax diagnostics.
- Endpoint path check: all three Express routes were confirmed in the source tree.
- Full frontend typecheck/lint/build were not executed in this working container: its Node runtime is 22.16.0 while the project requires Node 24, and `npm ci` did not complete. These checks must be run on the owner's Node 24 environment after applying the patch.

## Remaining P4-2 work

- Connect public catalog and course details to Express.
- Connect Student My Courses, course-player progress/resume, notes and bookmarks.
- Connect Student assignment and quiz workflows where the existing API contracts support them.
- Keep real uploads disabled under GAP-12.
