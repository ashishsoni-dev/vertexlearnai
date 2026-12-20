# VertexLearn AI Documentation

This directory contains architecture, development guides, deployment instructions, testing evidence, and historical engineering records for VertexLearn AI.

## Current project

VertexLearn AI is hosted as an internship demonstration environment.

- Frontend: [Cloudflare Pages](https://vertexlearnai-9sl.pages.dev)
- Backend API: [Railway](https://vertexlearnai-production.up.railway.app/api/v1)
- Database: Neon PostgreSQL

Start with the [Current Deployment Handover](deployment/CURRENT-DEPLOYMENT.md) for the actual hosting architecture, verified application areas, reviewer account identifiers, release workflow, and known limitations.

## Documentation by purpose

### Architecture

- [System Architecture Overview](architecture/OVERVIEW.md)
- [Core LMS API Specification](architecture/API-SPEC.yaml)
- [Internal AI Service OpenAPI Specification](architecture/AI-SERVICE-OPENAPI.yaml)
- [Database Entity Relationship Diagram](architecture/database/ERD.md)

### Development

- [Local Development Setup](development/SETUP.md)
- [Worker and Ingestion Guide](development/WORKER-INGESTION.md)

### Deployment

- [Current Deployment Handover](deployment/CURRENT-DEPLOYMENT.md)
- [Cloudflare Pages Deployment](deployment/CLOUDFLARE.md)
- [GitHub Actions Configuration](deployment/GITHUB-ACTIONS.md)

### Testing and Acceptance

- [Testing Guide](testing/README.md)
- [Acceptance Evidence Register](testing/ACCEPTANCE-EVIDENCE.md)

## Historical engineering records

The original development phases are preserved for provenance. These documents describe the implementation and decisions at the time they were written.

- [Phase 2 — Core LMS](history/phases/phase2/README.md)
- [Phase 3 — AI Service](history/phases/phase3/README.md)
- [Phase 4 — Integration and Testing](history/phases/phase4/README.md)
- [Phase 5 — Deployment and Production Readiness](history/phases/phase5/README.md)

- [Phase 4 Closeout and Handover](history/phases/phase4/P4-8-final-closeout-and-handover.md)

Historical records are not automatically current operating instructions. Use the current deployment and maintenance documents for the hosted environment.

## Publication and security

Only publish project materials that you are authorized to share.

Never commit production credentials, database connection strings, access tokens, private keys, passwords, or real learner data.
