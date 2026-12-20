# P4-1 — Frontend API Foundation and Authentication

> **Historical checkpoint status:** The status line below records the state when this implementation slice was prepared. It is not the current integrated verification result. For current owner-run test results, limitations and blocked items, use [`../../../testing/ACCEPTANCE-EVIDENCE.md`](../../../testing/ACCEPTANCE-EVIDENCE.md) and [`P4-8-final-closeout-and-handover.md`](P4-8-final-closeout-and-handover.md).

**Status:** Implementation checkpoint prepared; complete local verification is pending.\
**Scope:** Phase 4 only. No schema/migration changes and no external provider activation.

## What changed

- Added a shared Axios client for `/api/v1`, with browser credentials enabled and a Vite same-origin `/api` proxy.
- Added a single-flight refresh-cookie flow. The access token is held in a JavaScript module variable only; it is never written to `localStorage` or `sessionStorage`.
- Added application auth state without persistence, a startup refresh followed by `GET /auth/me`, bounded one-time retry after protected-request `401`, and query-cache clearing when a session ends.
- Replaced local demonstration login and registration with the existing Express `/auth/login` and `/auth/register` endpoints.
- Public registration sends only `full_name`, `email` and `password`; the backend assigns the Student role.
- Replaced local demo-role routing with gates that use the server-returned `roles` array. The backend remains the authorization boundary.
- Added account identity and server logout to the workspace top bar.
- Removed the persisted demo role from UI preferences while preserving the theme setting.
- The password-reset page now states that recovery is not connected; no fake reset request is displayed as successful.

## Key files

### Added

- `frontend/.env.example`
- `frontend/src/app/queryClient.ts`
- `frontend/src/services/api/accessToken.ts`
- `frontend/src/services/api/authApi.ts`
- `frontend/src/store/useAuthStore.ts`
- `frontend/src/routes/AuthRoleGate.tsx`
- `frontend/tests/auth-memory-token.test.mjs`
- `docs/phase4/P4-1-auth-foundation.md`

### Updated

- `README.md`
- `frontend/vite.config.ts`
- `frontend/src/app/providers.tsx`
- `frontend/src/services/api/client.ts`
- `frontend/src/App.tsx`
- `frontend/src/features/auth/AuthPages.tsx`
- `frontend/src/routes/AppRouter.tsx`
- `frontend/src/store/useUIStore.ts`
- `frontend/src/types/index.ts`
- `frontend/src/layouts/WorkspaceLayout.tsx`
- `frontend/src/components/layout/WorkspaceTopbar.tsx`
- `frontend/src/components/layout/WorkspaceSidebar.tsx`
- `frontend/src/components/layout/GlobalSearch.tsx`
- `frontend/src/store/useNotificationStore.ts`
- `frontend/src/features/shared/NotificationCenterPage.tsx`
- `frontend/src/styles/global.css`

### Removed

- `frontend/src/routes/RolePreviewGate.tsx`
- `frontend/src/components/shared/DemoRoleSwitcher.tsx`

## Local setup

1. Copy `frontend/.env.example` to `frontend/.env.local`.
2. Keep `VITE_API_BASE_URL=/api/v1` and `VITE_API_PROXY_TARGET=http://127.0.0.1:4000` for the default local topology.
3. In `backend/.env`, retain the exact frontend origin in `CORS_ORIGINS`. The supplied example uses `http://localhost:5173`; open Vite at that exact origin.
4. Start the existing local PostgreSQL and Redis services, then start the backend from `backend/` with `npm run dev`.
5. Install/start the frontend from `frontend/` with `npm ci` and `npm run dev`.

Do not modify CORS to `*`. Do not copy secrets into the frontend environment. Do not run migrations for this checkpoint.

## Verification performed in the preparation environment

- `node --experimental-strip-types --test tests/auth-memory-token.test.mjs` — passed (1 test).
- `npm test` — the new test passed, but the existing regression test could not load `zustand` because frontend dependencies are not installed in this environment.
- `tsc -p tsconfig.app.json --pretty false` — blocked because frontend packages/type declarations are absent; the current container has Node 22.16 rather than the repository-required Node 24.x.
- Relative imports in the changed TypeScript/TSX files were checked; no missing relative imports were found.
- Static security checks confirmed there is no `localStorage`/`sessionStorage` use in the auth API layer and only the theme is persisted in the UI store.

These checks do not establish that P4-1 is fully verified. Before advancing, rerun typecheck, lint and the full frontend suite under Node 24.x with `npm ci`, then exercise login, Student-only registration, refresh/reload, logout, invalid credentials, revoked/expired refresh cookies, suspended users, role changes and unauthorized workspace access against the local backend.

## Not implemented in P4-1

- Connecting catalog, dashboards, learning, Instructor or Admin feature data to APIs.
- Express-to-FastAPI AI proxy routes or AI UI integration.
- Real file uploads, object storage writes, HLS delivery or external email/Gmail.
- New database migrations.
- Deployment or Phase 5 work.
