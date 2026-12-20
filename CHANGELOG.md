# Changelog

## 5 December 2026 - Phase 5 BullMQ attempt-context compatibility fix

- Updated the BullMQ worker adapter to treat a missing attemptsMade value as the first attempt (0).
- Explicitly supplied negative, fractional, non-finite or otherwise invalid values continue to be rejected by the shared job processor.
- Preserved tenant-scoped payload validation, deterministic synthetic fixture identity checks and existing worker behavior.

## 4 December 2026 - Phase 4 integration checkpoint

- Connected the main Student, Instructor and Admin workflows to the Core LMS API.
- Added the AI Tutor and learning-tool integration through the private AI service.
- Added browser, accessibility, security, queue and local performance checks.
- Recorded the remaining provider, upload and deployment limitations in the Phase 4 evidence register.

## 2 December 2026 - Phase 3 service handover

- Completed the private FastAPI service foundation and its retrieval, tutor, learning-tool and ingestion work.
- Kept live Gemini use disabled pending the required account, quota, privacy and zero-spend checks.

## 22 November 2026 - Core LMS backend

- Added the Express API, PostgreSQL schema and migrations, authentication, role checks and core learning workflows.
- Added Redis-backed jobs and local email testing through Mailpit.