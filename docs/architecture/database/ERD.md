# VertexLearn AI — Core LMS Database ERD

**Checkpoint:** P2-2, P2-8, GAP-04 and GAP-05 — Database, discussions, moderation and course ratings

## Entity relationships

```mermaid
erDiagram
    TENANTS ||--o{ USERS : contains
    TENANTS ||--o{ COURSES : contains
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : grants
    USERS ||--o{ REFRESH_SESSIONS : owns
    USERS ||--o{ COURSES : teaches
    COURSES ||--o{ MODULES : contains
    MODULES ||--o{ LECTURES : contains
    COURSES ||--o{ ENROLLMENTS : receives
    USERS ||--o{ ENROLLMENTS : joins
    ENROLLMENTS ||--o| COURSE_RATINGS : may_submit
    COURSES ||--o{ COURSE_RATINGS : receives
    ENROLLMENTS ||--o{ LECTURE_PROGRESS : tracks
    LECTURES ||--o{ LECTURE_PROGRESS : records
    USERS ||--o{ NOTES : writes
    LECTURES ||--o{ NOTES : has
    USERS ||--o{ BOOKMARKS : saves
    LECTURES ||--o{ BOOKMARKS : has
    COURSES ||--o{ ASSIGNMENTS : includes
    ASSIGNMENTS ||--o{ ASSIGNMENT_SUBMISSIONS : receives
    USERS ||--o{ ASSIGNMENT_SUBMISSIONS : submits
    MODULES ||--o{ QUIZZES : contains
    QUIZZES ||--o{ QUIZ_QUESTIONS : contains
    QUIZ_QUESTIONS ||--o{ QUIZ_OPTIONS : offers
    QUIZZES ||--o{ QUIZ_ATTEMPTS : has
    USERS ||--o{ QUIZ_ATTEMPTS : takes
    QUIZ_ATTEMPTS ||--o{ QUIZ_ANSWERS : stores
    QUIZ_QUESTIONS ||--o{ QUIZ_ANSWERS : answers
    QUIZ_ANSWERS ||--o{ QUIZ_ANSWER_OPTIONS : selects
    QUIZ_OPTIONS ||--o{ QUIZ_ANSWER_OPTIONS : belongs_to
    USERS ||--o{ CERTIFICATES : earns
    COURSES ||--o{ CERTIFICATES : awards
    USERS ||--o{ USER_BADGES : earns
    BADGES ||--o{ USER_BADGES : awards
    USERS ||--|| STREAKS : tracks
    USERS ||--o{ RECOMMENDATIONS : receives
    COURSES ||--o{ RECOMMENDATIONS : suggests
    COURSES ||--o{ ANNOUNCEMENTS : publishes
    USERS ||--o{ ANNOUNCEMENTS : posts
    USERS ||--o{ NOTIFICATIONS : receives
    COURSES ||--o{ DISCUSSION_THREADS : hosts
    USERS ||--o{ DISCUSSION_THREADS : creates
    DISCUSSION_THREADS ||--o{ DISCUSSION_POSTS : contains
    USERS ||--o{ DISCUSSION_POSTS : writes
    DISCUSSION_POSTS ||--o{ DISCUSSION_POSTS : parent_of
    DISCUSSION_POSTS ||--o{ CONTENT_REPORTS : receives
    USERS ||--o{ CONTENT_REPORTS : reports
    USERS ||--o{ CONTENT_REPORTS : reviews
    COURSES ||--o{ COURSE_APPROVALS : records
    USERS ||--o{ COURSE_APPROVALS : reviews
    TENANTS ||--o{ PAYMENTS : contains
    USERS ||--o{ PAYMENTS : makes
    COURSES ||--o{ PAYMENTS : purchased_for
    USERS ||--o{ AUDIT_LOGS : performs
```

## Tenant isolation

Tenant-owned tables carry `tenant_id`. Composite foreign keys connect a record to its parent using both `tenant_id` and the parent record ID. This prevents a record from one tenant being linked to a user or course belonging to another tenant.

The initial seed creates one tenant with the slug `vertexlearn-ai`. Roles are shared platform definitions; user-role assignments are tenant-scoped.

## Quiz answer integrity

Quiz answers store the quiz, attempt and question together. Composite foreign keys ensure the question belongs to the quiz used by the attempt. Selected options are stored in `quiz_answer_options`, not as an unchecked UUID array. Its foreign keys ensure each selected option belongs to the same question as the answer.

## Included in the current Phase 2 schema

- Identity groundwork: tenants, users, roles, user roles and refresh sessions.
- Course structure and approvals: courses, modules, lectures and course approvals.
- Learning records: enrollments, lecture progress, notes and bookmarks.
- Assessments: assignments, submissions, quizzes, questions, options, attempts, answers and selected answer options.
- Learning outcomes: certificates, badges, user badges, streaks and rule-based recommendations.
- Communication and governance: announcements, notifications, threaded discussion threads/posts, content reports, soft-hide moderation metadata and audit logs.
- Course ratings: one current 1–5 whole-star rating per enrolled Student/course pair, linked to the enrollment and aggregated for the public catalogue.
- Payment records: tenant-scoped PRD payment rows with positive decimal amounts and `success`, `failed` or `refunded` status. Revenue aggregation reads only successful rows.

## Deliberately deferred

- Payments: GAP-02 is approved. The record table and successful-only aggregation are implemented, but no checkout, payment processing, subscriptions, payouts, payment-write API or seeded transaction is provided. The table cannot itself verify provider authenticity; any future separately approved provider integration must verify a transaction before inserting it. Paid-course enrollment remains blocked. Revenue stays unavailable when no genuine successful rows exist; dashboard display remains gated by GAP-09.
- Written reviews: not included under GAP-05. The approved minimal rating model stores only an enrolled Student's current whole-star value and timestamps; no public text review or comment system exists.
- AI Tutor, RAG, study plans, flashcards, document chunks and vector extension: Phase 3.
- Upload policy and file-asset lifecycle: GAP-12 remains open. P2-2 stores private object keys only where core records need a file reference; it does not create upload endpoints or public object URLs.

The schema is the source of truth. Drizzle Kit generates and applies versioned SQL migrations from these TypeScript definitions.
