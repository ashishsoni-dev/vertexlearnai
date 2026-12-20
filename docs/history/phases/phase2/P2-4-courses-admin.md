# P2-4 — Courses and Admin

## Implemented endpoints

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| GET | `/api/v1/courses` | Browse approved courses with search, category, difficulty, minimum average rating or unrated filter, pagination and sorting | Public |
| GET | `/api/v1/courses/:id` | Read an approved course with ordered modules, lecture metadata and aggregate student rating | Public |
| GET | `/api/v1/courses/:id/rating/me` | Read the signed-in enrolled Student's current rating, if one exists | Enrolled Student |
| POST | `/api/v1/courses` | Create a course in the pending state | Instructor |
| GET | `/api/v1/instructor/courses` | List the signed-in instructor's courses; Admin can list all tenant courses | Instructor/Admin |
| GET | `/api/v1/instructor/courses/:id` | Read a managed course, including private instructor details | Owner/Admin |
| PUT | `/api/v1/courses/:id` | Update course text, category, difficulty and price | Owner/Admin |
| POST | `/api/v1/courses/:id/modules` | Add a module | Owner/Admin |
| PATCH | `/api/v1/modules/:id` | Update module title or description | Owner/Admin |
| PUT | `/api/v1/courses/:id/modules/order` | Replace module order | Owner/Admin |
| POST | `/api/v1/modules/:id/lectures` | Add lecture metadata and transcript | Owner/Admin |
| PATCH | `/api/v1/lectures/:id` | Update lecture metadata and transcript | Owner/Admin |
| PUT | `/api/v1/modules/:id/lectures/order` | Replace lecture order | Owner/Admin |
| GET | `/api/v1/admin/courses/pending` | List courses waiting for review | Admin |
| PUT | `/api/v1/courses/:id/rating` | Create or update the signed-in enrolled Student's 1–5 star rating | Enrolled Student |
| POST | `/api/v1/courses/:id/approve` | Approve or reject a pending course | Admin |
| GET | `/api/v1/admin/users` | Search and filter tenant users | Admin |
| PUT | `/api/v1/admin/users/:id/role` | Assign or revoke Student, Instructor or Admin role | Admin |
| PUT | `/api/v1/admin/users/:id/suspend` | Suspend or reactivate an account | Admin |

The request and response contracts are maintained in `docs/api-spec.yaml`.

## Course rules

- Public catalogue and detail requests return approved courses from the default tenant only.
- New instructor courses start as `pending`.
- An instructor can manage only courses they own in the authenticated tenant.
- Editing an approved or rejected course, module, or lecture returns the course to `pending` for another review.
- Admin course review locks the course row and updates course status, review history and audit history in one database transaction.
- Module and lecture order indexes must be unique within their parent. Reordering must include every child exactly once.
- Public course responses do not expose lecture transcripts or private object-storage keys.
- Public catalog and approved course detail responses expose the average student star rating rounded to one decimal place and the number of ratings. Unrated courses return `rating: null` and `rating_count: 0`.
- The catalog accepts either `min_rating` (1–5 in half-star increments) or `unrated=true`; those filters cannot be combined. The existing catalogue thresholds (4.5+, 4.0+ and 3.0+) map to `min_rating=4.5`, `4.0` and `3.0`.
- Course catalogue and detail cache entries are versioned per tenant. Successful authoring and approval changes invalidate the tenant's cached catalogue data. PostgreSQL remains the source of truth if Redis is unavailable.

## Course rating rules

- Only enrolled Student accounts can submit a rating for an approved course. Instructors and Admins cannot rate courses, and an instructor cannot rate a course they own.
- Each Student has at most one current 1–5 whole-star rating per course. Repeating `PUT /courses/:id/rating` updates the existing record rather than creating another.
- The average rating is calculated from stored student ratings and rounded to one decimal place; `rating_count` is the number of submitted ratings. No seed or synthetic ratings are created.
- Text reviews, public comments, reactions and review moderation are not included.
- The database ties each rating to the Student's enrollment with a composite foreign key and enforces the 1–5 range and one-rating-per-student/course uniqueness.

## Admin user rules

- All user queries and changes are restricted to the Admin's authenticated tenant.
- Role changes are read from PostgreSQL on the next authenticated request.
- A user must retain at least one role.
- The final active Admin role cannot be revoked, and the final active Admin account cannot be suspended.
- Suspending a user disables the account and revokes all active refresh sessions.
- Role changes and suspension/reactivation actions create audit records.
- Destructive account deletion is not exposed because the account deletion and retention policy has not been approved.

## Deliberate limitations

- Thumbnail, video and document uploads are not implemented. GAP-12 requires approved file types, size limits and retention rules before upload endpoints can be enabled. This checkpoint stores course/lecture metadata only.
- Paid-course checkout and payment verification are not implemented. A course price can be recorded, but no payment is collected or simulated (GAP-02).
- Text reviews are not included. GAP-05 uses enrolled-student 1–5 star ratings and computed course averages; frontend collection and catalogue wiring remain Phase 4.
- Course/module/lecture deletion is not part of this checkpoint. The approved P2-4 handover scope is create, update and reorder.
- Frontend integration is deferred to Phase 4; this checkpoint adds backend APIs only.

## Database and cache

The original course authoring/Admin workflow uses the existing `courses`, `modules`, `lectures`, `course_approvals`, `users`, `roles`, `user_roles` and `audit_logs` tables. The GAP-05 extension adds migration `0003_course_ratings` and the `course_ratings` table, with one row per tenant/course/student, enrollment-bound foreign-key integrity, a 1–5 range check and a unique student/course constraint. Catalogue cache entries are invalidated after a rating change. Redis remains an optional catalogue cache; the API falls back to PostgreSQL when Redis is unavailable.

## Verification

Run from `backend/` after starting Docker services and confirming the existing P2-2 migration and seed are present:

```cmd
npm run typecheck
npm run lint
npm test
npm run build
npm run test:db
npm audit
```

The database integration suite covers instructor ownership, public visibility before and after approval, module/lecture creation and ordering, duplicate order conflicts, approval and audit records, cache invalidation, Admin user listing, role changes, suspension, tenant boundaries and protection of the final active Admin. GAP-05 adds API coverage for enrolled-student rating eligibility, update-in-place behaviour, aggregate calculation, unrated/minimum-rating filters and rating cache invalidation, plus database checks for enrollment FK, uniqueness and the 1–5 range.


## GAP-05 owner verification — 22 November 2026

The owner applied the GAP-05 patch and the corrected catalogue-query patch in the configured local development project. Verification evidence:

| Command/check | Result |
|---|---|
| Docker Compose services | PostgreSQL, Redis and Mailpit reported running |
| `npm run db:check` before and after migration | Passed; Drizzle reported “Everything's fine” |
| `npm run db:migrate` | Completed successfully; migration `0003_course_ratings` applied |
| `npm run db:seed` | Passed; default tenant and role reference data ready |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm test` | 23 passed, 0 failed |
| `npm run build` | Passed |
| `npm run test:db` | 20 passed, 0 failed |
| `npm audit` | 0 vulnerabilities |

The passing database suite includes `course ratings require enrolled students, update one rating, aggregate accurately and filter the public catalogue`, `database ties each course rating to an enrollment, enforces a 1–5 range and prevents duplicate student ratings`, and the existing course authoring/public catalogue/approval regression test. The catalogue-query regression introduced during the first patch run was corrected before this passing run.

These results verify the GAP-05 backend on the owner's configured local development database. They do not establish a fresh extraction, clean install or empty-database run of the exact final release ZIP. Frontend rating collection and catalogue wiring remain Phase 4.
