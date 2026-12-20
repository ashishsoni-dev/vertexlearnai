# Phase 5 - Deployment and Current Handover

**Last reviewed:** 20 December 2026

Phase 5 covers deployment and production readiness. This index records the current hosted demonstration and provides access to the relevant engineering and acceptance records.

The individual phase documents describe work and decisions at the time they were written. Their historical status statements must not be interpreted as the current deployment status.

## 1. Current deployment

VertexLearn AI is hosted as an internship demonstration environment.

| Component | Current deployment |
|---|---|
| Frontend | [Cloudflare Pages](https://vertexlearnai-9sl.pages.dev) |
| Backend API | [Railway API](https://vertexlearnai-production.up.railway.app/api/v1) |
| Backend Railway service | `vertexlearnai` |
| AI service | Railway service `natural-miracle` |
| Background worker | Railway service `lively-solace` |
| Database | Neon PostgreSQL |
| Source repository | GitHub, branch `main` |

The Railway worker service name `lively-solace` is automatically assigned and is not to be renamed.

The frontend uses `VITE_API_BASE_URL` to connect to the backend API. Its configured API base is:

`https://vertexlearnai-production.up.railway.app/api/v1`

The latest verified Cloudflare production deployment corresponds to Git commit `a999601`.

## 2. Hosted application verification

The following areas have been checked against the hosted application:

- Student workspace and main navigation.
- Instructor dashboard using live backend data.
- Instructor Course Builder interface and dark-theme styling.
- Admin dashboard and navigation.
- Cloudflare Pages production deployment.

The frontend production build passed after the Course Builder styling update.

These checks establish that the listed application areas were accessible. They do not constitute full acceptance of all originally scoped functional requirements or the production non-functional requirements.

## 3. Known limitations

The hosted demonstration must not be presented as a fully accepted production platform.

- The production tenant had zero courses at the last recorded database inspection.
- Real file uploads and object-storage delivery are not available.
- Hosted HLS video delivery has not received deployed acceptance.
- Instructor and Admin analytics remain unavailable.
- Live Gemini provider usage remains disabled or unverified. The presence of an AI service does not establish that live provider generation is enabled.
- Email-provider delivery has not been fully verified.
- Full-platform performance, uptime, backup and restore, disaster recovery, and rollback requirements have not been demonstrated through complete acceptance evidence.

Do not claim that an unverified requirement is complete merely because its interface or local implementation exists.

## 4. Current deployment guides

- [Current deployment handover](../../../deployment/CURRENT-DEPLOYMENT.md): current hosted architecture and deployment information.
- [Cloudflare Pages deployment](../../../deployment/CLOUDFLARE.md): frontend deployment configuration and operating guidance.

## 5. Phase 5 engineering records

The following records document relevant configuration, containerization, database, and BullMQ work:

- [P5-00 - Handover reconciliation](P5-00-handover-reconciliation.md): original December 4 source and evidence snapshot.
- [P5-01 - Production configuration](P5-01-production-configuration.md): service configuration boundaries.
- [P5-02 - Containerization and ARM64](P5-02-containerization-and-arm64.md): application containerization work.
- [P5-03B3A - BullMQ attempt-context compatibility](P5-03B3A-bullmq-attempt-context-compatibility.md): compatibility correction for BullMQ worker job fixtures.
- [P5-04 - Neon connection separation](P5-04-neon-connection-separation.md): runtime and migration database connections.

## 6. Acceptance and verification


- [Phase 4 acceptance evidence](../../../testing/ACCEPTANCE-EVIDENCE.md): Phase 4 test and acceptance evidence.
- [Phase 4 closeout and handover](../phase4/P4-8-final-closeout-and-handover.md): earlier integration handover.

## 7. Documentation maintenance rules

1. Keep relevant historical phase records intact unless a specific correction is justified.
2. Put current deployment facts in current handover documentation.
3. Date status reports and distinguish owner-reported results from independently verified results.
4. Do not include credentials, database connection strings, tokens, private keys, or real learner data.
5. Do not claim complete requirements or production acceptance without requirement-level evidence.
6. Keep deployment instructions consistent with the actual active hosting architecture.
