# Architecture

VertexLearn AI is split into a web application, a Core LMS API and a private AI service. PostgreSQL stores the main application data. Redis supports caching and background work.

## The main services

**Web application — `frontend/`**

The frontend is built with React, TypeScript and Vite. It contains the public pages and the Student, Instructor and Admin workspaces. It sends application requests to the Core LMS API.

**Core LMS API — `backend/`**

The backend uses Node.js, TypeScript and Express. It handles sign-in, sessions, roles, course ownership, learning records, assessments, discussions, notifications and the API calls that need the AI service. Drizzle manages the PostgreSQL schema and migrations.

**AI service — `ai-service/`**

The AI service uses Python and FastAPI. It contains the course-scoped retrieval, tutor, learning-tool, ingestion and transcription code. It is private: the browser must call the Express API, not FastAPI or Gemini directly. Live Gemini requests remain disabled until the provider and privacy checks are approved.

**Background work and media**

The backend uses BullMQ with Redis for queued work, including notification email. Mailpit captures email locally during development and testing. `media-worker/` contains HLS authorization and usage-meter code for local tests; it has not been deployed.

## How a request is handled

1. A user signs in through the web application.
2. The Express API checks the session and the user's current role.
3. The API checks that the user is allowed to access the requested course or record.
4. PostgreSQL is used for permanent application data. Redis is used for cache and job support.
5. When an AI operation is requested, Express passes the trusted user and course context to the private FastAPI service.
6. The result is returned to the browser through Express.

The frontend's route checks help with navigation, but backend checks provide the actual access control. Public registration creates a Student account; privileged roles are assigned through the authorized admin or provisioning process.

## Data and file handling

PostgreSQL is the system of record. Drizzle in `backend/` is the single schema and migration authority. The AI service may read the same database through its own data-access layer; it does not create or migrate shared tables.

Real uploads and object-storage writes are still disabled under GAP-12. The local HLS tests use fake bindings and do not prove that a Worker or private media origin has been deployed.

## Current deployment state

The project is in Phase 4, System Integration and Testing. The services have local integration and test evidence, but the project has not been deployed. Phase 5 is reserved for hosting, production secrets, HTTPS, managed services, CI/CD, monitoring, backups and rollback.

## Rules that must stay in place

- Keep the project spend at ₹0 / $0. Do not enable a paid tier, overage or automatic upgrade.
- For any later-approved provider quota, warn at 50% and stop at 60%. If the current plan, usage or reset window cannot be verified, do not make the provider call.
- Keep Gemini disabled until its account, quota, privacy and data-use checks are complete.
- Use local Mailpit for test email. Do not put production mail credentials in the repository.
- Do not enable real uploads or storage writes while GAP-12 is open.
- Do not describe local tests as proof of a production deployment.

For test results and outstanding release conditions, see the [Phase 4 evidence register](../testing/ACCEPTANCE-EVIDENCE.md) and [closeout handover](../history/phases/phase4/P4-8-final-closeout-and-handover.md).
