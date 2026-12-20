# VertexLearn AI

VertexLearn AI is a web-based learning management system with Student, Instructor, and Admin workspaces. It brings course management, learning progress, assessments, discussions, and AI-assisted learning components into one application.

## Current Deployment

VertexLearn AI is hosted as an internship demonstration environment.

| Component | Provider |
|---|---|
| Frontend | Cloudflare Pages |
| Backend API | Railway |
| AI Service | Railway |
| Background Worker | Railway |
| Database | Neon PostgreSQL |
| Source Repository | GitHub |

**Live application:** https://vertexlearnai-9sl.pages.dev

**Backend API:** https://vertexlearnai-production.up.railway.app/api/v1

The frontend connects to the backend through the build-time VITE_API_BASE_URL variable.

The hosted demonstration uses Cloudflare Pages for the frontend, Railway for application services, and Neon PostgreSQL for the database.

## Application Workspaces

- Student: Course discovery, learning activities, progress, and learning tools.
- Instructor: Course management, curriculum building, and instructor tools.
- Admin: Platform administration and governance.

The main workspaces have been inspected against the hosted demonstration. This does not establish complete acceptance of every product requirement.

## Technology Stack

| Area | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express |
| AI Service | Python, FastAPI |
| Database | PostgreSQL, pgvector |
| Background Jobs | Redis, BullMQ |
| Frontend Hosting | Cloudflare Pages |
| Application Hosting | Railway |
| Database Hosting | Neon |

Docker Compose files support local development and isolated testing. They are not the configuration used for the current hosted demonstration.

## Repository Structure

- frontend/ — React and TypeScript application
- backend/ — Express API and platform services
- ai-service/ — Private FastAPI service
- media-worker/ — Media processing components
- deploy/ — Deployment configuration
- ops/ — Operational scripts and safeguards
- scripts/ — Development and maintenance scripts
- tests/ — Project-level test assets
- docs/ — Project documentation

## Documentation

| Area | Documentation |
|---|---|


| Architecture | [System Architecture](docs/architecture/OVERVIEW.md) |
| API | [API Specification](docs/architecture/API-SPEC.yaml) |
| Database | [Entity Relationship Diagram](docs/architecture/database/ERD.md) |
| Development | [Development Setup](docs/development/SETUP.md) |
| Testing | [Testing Guide](docs/testing/README.md) |
| Deployment | [Current Deployment Handover](docs/deployment/CURRENT-DEPLOYMENT.md) |
| Cloudflare | [Frontend Deployment](docs/deployment/CLOUDFLARE.md) |
| Acceptance | [Acceptance Evidence](docs/testing/ACCEPTANCE-EVIDENCE.md) |
| Documentation Navigation | [Documentation Index](docs/README.md) |

Historical development records from Phases 2–5 are preserved under docs/history/phases/.

## Known Limitations

This hosted environment is an internship demonstration, not a fully accepted production service.

- The production tenant had no courses at the last recorded database inspection.
- Real file uploads and object-storage delivery are not available.
- Hosted HLS video delivery has not received deployed acceptance.
- Instructor and Admin analytics remain unavailable.
- Live Gemini provider generation is disabled or unverified.
- Complete email-provider delivery has not been verified.
- Full-platform performance, availability, backup, restore, and disaster-recovery requirements have not been demonstrated.
- Not all originally scoped functional requirements have passed deployed acceptance.

See the [Current Deployment Handover](docs/deployment/CURRENT-DEPLOYMENT.md) for the recorded project status.

## Local Development

Read the [Development Setup Guide](docs/development/SETUP.md) before preparing the environment or starting services.

Use the [Testing Guide](docs/testing/README.md) for test commands and isolated test environment boundaries.

Never point development or test commands at the hosted production database unless specifically authorized.

## Security and Publication

- Never commit .env files, credentials, database connection strings, access tokens, private keys, or passwords.
- Keep production secrets in the appropriate hosting provider environment settings.
- Do not put secrets in frontend VITE_ variables.
- Do not include real learner data or private credentials in test fixtures, screenshots, or documentation.
- Publish only documentation and other materials that you are authorized to share.

No open-source licence is implied by the presence of this repository.
