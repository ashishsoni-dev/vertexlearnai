# P4-7F — Synthetic catalogue fixture preparation

## Why this step is required

The isolated P4 catalogue returned HTTP 200 with a valid response shape, but it contained zero approved courses. A 100-VU run against an empty catalogue would not be a representative workload. This fixture script creates 120 synthetic, non-confidential, approved course records in the dedicated P4 database only.

## Safety and behaviour

- Refuses to run unless `P4_TEST_MODE=true`, `P4_TEST_DATABASE_NAME=vertexlearn_phase4_test`, `NODE_ENV=test`, the exact base URL is loopback, PostgreSQL is `127.0.0.1:5434/vertexlearn_phase4_test`, Redis is `127.0.0.1:6380`, and every Gemini flag is `false`.
- Creates or reuses one synthetic Instructor account with a random password hash that is never displayed. It is only used as the required course owner and is not a test login.
- Inserts 120 deterministic approved courses named `P4 Load Fixture Course 001` through `120`.
- Is idempotent: rerunning it does not duplicate the fixture user or fixture courses.
- Invalidates the local course-cache version, then verifies at least 120 approved courses through the running local Express API.
- Does not call Gemini, Gmail, OCI, Cloudflare, external APIs, or the normal development database.
- These rows are test data and must not be copied to production.

## Run

Keep Terminal A running with the backend started in the isolated P4 test environment. In Terminal B, load the P4 environment and run:

```powershell
cd C:\Users\ashis\OneDrive\Desktop\VertexLearn_AI_Phase1_Foundation_Checkpoint\vertexlearnai
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
. .\scripts\Set-P4TestEnvironment.ps1
.\scripts\Invoke-P4TestDbCommand.ps1 db:seed:load-fixture
```

Expected output reports `status: ready`, `fixtureCourses: 120`, and `approvedCoursesVisibleThroughApi` of at least 120. It also reports how many rows were inserted on this run; a repeat run should insert zero more fixture courses.

## Load-test guard

The k6 script now checks that at least 120 approved catalogue courses are visible during its setup phase. If this condition is not met, k6 exits before starting the 100-VU scenario. The test still requests only the read-only public catalogue endpoint.
