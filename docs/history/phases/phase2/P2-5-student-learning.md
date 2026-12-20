# P2-5 — Student Learning

## Implemented endpoints

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| POST | `/api/v1/courses/:id/enroll` | Enroll in an approved free course | Student |
| GET | `/api/v1/enrollments/me` | List own enrollments, computed course progress and lecture resume positions | Student |
| POST | `/api/v1/lectures/:id/progress` | Save a lecture position and/or completion state | Student enrolled in the course |
| GET | `/api/v1/lectures/:id/notes` | List own notes for an enrolled lecture | Student enrolled in the course |
| POST | `/api/v1/lectures/:id/notes` | Create a timestamped lecture note | Student enrolled in the course |
| GET | `/api/v1/notes/me` | List own notes for the Learning Center | Student |
| GET | `/api/v1/lectures/:id/bookmarks` | List own bookmarks for an enrolled lecture | Student enrolled in the course |
| POST | `/api/v1/lectures/:id/bookmarks` | Create a timestamped bookmark | Student enrolled in the course |
| GET | `/api/v1/bookmarks/me` | List own bookmarks for the Learning Center | Student |

## Learning rules

- Only authenticated accounts with the Student role can enroll.
- Enrollment is limited to approved courses in the authenticated tenant.
- Free-course enrollment is supported. The approved GAP-02 decision keeps paid-course enrollment blocked with `PAYMENT_REQUIRED`. Course price is informational metadata only. There is no checkout, payment verification, payment-write API or fabricated payment row. The separate GAP-02 payment-record table does not change enrollment eligibility or accept payment data from this learning API.
- Enrollment is idempotent. A repeated request returns the existing enrollment rather than creating a duplicate.
- The unique database constraint on `(tenant_id, user_id, course_id)` remains the final duplicate-enrollment guard.
- Enrollment listing is restricted to the current user and tenant.
- Course progress is computed from lecture records and completed lecture-progress records. The client cannot submit a course percentage or a course-wide completion value.
- Lecture playback positions are saved per enrolled lecture. A watched position cannot be negative or exceed a known lecture duration.
- The latest watched position is retained for resume. Updating completion without a new watched position preserves the saved position.
- Notes and bookmarks can only be created or listed for lectures in courses where the current Student is enrolled.
- Notes and bookmarks are always filtered by authenticated tenant and user. Learning Center results include course, module and lecture labels.
- Note and bookmark timestamps cannot exceed a known lecture duration. If duration is not known, the non-negative integer rule still applies.
- Duplicate bookmarks at the same timestamp return the existing bookmark.
- The backend never accepts a user ID, tenant ID, enrollment ID or course progress percentage from the student request body.

## Data and migrations

No new table or migration is required. This checkpoint uses the existing `enrollments`, `lecture_progress`, `notes` and `bookmarks` tables. PostgreSQL remains authoritative; Redis is not used for learning state.

## Deliberate limitations

- HLS/video streaming, private object delivery and playback-token issuance are not implemented here. They require the separate video delivery proof and belong to later integration work (GAP-10).
- Paid-course enrollment remains blocked under the approved GAP-02 decision; the payment-record table does not enable checkout or enrollment.
- Offline synchronization is out of scope.
- Note/bookmark editing and deletion are not added because the current PRD/API contract requires creation and retrieval only.
- Course completion certificates, badges, streaks and recommendations are implemented in P2-7. Certificate auto-issuance follows the documented GAP-08 interpretation of FR-S8: all lecture learning units in an approved course must be complete; see `P2-7-learning-outcomes.md`.

## Verification

Run from `backend/` after starting PostgreSQL and seeding the default tenant and roles:

```cmd
npm run typecheck
npm run lint
npm test
npm run build
npm run test:db
npm audit
```

The Student Learning integration test covers role checks, approved/free/paid course rules, idempotent enrollment, tenant and user ownership, saved resume positions, server-computed progress, invalid/oversized positions, timestamp validation, Learning Center retrieval and duplicate bookmark handling.
