# P2-3 — Authentication and RBAC

## Implemented endpoints

| Method | Endpoint | Purpose | Authentication |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Create a Student account in the default tenant | Public |
| POST | `/api/v1/auth/login` | Verify credentials and create a session | Public |
| POST | `/api/v1/auth/refresh` | Rotate a refresh session | HttpOnly refresh cookie |
| POST | `/api/v1/auth/logout` | Revoke the current refresh session | HttpOnly refresh cookie |
| GET | `/api/v1/auth/me` | Return the authenticated user and roles | Bearer access token |

## Security behaviour

- Passwords are hashed with bcryptjs using 12 rounds.
- Passwords longer than 72 UTF-8 bytes are rejected.
- Access JWTs use HS256, a configured secret, issuer/audience claims and a short expiry (15 minutes by default).
- Refresh tokens are random opaque values. PostgreSQL stores only SHA-256 hashes.
- Refresh tokens rotate on every refresh. Reuse of a rotated token revokes all still-active sessions in that token family.
- Refresh cookies are HttpOnly and scoped to `/api/v1/auth`. They use SameSite=Lax locally and SameSite=None; Secure in production for the separate Pages/API sites.
- Registration, login, refresh and logout validate a supplied Origin against the exact CORS allowlist.
- Public registration always assigns the Student role. `role`, `tenant_id` and other unknown request fields are rejected.
- The default tenant is selected by `DEFAULT_TENANT_SLUG`; tenant IDs are never accepted from the public request.
- Each authenticated request verifies the JWT, active refresh session, active account, active tenant and current database roles.
- Ownership middleware checks course ownership and enrollment access within the authenticated tenant.
- Role changes become effective on the next request because roles are loaded from PostgreSQL rather than trusted from token claims.
- Auth routes are limited to 10 attempts per IP per minute in the current single-process setup.
- User registration creates a non-secret audit event.

## Environment

`JWT_ACCESS_SECRET` is required and must be generated locally. Never commit `.env` or reuse a source-controlled secret. `ACCESS_TOKEN_TTL_MINUTES`, `REFRESH_TOKEN_TTL_DAYS` and `DEFAULT_TENANT_SLUG` have safe defaults.

## Admin bootstrap

`npm run db:seed:admin` is an optional development-only command for creating the first Admin in the default tenant. It requires `ADMIN_BOOTSTRAP_NAME`, `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` in the local `.env`. It never promotes an existing account or creates a second bootstrap Admin. Re-running it for the same already-initialized Admin is safe. The tenant row is locked while the command checks and creates the account. Remove the bootstrap values after the first successful run. It does not run in production.

## Browser integration contract for Phase 4

- Read `access_token` from the authentication JSON response and keep it in application memory only.
- Send it as `Authorization: Bearer <access_token>` on protected requests.
- Set `credentials: 'include'` with Fetch or `withCredentials: true` with Axios for refresh and logout.
- JavaScript cannot read the HttpOnly refresh cookie; this is intentional.
- Call `/auth/refresh` when the access token expires, then replace the in-memory access token.
- On refresh failure, clear the in-memory access token and return the user to login.
- Do not persist access or refresh tokens in localStorage or sessionStorage.

## Verification plan

Unit tests cover password hashing, token format, request validation and role middleware. Integration tests verify the 10-per-minute authentication limit, course ownership, enrollment access and trusted browser origins. Database integration tests cover registration, duplicate email, generic credential failures, current-user retrieval, refresh rotation, refresh-token reuse revocation, logout, account suspension, tenant mismatch and role refresh behaviour.
