# P2-6 — Assessments

**Status:** The pre-remediation assessment implementation passed owner-run verification. This patch tightens role permissions; owner re-verification is required before marking the corrected checkpoint complete.\
**Schema:** Uses the P2-2 v1.4 assessment schema and the existing applied migration. No new migration or dependency is introduced.

## Scope delivered

### Assignments

- Only the course-owning Instructor can create an assignment, matching PRD Section 8.4. Admin assignment creation is not exposed.
- Students can list assignments for their enrolled courses and view assignment details and their latest submission result.
- The course-owning Instructor can list and grade submissions. A tenant Admin can also list and grade assignment submissions because the PRD role matrix (Section 11) explicitly grants Admin assignment grading, although Section 8.4 lists the grading endpoint as Instructor-only. This is documented as an internal PRD inconsistency; the explicit role-matrix permission is retained.
- The assignment submission route is present but intentionally returns `409 UPLOAD_POLICY_NOT_APPROVED`. The project's GAP-12 decision has not approved file extensions, maximum size, storage controls or retention. The endpoint does not accept file metadata or a client-provided object key.
- Assignment late-submission and resubmission rules remain unresolved. They are not inferred while upload is disabled.

### Quizzes

- Only the course-owning Instructor can create manual quizzes with MCQ, multi-select and short-answer questions.
- A manual quiz must contain at least one question. MCQs need at least two options and exactly one correct option. Multi-select questions need at least two options and one or more correct options. Short-answer questions cannot contain options.
- Students can view published quizzes for courses in which they are enrolled. Student responses never contain the correct-option flags.
- Students can start an attempt and submit answers once. The attempt row is locked during submission; answers and score are saved in one database transaction.
- MCQ and multi-select scoring is all-or-nothing. Multi-select answers must match the complete correct-option set; partial credit is not implemented because the PRD does not define a partial-credit formula. Quiz totals are capped at 999.99 points, and score inputs use two-decimal precision.
- A non-empty short answer is stored as pending review. An unanswered short answer receives zero points. Only the course-owning Instructor can inspect pending answers and award up to the question's maximum points. The PRD requires short-answer support and objective auto-grading, but does not define short-answer grading or grant Admin quiz-review permission. Instructor review is the conservative implementation workflow; it is not represented as an explicit PRD rule.
- An attempt becomes `reviewed` when all short answers have been reviewed. The stored score is the awarded point total, not a percentage.

## API routes

| Method | Route | Access |
|---|---|---|
| POST | `/assignments` | Course-owning Instructor |
| GET | `/assignments/me` | Student |
| GET | `/courses/:courseId/assignments` | Enrolled Student, course Instructor, or Admin |
| GET | `/assignments/:id` | Enrolled Student, course Instructor, or Admin |
| POST | `/assignments/:id/submit` | Student; returns upload-policy conflict until GAP-12 approval |
| GET | `/assignments/:id/submissions` | Course Instructor/Admin |
| PUT | `/submissions/:id/grade` | Course Instructor/Admin |
| POST | `/quizzes` | Course-owning Instructor (manual quiz) |
| GET | `/courses/:courseId/quizzes` | Enrolled Student, course Instructor, or Admin |
| GET | `/quizzes/me/attempts` | Student |
| GET | `/quizzes/:id` | Enrolled Student, course Instructor, or Admin |
| POST | `/quizzes/:id/attempt` | Enrolled Student; published quiz only |
| GET | `/quizzes/:id/reviews` | Course-owning Instructor |
| GET | `/attempts/:id` | Attempt-owning Student or course-owning Instructor |
| POST | `/attempts/:id/submit` | Attempt-owning Student |
| PUT | `/quiz-answers/:id/review` | Course-owning Instructor |

## Database and security notes

- Replaces `backend/src/db/schema/assessments.ts` with the P2-2 v1.4 schema so Drizzle's TypeScript model matches the migration that is already applied. It includes `quiz_id` in `quiz_answers` and the `quiz_answer_options` relation table.
- All assessment reads and writes include `tenant_id` filters.
- Students must be enrolled in the course. Instructors must own the course. Admins retain the PRD role-matrix permission to grade assignments, but cannot create manual assignments/quizzes or grade quiz short answers through these routes.
- Student and Admin quiz-detail responses omit `is_correct`. Admins can inspect published quiz content but cannot retrieve manual answer keys or unpublished drafts. Only the course-owning Instructor can retrieve manual answer keys and draft quizzes. The separate PRD permission for Admin AI-quiz approval belongs to the later AI workflow and needs its own access path.
- No object key, private URL or raw storage location is exposed in assignment responses.
- No file storage provider is activated and no paid service is used.

## Verification commands

Run from `backend/` in CMD:

```cmd
npm run typecheck
npm run lint
npm test
npm run build
npm run test:db
npm audit
```

The database integration scenario is `tests/integration/assessments.test.ts`. It checks Instructor-only assignment/manual-quiz creation (including Admin denial), Admin assignment grading (per the PRD role matrix), Instructor-only short-answer review, denial of Admin attempt/review access, disabled file upload, student answer-key hiding, enrollment and attempt ownership, cross-question option rejection, objective scoring, pending short-answer review, score finalization, and duplicate-submission protection.

## Owner verification (22 November 2026)

The owner's clean backend verification completed successfully. The database integration suite passed with 14 tests, 14 passed and 0 failed, including the assessment scenario described above. The same full suite was also run against the separate fresh verification database after applying the committed migration and seeding it twice. `npm run typecheck`, `npm run lint`, `npm test` (23/23), `npm run build` and `npm audit` (0 vulnerabilities) also passed in the owner environment.

## PRD permission alignment correction

The previous implementation allowed Admins to create assignments/manual quizzes, inspect and grade quiz short answers, and inspect individual quiz attempts. Those permissions are not granted by the PRD's API table or role matrix. The current patch removes those extensions and keeps manual quiz creation, short-answer review and attempt inspection with the course Instructor (or attempt owner Student where applicable). Admin assignment grading remains enabled because the PRD role matrix explicitly says Admin = Yes for grading assignments; the conflicting Section 8.4 endpoint row is recorded in `PRD_ALIGNMENT_AUDIT_v1.0.md`.
