# P2-7 — Learning Outcomes

## Purpose

Implement the Phase 2 learning-outcome features using the existing PostgreSQL tables: completion certificates, the three PRD milestone badges, server-calculated learning streaks, and deterministic quiz-performance recommendations.

## API routes

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/certificates/me` | Authenticated student | List the student's issued certificates and report certificate issuance as enabled |
| GET | `/api/v1/certificates/:id/download` | Certificate owner | Generate and download the certificate PDF |
| GET | `/api/v1/users/me/badges` | Authenticated student | List earned milestone badges |
| GET | `/api/v1/users/me/streak` | Authenticated student | Return current and longest learning streaks |
| GET | `/api/v1/recommendations/me` | Authenticated student | Refresh and return deterministic recommendations based on reviewed quiz results |

All routes use the authenticated tenant and user identity. A student cannot provide a different user ID or tenant ID in the request.

## Badge milestones

The seed process creates these three tenant-scoped badge definitions:

- **First Course Completed** — awarded when the learner receives their first automatically issued completion certificate.
- **7-Day Learning Streak** — awarded after meaningful activity on seven consecutive UTC calendar dates.
- **Perfect Quiz Score** — awarded when a quiz attempt is fully reviewed and the earned score equals all available question points.

Badge awards are idempotent. The unique user/badge key prevents duplicate awards.

## Learning activity and streak rules

The server records a learning day when an authenticated learner:

- Saves lecture progress with positive watched seconds or marks the lecture complete.
- Creates a lecture note.
- Creates a new bookmark (an existing duplicate bookmark does not count as a new action).
- Submits a quiz attempt.

Each learner can earn at most one streak increment per UTC calendar day. Activity on the next consecutive UTC date increments the current streak; a later date after a gap starts a new streak at one. Older out-of-order activity events do not move the latest activity date backwards. The longest streak is retained. When the last activity date is older than yesterday, the returned current streak is zero. The database stores UTC dates; the API returns `timezone: "UTC"`.

The current P2 learning-progress API stores a learner-supplied `completed` flag. Therefore, it is a persisted progress signal, not independent proof that the lecture video was watched end-to-end. Do not interpret it as tamper-proof playback evidence.

## Recommendation rule

Recommendations use **fully reviewed** quiz attempts only. For each course, the service pools the points earned and possible points across all fully reviewed attempts:

`course average = total earned points / total possible points × 100`

The course with the lowest pooled average is the learner's weakest quiz-performance course. The service then selects up to three courses that are:

- Approved and free.
- In the same category as the weakest course.
- Not already enrolled by the learner.
- Not the weakest course itself.

Candidates are ordered by title and course ID for deterministic results. The recommendation score is `100 - weakest course average` (bounded from 0 to 100). The reason reports the source course and its pooled average. If the learner has no fully reviewed quiz attempts, or the weakest course has no category, the response contains no recommendations. No Gemini, vector search, or AI inference is used in P2.

The endpoint refreshes the persisted recommendation rows from current quiz performance on each request. A transaction-scoped PostgreSQL advisory lock prevents two simultaneous requests for the same tenant/user from interleaving their refresh operations.

## Certificate issuance and GAP-08

**Automatic certificate issuance is enabled.** PRD FR-S8 requires a downloadable PDF certificate when the learner reaches 100% module completion. The PRD certificate record is keyed by learner and course, and its background-job section calls for certificate generation on course completion. The implementation therefore issues one certificate per learner/course when the approved course has at least one module, at least one lecture, and every lecture is marked complete in the learner's persisted progress records.

Empty modules do not add a lecture learning unit and do not reduce the lecture-based completion percentage. A course with no lectures cannot reach a meaningful 100% completion state and does not issue a certificate. The tenant/user/course unique constraint makes issuance idempotent; repeated completion events return the same certificate. The certificate UUID is also its verification identifier.

The progress API currently persists the Student-submitted `completed` flag. This is the available Phase 2 progress signal, not independent proof that video playback occurred end-to-end. Phase 4 must reconcile progress updates with the real player/video integration. Do not describe the present flag as playback-attested.

The PRD's phrase “100% module completion” does not provide a mathematical definition of a module's completion denominator. The current implementation uses the existing lecture-progress data model and requires all actual lectures in the approved course to be completed. This is recorded as the minimum course-level interpretation needed by the PRD's per-course certificate schema.

The PDF is generated on demand with `pdf-lib` from the stored certificate record. This phase does not upload or persist PDF files in object storage. The PDF uses the learner's current profile name and the course's current title; a later profile/course rename will therefore be reflected if the PDF is downloaded again. The built-in PDF fonts are limited to basic Latin characters; unsupported glyphs are replaced with spaces.

## Database and deployment notes

- No schema changes or migration are required; P2-2 already created `certificates`, `badges`, `user_badges`, `streaks`, and `recommendations`.
- Run `npm run db:seed` once after applying the patch to add the three badge definitions to the existing default tenant. The seed is safe to run repeatedly.
- `pdf-lib` is added as an exact dependency (`1.17.1`). Run `npm install --save-exact pdf-lib@1.17.1` from `backend/` to install it and update the local lockfile. Do not run `npm ci` before updating the lockfile.
- Certificate and recommendations endpoints use `Cache-Control: private, no-store`.
- Certificate access is owner-only; private object storage and a public verification web page remain outside this checkpoint.
