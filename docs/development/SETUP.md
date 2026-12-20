# Local development

These instructions are for a local Windows setup. They use the development database and services defined in `compose.yaml`. Do not use these settings on a hosted system.

## What you need

- Windows PowerShell or CMD.
- Node.js 24.x and npm.
- Python 3.12.
- Docker Desktop with Docker Compose.

Run commands from the folder shown above each command block.

## 1. Create local environment files

Open PowerShell in the repository root. Copy the example files only when you do not already have a local file:

```powershell
if (-not (Test-Path .\backend\.env)) { Copy-Item .\backend\.env.example .\backend\.env }
if (-not (Test-Path .\ai-service\.env)) { Copy-Item .\ai-service\.env.example .\ai-service\.env }
if (-not (Test-Path .\frontend\.env.local)) { Copy-Item .\frontend\.env.example .\frontend\.env.local }
```

Keep any existing `.env` files. They may contain local settings that should not be overwritten.

Before starting the application:

- Set a new random value for `JWT_ACCESS_SECRET` in `backend/.env`.
- Generate a separate random value for `AI_INTERNAL_SERVICE_TOKEN`. Put the same value in `backend/.env` and `ai-service/.env`.
- Keep all Gemini flags set to `false`.

You can generate values locally without sending them anywhere:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
py -3.12 -c "import secrets; print(secrets.token_urlsafe(48))"
```

Do not paste generated values into chat, documentation or source control. Never copy a real `.env` file into a ZIP archive.

## 2. Start PostgreSQL, Redis and Mailpit

Run from the repository root:

```powershell
docker compose up -d
docker compose ps
```

The services bind to the local computer only. The database is available on port `5432`, Redis on `6379`, and Mailpit at `http://127.0.0.1:8025` with SMTP on port `1025`.

## 3. Set up the Core LMS API

Run from `backend/`:

```powershell
npm ci
```

Before applying migrations, make sure `backend/.env` points to the local development database at `127.0.0.1:5432`. Do not run these commands against a production or shared database.

```powershell
npm run db:migrate
npm run db:seed
```

### Optional: create the first local Admin account

Public registration creates a Student account. To create the first Admin in this local development database, add your own values to `backend/.env`:

```dotenv
ADMIN_BOOTSTRAP_NAME=Your Admin Name
ADMIN_BOOTSTRAP_EMAIL=you@example.test
ADMIN_BOOTSTRAP_PASSWORD=Choose-A-Unique-Password-At-Least-12-Characters
```

Then run this once from `backend/`:

```powershell
npm run db:seed:admin
```

This command is available only in development. It creates the first Admin for the default tenant; it will not promote an existing account or create a second bootstrap Admin. After it succeeds, remove the three `ADMIN_BOOTSTRAP_*` values from `backend/.env`. Keep the password private and never commit it. If an Admin has already been created, use that account instead.

Start the API from `backend/`:

```powershell
npm run dev
```

The API listens at `http://127.0.0.1:4000`. To run its background worker, open another terminal in `backend/` and run:

```powershell
npm run worker:dev
```

## 4. Set up the private AI service

Run from `ai-service/`:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8100
```

The service listens at `http://127.0.0.1:8100`. It is intended for backend-to-backend calls; do not expose it directly to the browser or the public internet. Gemini stays disabled in the local configuration.

## 5. Run the web application

Run from `frontend/`:

```powershell
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. The Vite development server forwards `/api` requests to the local Express API.

## Useful local addresses

- Web application: `http://127.0.0.1:5173`
- Core LMS API: `http://127.0.0.1:4000/api/v1`
- API health: `http://127.0.0.1:4000/api/v1/health`
- API readiness: `http://127.0.0.1:4000/api/v1/ready`
- AI service health: `http://127.0.0.1:8100/health`
- Mailpit inbox: `http://127.0.0.1:8025`

For the separate, guarded Phase 4 test database and its test commands, see [Testing](../testing/README.md). Do not substitute the development database for the isolated test database.
