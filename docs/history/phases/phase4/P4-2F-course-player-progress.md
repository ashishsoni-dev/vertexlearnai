# P4-2F — Student Course Player and Persistent Learning Progress

> **Historical checkpoint status:** The status line below records the state when this implementation slice was prepared. It is not the current integrated verification result. For current owner-run test results, limitations and blocked items, use [`../../../testing/ACCEPTANCE-EVIDENCE.md`](../../../testing/ACCEPTANCE-EVIDENCE.md) and [`P4-8-final-closeout-and-handover.md`](P4-8-final-closeout-and-handover.md).

**Phase:** 4 — System Integration & Testing\
**Workstream:** P4-2 Student Core LMS workflows\
**Status:** Implementation patch prepared; local owner verification pending

## Connected contracts

- `GET /api/v1/courses/:id` supplies the published course, ordered modules and real lecture UUIDs.
- `GET /api/v1/enrollments/me` supplies the authenticated student's enrollment, server-calculated course progress, per-lecture completion, watched seconds and last-watched timestamps.
- `POST /api/v1/lectures/:id/progress` persists a learner's completion state. The backend verifies the authenticated Student is enrolled in the lecture's course.
- `GET /api/v1/notes/me` and `GET /api/v1/bookmarks/me` supply account-scoped study records.
- `POST /api/v1/lectures/:id/notes` and `POST /api/v1/lectures/:id/bookmarks` persist notes/bookmarks against actual lecture UUIDs.

## Behaviour delivered

- Replaces mock course details, fixture curriculum, simulated timer and local progress state in the Student Course Player.
- Requires an actual enrollment before showing the enrolled lesson workspace. Paid-course access remains blocked under the existing no-payment rule.
- Orders modules and lectures using the server's `order_index` and keys each lecture by its real UUID.
- Displays server-calculated course progress and server-recorded completed lectures.
- Selects an explicit valid lecture deep link first; otherwise resumes to the most recently active unfinished lecture, then the first incomplete lecture.
- Displays any already-saved watch position from the enrollment response, bounded by the known lecture duration.
- Saves explicit lesson completion through the existing backend route and refreshes the shared enrollment query.
- Loads, creates and displays notes/bookmarks through existing account-scoped API routes.
- Displays only actual lecture descriptions, durations, instructor name and resource counts. Missing values are not replaced with sample content.
- Shows a resource-access notice while GAP-12 remains unresolved.

## Deliberately deferred

The public course-detail response exposes a `has_video` indicator but no playable media URL. No video URL is guessed or constructed. The simulated player timer and fabricated progress are removed. Actual streaming, seek/resume playback, playback-speed control and watch-position writes require the private HLS gateway, token checks, cache/origin isolation and quota proof assigned to P4-5. The page displays this dependency instead of pretending media playback works.

Real file access remains blocked under GAP-12. No object-storage writes, public asset URLs, migrations, new packages, paid services or production provider calls are introduced.

## Verification

Nine focused model tests cover curriculum ordering/IDs, server completion, requested lecture precedence, latest unfinished resume selection, first-incomplete fallback, all-complete fallback, bounded saved positions, server progress normalization and missing duration handling.

Run the complete frontend verification in the project's Node 24 environment:

```cmd
npm run typecheck
npm run lint
npm test
npm run build
```

The last owner-verified frontend suite contained 44 tests. With the nine new tests, the expected total is 53 passing tests, assuming all previous tests remain in the repository.
