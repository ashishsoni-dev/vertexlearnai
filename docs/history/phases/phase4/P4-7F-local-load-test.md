# P4-7F — Local 100-VU catalogue load test

**Status:** Owner-run local scenario passed on 4 December 2026. The result is a warm-cache measurement of one read-only endpoint only.

## Measured scenario

- Endpoint: `GET /api/v1/courses?page=1&limit=12&sort=newest`
- Environment: isolated P4 local backend, PostgreSQL and Redis; no production or provider traffic.
- Dataset: 124 approved synthetic public courses; fixture preflight minimum was 120.
- Load shape: 20-second ramp-up, 60 seconds steady at 100 VUs, 10-second ramp-down.
- Requests: 7,500; iterations: 7,498; maximum VUs: 100.
- HTTP failures: 0%; check pass rate: 100%; invalid catalogue responses: 0.
- Catalogue endpoint latency: p50 **5.5774 ms**, p95 **7.1446 ms**, p99 **9.015966 ms**; average **5.57399 ms**.
- Run duration: 90.806 seconds.

The file `P4-7-k6-summary.json` has two different byte-level identities in the supplied evidence:

- Supplied Phase 4 ZIP entry: SHA-256 `016D0F95A36E7A24D3E68AA9537C56B7527833D1C440D2D6F05DED2EF93E098A`.
- Owner-verified working clone at `main` / `ccc7e6cb28a78c2de0561db0c04a9df85ce44cc6`: local file and `git show HEAD:P4-7-k6-summary.json` both SHA-256 `D4A51B02624DFF81C504D5F58CB177918DE554FD8DC82A1D6F6F9B38ADDB3A6C`; owner output confirms the two Git-clone copies are byte-identical.

These hashes differ, so the supplied ZIP entry does not match the file committed at the reported Git revision. This is a source-provenance discrepancy, not a line-ending conversion. Preserve both copies; do not overwrite either or claim the JSON contents are equivalent until they are compared.

## Interpretation

The scenario met its configured thresholds for this local catalogue endpoint. The measurement is warm-cache: fixture/readiness preflight primes an application-cache path and the workload repeats the same catalogue query. It is not a cold-cache or database-heavy benchmark, whole-platform capacity test, AI throughput test or production-performance certification.

Hardware/CPU/RAM, Docker resource limits and observed resource headroom were not captured in the supplied report. Do not claim full PRD performance compliance from this one endpoint. Preserve the PRD target (non-AI API p95 under 300 ms at 100 concurrent users) without broadening this result beyond the measured scenario.

## Safe execution

Run only from the isolated P4 environment and use the guard-checked script:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
. .\scripts\Set-P4TestEnvironment.ps1
k6 run .\tests\load\p4-7-catalog.js
```

Never point k6 at a public host, production system, canonical development database, Gemini provider or k6 Cloud. The negative guard tests can be run independently without starting k6:

```powershell
node --test .\tests\load\p4-7-catalog-guard.test.mjs
```
