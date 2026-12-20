# P4-3D — Admin Workspace Integration

**Phase:** Phase 4 — System Integration & Testing\
**Scope:** Existing Admin workspace only; no backend schema or migration changes.

## Connected backend operations

| Admin function | Existing API contract |
|---|---|
| List/search/filter tenant users | `GET /api/v1/admin/users` |
| Assign or revoke a role | `PUT /api/v1/admin/users/:id/role` |
| Suspend or reactivate an account | `PUT /api/v1/admin/users/:id/suspend` |
| List pending course submissions | `GET /api/v1/admin/courses/pending` |
| Approve or reject a pending course | `POST /api/v1/courses/:id/approve` |
| List course discussion reports | `GET /api/v1/admin/moderation/flagged-posts` |
| Resolve or dismiss a report | `PATCH /api/v1/moderation/reports/:reportId` |

The frontend uses the existing authenticated API client. Tenant scoping, role checks, course/report rules and audit logging remain server-side. Successful mutations invalidate the affected Admin views; course approval also invalidates the public course cache, and report resolution invalidates discussion caches.

## Behaviour and safeguards

- The user directory displays only fields returned by the Admin users API. Search, role/status filters and pagination use the server contract.
- Multiple roles are represented as assignments, not compressed into a single assumed role. The current Admin cannot change their own roles or status from this screen. The UI prevents removal of a user's final role; the backend remains authoritative for final-active-Admin protection.
- Suspension uses the existing endpoint, which disables the account and revokes active refresh sessions. Reactivation does not restore previously revoked sessions.
- Account deletion is not exposed (GAP-14). Admin course creation remains unavailable (GAP-15).
- The course approval view lists pending courses only because the current API does not expose approval history. The review comment is optional and bounded by the existing API schema.
- Moderation records are discussion-post reports. Resolving a report hides the reported post; dismissing a report leaves the post unchanged. No author identity is invented when the API does not return it.
- Course price is shown as numeric metadata without assigning a currency. Paid checkout remains disabled (GAP-02).
- Analytics and revenue figures remain unavailable (GAP-09). The UI does not call the intentionally unavailable analytics endpoint or render sample metrics.
- No new dependencies, database migrations, provider provisioning, paid services or file uploads are introduced.

## Verification evidence

- Ten Admin workspace model tests pass in the patch-building environment.
- 86 frontend tests pass when excluding `vertexlearn-regression.test.mjs`.
- The full local test suite could not be run in the patch-building environment because its frontend `node_modules` is absent; the regression test imports Zustand. Full typecheck, ESLint and Vite build require the project's Node 24 local environment.
