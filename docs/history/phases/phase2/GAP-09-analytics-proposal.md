# GAP-09 — Analytics definition proposal

**Status:** Proposed only. No analytics formula is enabled by this document. Admin overview and Instructor course analytics remain `503 ANALYTICS_DEFINITION_PENDING` until the project owner approves the definitions and any PRD-owner clarification that is necessary.

## PRD metrics requiring definitions

- Admin: DAU, enrollments, course completion rate and revenue (FR-AD3).
- Instructor: per-lecture drop-off, average quiz score and time-on-task (FR-I5).

The PRD names these metrics but does not define formulas, reporting window, timezone, denominator, cohort rules, attempt selection or currency. The existing payment entity has amount and status but no currency.

## Minimum implementation proposal (not a PRD requirement)

| Metric | Proposed calculation | Constraints / open detail |
|---|---|---|
| DAU | Count distinct users with at least one qualifying authenticated action on a UTC calendar day. Qualifying events: enrollment, lecture progress, note/bookmark, assignment submission/grading, quiz submission/review, discussion post/report resolution, announcement, course approval, role/account administration. Login-only and passive page views do not count. | Current `audit_logs` is not a complete activity ledger for every listed event. Add a tenant-scoped append-only activity event record after approval; do not infer DAU from the users table or session refreshes. |
| Enrollments | Count enrollment records created during the selected reporting window. Also show current enrollment stock as a separate all-time snapshot, not as the period count. | The PRD label does not state whether it means additions or current stock. Existing enrollment rows do not have cancellation/deactivation history. |
| Course completion rate | Current snapshot: completed learner-course enrollments divided by all learner-course enrollments for approved courses. A completion requires all lecture learning units in that course to be marked complete; zero-lecture courses are excluded from the denominator. | The PRD does not define the cohort or completion denominator. The proposed metric is a current cumulative snapshot, not a historical period cohort, because completion timestamps/history are not currently persisted. |
| Per-lecture drop-off | For each lecture, among enrolled learners with a progress row and `watched_seconds > 0`, count those whose progress is not complete; show numerator, denominator and percentage. | This is an incomplete-after-starting proxy, not actual player-session abandonment. The PRD does not define whether drop-off means no next lecture, incomplete watch, or playback exit. |
| Average quiz score | Arithmetic mean of each submitted and fully reviewed attempt's percentage: awarded points divided by maximum question points × 100. Each retake is a separate attempt; in-progress and attempts with pending short answers are excluded. | The PRD does not specify latest/best/all attempts. The proposal uses all fully reviewed attempts and displays attempt count. Confirm whether course-level or learner-level weighting is expected. |
| Time-on-task | Sum incremental lecture-watch seconds recorded during the reporting window from progress events. Exclude time without new playback progress. | Current `lecture_progress.watched_seconds` stores a cumulative value and cannot reliably reconstruct watched time within a past window. Add an append-only progress-event/delta record after approval. Do not sum cumulative snapshots for a period or claim that it measures reading, assignment effort or AI chat. |
| Revenue | Sum genuine successful payment amounts for the tenant and selected window, grouped by currency. Never combine unlike currencies. | The current PRD payments entity and GAP-02 table have no currency field. Add a currency field and require a verified source before display. No payment processor/write API is in scope; no genuine successful rows are seeded. Return unavailable, not ₹0, when there is no auditable data. |

## Proposed reporting defaults (not yet approved)

- Default reporting window: previous 30 complete calendar days, excluding the current partial day.
- Date boundary: UTC, until the company specifies a business timezone.
- Period comparisons: same-length immediately preceding window.
- Current enrollment and course-completion rates are labelled as current snapshots; they are not falsely presented as historical period metrics.
- Empty data: `unavailable`/null rather than a fabricated numeric zero, except a count with verified zero qualifying rows.
- Admin metrics are tenant-wide; Instructor metrics are restricted to their owned courses.
- Every displayed rate includes the selected window or snapshot label, timezone, numerator/denominator where applicable, and provenance/limitations.

## Decisions needed before implementation

1. Approve or edit the metric formulas, especially DAU qualifying events, enrollment additions vs stock, completion denominator, drop-off proxy, quiz retake weighting and time-on-task event instrumentation.
2. Approve a reporting window and timezone (the suggested defaults above are only proposals).
3. Define payment currency and the source of verifiable successful transactions before revenue can be shown.

Until these decisions are approved, keep analytics routes returning 503. Do not create synthetic activity, payment rows or dashboard fixtures that look like production values. No analytics event schema or runtime metric is enabled by this proposal.
