# P2-8 — Community and Communication

## Checkpoint status

This checkpoint implements persistent announcements, notifications, the PRD-required per-course threaded discussion forum and the approved GAP-04 report-moderation workflow. GAP-03 is implemented and owner-verified. GAP-04 is implemented and owner-verified in the configured local environment (22 November 2026); the 1 December full database suite also included and passed its moderation scenario. Fresh-extraction verification remains part of P2-10.

## Included in this patch

- Per-course discussion threads with an initial post.
- Nested replies through `discussion_posts.parent_post_id`; a composite self-reference prevents replies from pointing to a post in another tenant or thread.
- Paginated thread listings and paginated chronological posts for a thread.
- Tenant, course, enrollment and instructor-ownership checks on every discussion operation.
- Audit events for thread and reply creation.
- Authenticated reporting of discussion posts/replies by enrolled Students and the owning Instructor.
- Instructor moderation queues restricted to their own courses; tenant Admins can review reports across the tenant.
- Resolve/dismiss review actions, reviewer metadata, resolution notes and moderation audit events.
- Resolved posts/replies are soft-hidden; the original content remains stored, ordinary discussion reads return a fixed placeholder, and hidden posts cannot receive new replies. Dismissed reports leave content visible.

- Course-owning Instructor announcement publishing for approved courses; Admins can read announcements but cannot publish them.
- Course announcement listing for enrolled students, the course instructor, and tenant Admins.
- Persistent, tenant-scoped, user-owned notification listing with `all`, `read`, and `unread` filters.
- Per-notification mark-read, mark-all-read, and soft-dismiss operations.
- Notifications created transactionally when an announcement is published, a course is approved/rejected, an assignment is graded for the first time, or a short-answer quiz response is reviewed.
- Course ownership, enrollment, tenant isolation, and per-user notification authorization.
- OpenAPI coverage and database-backed integration tests.

## Database additions

This checkpoint adds `discussion_threads`, `discussion_posts` and `content_reports`. All are tenant-scoped. Composite foreign keys enforce tenant/course/author relationships; a composite self-reference keeps replies in the same thread; and each report references a post in the same tenant and thread. Posts include moderator soft-hide state with actor and timestamp. Reports store reporter, reason, pending/resolved/dismissed status, reviewer, review time and resolution note. Database checks enforce consistent review and hide metadata. The migrations record these additions. The checkpoint also uses the existing `announcements` and `notifications` tables from P2-2. Notification delivery is in-app only; there is no real email delivery or external provider integration in this checkpoint.

The existing notification table stores title, body, read/dismiss state and timestamps. It does not store a typed category, action URL, or source-record pointer. The API therefore returns the persisted information only and does not invent deep links or categories. Frontend-to-backend wiring is part of the later integration phase.

## API routes added

- `GET /api/v1/courses/{courseId}/discussions`
- `POST /api/v1/courses/{courseId}/discussions`
- `GET /api/v1/courses/{courseId}/discussions/{threadId}`
- `POST /api/v1/courses/{courseId}/discussions/{threadId}/posts`
- `POST /api/v1/courses/{courseId}/discussions/{threadId}/posts/{postId}/reports`
- `GET /api/v1/moderation/reports?status=pending|resolved|dismissed&page=1&limit=20` (Instructor-own-course or Admin-tenant scope)
- `GET /api/v1/admin/moderation/flagged-posts` (PRD Admin endpoint)
- `PATCH /api/v1/moderation/reports/{reportId}` (`decision=resolve|dismiss`)
- `POST /api/v1/courses/{courseId}/announcements`
- `GET /api/v1/courses/{courseId}/announcements`
- `GET /api/v1/notifications/me?status=all|read|unread&page=1&limit=20`
- `PATCH /api/v1/notifications/{id}/read`
- `POST /api/v1/notifications/read-all`
- `DELETE /api/v1/notifications/{id}` (soft dismiss)

All communication responses are private and `Cache-Control: no-store`.

## Access rules

- Students must be enrolled in an approved course to read or post in its discussion forum.
- The course instructor may post and report only in their own course. Tenant Admins may read course discussions for platform oversight and moderate reports across the tenant, but cannot create threads or replies. Instructor moderation is restricted to that instructor's own courses.
- Replies require a parent post from the same discussion thread; the API validates this and the database composite foreign key enforces it.
- Discussion content is returned as plain text data; clients must render it as text rather than injecting it as HTML. Hidden posts remain in their thread with a fixed placeholder and `is_hidden: true`; the moderation queue retains access to the original post text.
- Only the course-owning Instructor may publish an announcement, matching PRD FR-I6.
- Announcements may only be published for approved courses.
- Students must be enrolled in an approved course to read its announcements.
- The course owner and tenant Admin may read course announcements without student enrollment.
- Notifications are always queried and changed using the authenticated user's tenant and user ID. Cross-user notification IDs return not found.
- An announcement and its enrolled-student notifications are committed in one database transaction.
- Course review, first-time assignment grading, and quiz-answer review notifications share the transaction with the source state change. Regrading an already graded submission does not generate another first-grade notification; a quiz answer cannot be reviewed twice.

## Approved gap interpretations

### GAP-03 — Threaded discussion model

Approved and implemented. The forum uses `discussion_threads` and `discussion_posts`; `parent_post_id` supports nested replies and a composite self-reference enforces same-thread parentage. The first post is created transactionally with its thread.

### GAP-04 — Report moderation model

**APPROVED / IMPLEMENTED / OWNER-VERIFIED (22 November 2026; included in 1 December full-suite verification).** The owner approved this interpretation on 22 November 2026: authenticated Students enrolled in the approved course and the owning Instructor may report a visible post/reply; an Instructor sees and moderates reports only for their own courses; a tenant Admin sees and moderates reports across the tenant. Reports move from `pending` to `resolved` or `dismissed` once. Resolving soft-hides the reported post/reply and preserves its database row; dismissing leaves the content visible. The report records the target post, reporter, free-text reason, status, reviewer, reviewed time and optional resolution note. No appeals, automated account actions, public review system or other moderation features are added.

## Email delivery

No real Gmail or external email delivery is enabled. The current P2 implementation persists in-app notification records only. Mailpit/queued email processing remains outside this patch and must be implemented without sending real provider mail during Phase 2.

## Verification

The patch includes API-level integration coverage for enrollment, instructor ownership, nested replies, cross-thread parent rejection, Student and owning-Instructor report submission, cross-instructor denial, instructor course scope, Admin tenant scope, resolve/dismiss outcomes, soft-hidden read behaviour, duplicate review prevention, audit events and cleanup. Database tests cover report-to-post same-thread constraints and the report review-state check. Owner-run checks are still required against the local database after applying migration `0002_reported_content_moderation`.

### Owner verification — 22 November 2026

The owner applied the `0001_threaded_discussions` migration to the configured local development database and supplied these results:

- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm test`: 23 passed, 0 failed.
- `npm run build`: passed.
- `npm run db:check`: passed before and after migration.
- `npm run db:migrate`: completed successfully; the command chain continued to seeding and subsequent checks.
- `npm run db:seed`: passed; default tenant and role reference data were ready.
- `npm run test:db`: 16 passed, 0 failed. This includes the threaded-discussion API permission/ownership test and the database same-thread/tenant-boundary constraint test.
- `npm audit`: 0 vulnerabilities.

These results verify GAP-03 in the owner's configured local development environment. They predate GAP-04 and do not verify migration `0002_reported_content_moderation` or the new moderation tests. They do **not** replace the separate empty-database/fresh-extraction verification required for P2-10.

Run from `backend/`:

```cmd
npm run typecheck
npm run lint
npm test
npm run build
npm run test:db
npm audit
```

Run `npm run db:migrate` before `npm run test:db` on an existing database. No new runtime dependency is introduced. The PRD assigns announcement posting to Instructors (FR-I6); Admin announcement publishing was removed as an unsupported permission extension. Admins retain read access for platform oversight.
