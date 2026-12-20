# P5-08 — Cloudflare Pages Production Deployment

**Status:** Deployed — production frontend active
**Last verified:** 19 December 2026
**Latest verified deployment commit:** `a999601`

## 1. Production frontend

The VertexLearn AI frontend is deployed through Cloudflare Pages.

| Setting | Verified configuration |
|---|---|
| Production URL | https://vertexlearnai-9sl.pages.dev |
| Source repository | `ashishsoni-dev/vertexlearnai` |
| Production branch | `main` |
| Framework | Vite |
| Root directory | `frontend` |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node.js version | `24.12.0` |
| Deployment type | Static frontend |

The production deployment associated with commit `a999601` was observed with a successful status in the Cloudflare Pages deployment dashboard on 19 December 2026.

## 2. API connection

The frontend uses the build-time environment variable:

`VITE_API_BASE_URL`

Configured production value:

`https://vertexlearnai-production.up.railway.app/api/v1`

The frontend API client uses this value to communicate with the Railway backend.

The application API is hosted separately from the static frontend. Cloudflare Pages does not provide the backend API through the Vite development-server proxy.

Do not place database credentials, private tokens, API secrets, or other confidential values in `VITE_` variables. Frontend build-time variables are exposed to browser-side application code.

## 3. Current hosting architecture

| Component | Hosting |
|---|---|
| Frontend | Cloudflare Pages |
| Backend API | Railway service `vertexlearnai` |
| AI service | Railway service `natural-miracle` |
| Background worker | Railway service `lively-solace` |
| Database | Neon PostgreSQL |

The Railway worker service name `lively-solace` is automatically assigned and cannot be changed. It is retained as the actual service name.



## 4. Deployment workflow

The production frontend is connected to the GitHub repository and deploys from `main`.

The recorded release workflow is:

1. Make and review source changes.
2. Run the frontend production build.
3. Commit the intended files.
4. Push the commit to GitHub `main`.
5. Verify the Cloudflare Pages production deployment.
6. Inspect the live application.

The latest verified release in this record is:

- Commit: `a999601`
- Commit message: `style(instructor): align course builder with dark workspace`
- Branch: `main`
- Cloudflare deployment: Successful

## 5. Application verification

The following areas have been checked against the hosted application:

- Student workspace and primary navigation.
- Instructor dashboard with live backend data.
- Instructor Course Builder interface.
- Admin dashboard and navigation.
- Production frontend deployment.
- Frontend production build after the Course Builder styling update.

These checks establish the availability of the inspected application areas. They do not prove that every PRD requirement or production non-functional requirement has passed.

## 6. Remaining limitations

The following items remain outside the acceptance established by this deployment record:

- Full production acceptance of all 29 PRD functional requirements.
- Real file uploads and object-storage delivery.
- Hosted HLS video delivery.
- Instructor and Admin analytics.
- Verified live Gemini provider generation.
- Complete email-provider delivery acceptance.
- Full-platform performance and availability targets.
- Verified backup, restore, disaster recovery, and rollback procedures.

The site is an internship demonstration environment. This deployment record does not provide an uptime guarantee or certify production readiness.

## 7. Maintenance

When the production deployment changes:

1. Record the new deployment date and Git commit.
2. Verify the deployment status in Cloudflare.
3. Confirm the production URL and API connection.
4. Update this document only with facts that have been verified.
5. Retain previous dated evidence where it is needed for project history.

This document describes the current Cloudflare Pages frontend deployment. Railway hosts the backend, AI, and worker services separately, with Neon PostgreSQL as the database.
