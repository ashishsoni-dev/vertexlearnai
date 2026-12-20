# Testing the project

The repository has checks for the frontend, backend and AI service. Phase 4 also has a separate local test environment for database, queue, browser and security checks.

Test results already collected by the project owner are listed in the [Phase 4 evidence register](ACCEPTANCE-EVIDENCE.md). A recorded result is not a claim that the same command has just been rerun on another machine.

## Requirements

Use Node.js 24.x, Python 3.12, Docker Desktop and Windows PowerShell. Install the project dependencies before running the relevant tests.

## Local checks

Install frontend dependencies and the Chromium browser once from `frontend/` before running the browser or accessibility tests:

```powershell
npm ci
npx playwright install chromium
```

The browser tests start their own local Vite server at `127.0.0.1:5173`. From `frontend/`, run:

```powershell
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run test:a11y
npm run build
```

From `backend/`:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

From `ai-service/`, with its `.venv` activated:

```powershell
python -m pytest -q
python -m compileall -q app tests
```

## Phase 4 integration tests

These tests use their own PostgreSQL, Redis and Mailpit services. They are separate from the normal development services in `compose.yaml`.

From the repository root, start the Phase 4 services:

```powershell
docker compose -f compose.phase4-test.yaml up -d
docker compose -f compose.phase4-test.yaml ps
```

In every PowerShell window used for Phase 4 testing, load the guarded test environment:

```powershell
. .\scripts\Set-P4TestEnvironment.ps1
```

It points the application at the dedicated local test database on port `5434` and Redis on port `6380`. It also creates temporary test secrets in that PowerShell process and keeps Gemini flags off. Close the terminal when the test session is finished.

Before running the integration suite, use the guarded database runner from the repository root:

```powershell
.\scripts\Invoke-P4TestDbCommand.ps1 db:migrate
.\scripts\Invoke-P4TestDbCommand.ps1 db:seed
.\scripts\Invoke-P4TestDbCommand.ps1 test:db
```

The runner checks the database and Redis targets before it starts a command. Do not bypass it for Phase 4 database work.

For the focused AI retrieval and authorization tests, create and install the AI service virtual environment first, load the P4 environment, then run from the repository root:

```powershell
.\scripts\Invoke-P4AiSecurityTests.ps1
```

The target-safety checks can be run from the repository root:

```powershell
.\scripts\Test-P4SafetyGuards.ps1
node --test .\tests\load\p4-7-catalog-guard.test.mjs
```

These checks include deliberate negative cases. The invalid database, Redis, host and Gemini configurations should be rejected before the protected operation is run.

## Keep test runs local

- Use synthetic records in the isolated Phase 4 environment.
- Do not run Phase 4 tests against a hosted or shared database.
- Keep Gemini flags disabled and use Mailpit instead of a real mail provider.
- Do not enable uploads or object-storage writes. Those operations remain blocked while GAP-12 is unresolved.
- The k6 result covers one read-only catalogue endpoint with a warm cache. It is not a full-platform load test or a production capacity result.

For the latest results, skipped checks and remaining limitations, read the [Phase 4 evidence register](ACCEPTANCE-EVIDENCE.md).
