# Core LMS API

This folder contains the Node.js and Express API for VertexLearn AI. It handles login, roles, courses, learning records, assessments, discussions, notifications and requests to the private AI service.

## Run locally

Follow the [local development guide](../docs/development/SETUP.md) for environment setup, the local database and service startup.

From this folder, install dependencies and start the API:

```powershell
npm ci
npm run dev
```

The default local address is `http://127.0.0.1:4000`.

## Checks

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

The separate Phase 4 database tests must use the guarded commands in the [testing guide](../docs/testing/README.md). Do not point test commands at a shared or hosted database.

## API and database notes

- The API contract is in [`docs/architecture/API-SPEC.yaml`](../docs/architecture/API-SPEC.yaml).
- The database diagram is in [`docs/architecture/database/ERD.md`](../docs/architecture/database/ERD.md).
- Drizzle in this folder is the only schema and migration authority.
- PostgreSQL stores application data. Redis supports cache and background jobs.
- Never commit `.env` files, credentials or private keys.
