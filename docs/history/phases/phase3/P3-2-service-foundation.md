# P3-2 — Private FastAPI service foundation

**Status:** Implemented in the Phase 3 working copy; verification performed with the available Python 3.13 runtime. The target remains Python 3.12 as defined by Master Development Plan v3.0.

## Delivered

- FastAPI application factory with development-only OpenAPI docs.
- Typed environment configuration using `pydantic-settings`.
- Private-by-default loopback bind (`127.0.0.1:8100`).
- Constant-time `X-Internal-Service-Token` authentication for the internal diagnostic route.
- Fail-closed readiness when the internal secret is missing, short, or a placeholder.
- Liveness and readiness endpoints.
- Request IDs and JSON request logs restricted to safe operational fields.
- Pytest coverage for health, readiness, authentication and safe logging.

## Routes

| Method | Path | Purpose | Authentication |
|---|---|---|---|
| GET | `/health` | Process liveness | None |
| GET | `/ready` | Configuration readiness | None |
| GET | `/_internal/v1/ping` | Internal authentication diagnostic | `X-Internal-Service-Token` |

These are service-internal routes, not additions to the public Express `/api/v1` contract.

## Verification boundary

The foundation uses no Gemini calls, no database access, no Redis queue and no private content. Docker is not installed in the current implementation environment, and Python 3.12 is not installed there; therefore Docker/network isolation and target-interpreter verification remain unproven. The code declares Python `>=3.12,<3.13` and was exercised using Python 3.13.5 only as a compatibility smoke test. Run the Windows Python 3.12 verification commands in `ai-service/README.md` before considering the checkpoint portable to the owner machine.
