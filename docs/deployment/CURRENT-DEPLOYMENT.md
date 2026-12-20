# VertexLearn AI — Current Deployment Handover

**Document date:** 19 December 2026
**Project status:** Hosted internship demonstration
**Latest verified frontend deployment:** `a999601`

## 1. Project overview

VertexLearn AI is a web-based learning management system with Student, Instructor, and Admin workspaces, course management, assessments, learning tools, and AI-assisted learning components.

The application has been deployed as an internship demonstration. It should not be represented as a fully accepted production platform.

## 2. Live application URLs

| Component | URL |
|---|---|
| Frontend | https://vertexlearnai-9sl.pages.dev |
| Backend API base | https://vertexlearnai-production.up.railway.app/api/v1 |
| Source repository | https://github.com/ashishsoni-dev/vertexlearnai |

The GitHub repository is public. Keep credentials and provider secrets out of the repository.

## 3. Hosting architecture

| Component | Provider | Service or resource |
|---|---|---|
| Frontend | Cloudflare Pages | VertexLearnAI Pages project |
| Backend API | Railway | `vertexlearnai` |
| AI service | Railway | `natural-miracle` |
| Background worker | Railway | `lively-solace` |
| Database | Neon | PostgreSQL |

The Railway worker name `lively-solace` is automatically assigned and cannot be changed. Do not instruct operators to rename it.

The production database uses PostgreSQL, with the application tenant slug `vertexlearn-ai`.

The frontend uses the build-time setting `VITE_API_BASE_URL` with the configured API base:

`https://vertexlearnai-production.up.railway.app/api/v1`

Do not place private credentials or secrets in frontend environment variables.

## 4. Frontend deployment configuration

The recorded Cloudflare Pages configuration is:

| Setting | Value |
|---|---|
| GitHub branch | `main` |
| Root directory | `frontend` |
| Framework | Vite |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node.js | `24.12.0` |

Cloudflare Pages is connected to GitHub and deploys from the `main` branch.

The last verified production deployment was:

- Commit: `a999601`
- Message: `style(instructor): align course builder with dark workspace`
- Branch: `main`
- Deployment status: Successful

## 5. Reviewer accounts

The following non-routable demonstration account identifiers were used:

| Role | Account |
|---|---|
| Admin | `reviewer-admin@example.test` |
| Instructor | `reviewer-instructor@example.test` |

A Student account was also used during application verification.

The `.test` addresses are demonstration identifiers, not working email inboxes.

**Passwords are deliberately excluded from this repository.** The project owner must provide reviewer credentials separately. Never store passwords, database URLs, access tokens, or provider secrets in this document.

## 6. Verified application areas

The following checks were completed against the hosted application:

| Area | Recorded result |
|---|---|
| Student workspace | Main workspace and navigation checked |
| Instructor dashboard | Updated to use live backend data; checked |
| Instructor Course Builder | Dark-theme redesign deployed and visually checked |
| Admin dashboard | Dashboard and navigation checked |
| Frontend build | Production build passed |
| Cloudflare deployment | Commit `a999601` deployed successfully |

These checks demonstrate that the inspected areas were accessible. They are not a substitute for complete requirement-level testing.

## 7. Known limitations

The following items must remain disclosed:

- The production tenant had zero courses at the last recorded database inspection. Recheck before a reviewer demonstration.
- Real file uploads and object-storage delivery are not accepted as operational features.
- Hosted HLS video delivery has not received deployed acceptance.
- Instructor and Admin analytics remain unavailable.
- Live Gemini provider generation is disabled or unverified. Having an AI service deployed does not prove live AI provider functionality.
- Complete email-provider delivery has not been verified.
- Full-platform performance and availability targets have not been demonstrated.
- Complete production backup, restore, disaster-recovery, and rollback procedures have not been verified.
- Not all 29 PRD functional requirements have passed deployed acceptance.

Do not mark these requirements as completed without new evidence.

## 8. Deployment and release workflow

For frontend changes:

1. Make the intended source changes.
2. Run the frontend production build.
3. Review the exact Git changes.
4. Stage only the intended files.
5. Run `git diff --cached --check`.
6. Commit the changes.
7. Push to GitHub `main`.
8. Verify the new production deployment in Cloudflare Pages.
9. Inspect the deployed application.

For backend, AI service, worker, or database changes, verify the relevant Railway service and database behavior separately. Do not assume a successful Cloudflare frontend deployment proves those services were updated.

Review `git status` before staging changes. Stage only the files intended for the deployment.

## 9. Security and operations

- Keep production secrets in their respective provider environment settings.
- Do not commit `.env` files, private keys, tokens, passwords, database connection strings, or real learner information.
- Never expose private database credentials in screenshots or logs.
- Do not put secrets in frontend `VITE_` variables.
- Verify the relevant provider service after configuration changes.
- Do not make production database changes simply for demonstration or testing.

## 11. Project completion statement

VertexLearn AI has a deployed demonstration environment with accessible Student, Instructor, and Admin workspaces.

The deployment and the inspected application areas are working as recorded above. The remaining limitations and unverified requirements mean that this handover does not certify full PRD completion, production readiness, or any uptime guarantee.

This document is the current deployment handover. Historical phase documents remain available for engineering provenance and should be interpreted according to their original dates.
