# P4-2E — Student Learning Center: account-backed notes and bookmarks

> **Historical checkpoint status:** The status line below records the state when this implementation slice was prepared. It is not the current integrated verification result. For current owner-run test results, limitations and blocked items, use [`../../../testing/ACCEPTANCE-EVIDENCE.md`](../../../testing/ACCEPTANCE-EVIDENCE.md) and [`P4-8-final-closeout-and-handover.md`](P4-8-final-closeout-and-handover.md).

**Phase:** P4 — System Integration & Testing\
**Workstream:** P4-2 — Public and Student Core LMS workflows\
**PRD requirement:** FR-S5\
**Status:** Implemented; local full-project verification pending

## Delivered

- Added a typed frontend service for the existing `GET /notes/me` and `GET /bookmarks/me` endpoints.
- Added typed create calls for `POST /lectures/:id/notes` and `POST /lectures/:id/bookmarks`.
- Learning Center list views now read the authenticated user's records from Express; they no longer read sample notes or bookmarks from Zustand.
- Course and lecture selection comes from the authenticated user's enrollments and the existing public course-detail curriculum response.
- Note and bookmark creation sends the actual lecture UUID and integer timestamp seconds. The UI checks known lecture duration and the backend validates enrollment and timestamp again.
- Bookmark creation handles the backend's idempotent result when the same lecture/timestamp already exists.
- Overview counts use server-provided enrollment progress and real saved-note/bookmark counts.
- Certificate and badge tabs now state that those records are not yet connected; sample credentials or achievements are not shown as earned.

## API limitations preserved

The current Express learning routes expose list and create operations for notes/bookmarks, but no note update, note delete or bookmark delete routes. The Learning Center therefore does not display non-functional edit/delete controls. The Course Player still requires its own integration checkpoint before its local preview actions can become account-backed.

## Security and data handling

- User-specific query keys include the authenticated user ID.
- The browser supplies only the selected enrolled lecture ID, content and timestamp. Express reloads the authenticated Student and independently checks enrollment/lecture access.
- No identity, tenant or role claim is accepted from the browser as authority.
- No migration, provider call, upload, payment or external AI request was added.

## Verification

Five focused model tests pass in the development workspace. Full frontend typecheck, lint and build require the project's complete Node 24 dependency installation and must be confirmed on the project owner's machine.
