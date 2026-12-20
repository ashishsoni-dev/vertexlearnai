# P5-01 — Production Configuration Boundary

**Status:** Implemented locally; verification by the project owner is pending. No provider has been activated.

## Backend-to-AI service boundary

- Development/test may use only a loopback HTTP(S) origin (`127.0.0.1`, `localhost` or `::1`).
- Production must use exactly `http://ai-service:8100`, the private service DNS name and port on the planned internal application network.
- Production rejects public hostnames, arbitrary private IPs, alternate service names/ports, credentials, paths, query strings and fragments.
- `AI_INTERNAL_SERVICE_TOKEN` is mandatory in production and continues to be sent only in the server-to-server `X-Internal-Service-Token` header. It must be a unique random secret shared only by the backend and private AI service.
- The browser must never receive the private AI URL or internal token.
- P5-02 must place the `ai-service` container on a non-public internal network, bind FastAPI to the container interface for private-network reachability, and publish no host port for FastAPI. The service name must not be resolvable/reachable from the public edge.

## SMTP boundary

- Development/test defaults to local Mailpit at `127.0.0.1:1025`, without authentication. Port `1026` is also permitted for the Phase 4 test Compose mapping (`127.0.0.1:1026` → container port `1025`). Other loopback host spellings remain accepted; remote SMTP, other ports and credentials are rejected.
- Production defaults to `smtp.gmail.com:587` with `MAIL_SMTP_ENABLED=false`. This is deliberate: configuration support does not authorize Gmail activation.
- Production SMTP can be enabled only after the P5-03/P5-11 provider/account, billing, quota, privacy and connectivity gates pass.
- When enabled, SMTP is restricted to Gmail on port 587, requires authentication, `secure=false` plus `requireTLS=true` (STARTTLS), TLS 1.2 minimum and certificate validation. The sender address must match the authenticated Gmail account.
- OAuth2 is preferred. App Password authentication is supported only if the actual account is eligible and the account-side gate approves it. An ordinary Google account password is never supported.
- OAuth2 client credentials, refresh tokens and App Passwords belong only in deployment secrets. Never commit, log, print or package them. No real credentials were added or tested.
- When production email is disabled, `sendNotificationEmail` returns without contacting SMTP. In-app notifications remain independent and persisted. The environment toggle is not itself proof that provider gates passed; do not set it to true before P5-03/P5-11 approval and implementation of the verified quota guard.

## Safe environment defaults

`backend/.env.example` remains a local-only template. It contains no real secrets. Production-only variables are documented as commented examples; they must be entered into the approved secret configuration after provider preflight. Production `MAIL_SMTP_ENABLED` defaults to false even when the variable is omitted.

## Local verification to run

From `backend/`:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

The focused tests cover local Mailpit defaults and the approved Phase 4 host-port mapping, the private production AI-service origin, mandatory production internal authentication, public/untrusted endpoint rejection, disabled production Gmail defaults, authenticated Gmail modes, enforced STARTTLS/TLS validation, sender matching and rejection of remote SMTP in development/test.

## Explicit non-claims

This task does not provision a VM, configure a container network, connect to Gmail, issue OAuth credentials, verify App Password eligibility, send email, enable Gemini, or prove STARTTLS connectivity from OCI. Those are later gated steps. No account settings or billing state have been changed.
