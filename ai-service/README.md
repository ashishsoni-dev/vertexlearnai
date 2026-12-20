# Private AI service

This folder contains the Python 3.12 and FastAPI service used by VertexLearn AI. The Express backend calls it over a private server-to-server connection. The browser must not call this service directly.

## Run locally

Follow the [local development guide](../docs/development/SETUP.md) to prepare the environment and start the services.

From this folder:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8100
```

The local health endpoint is `http://127.0.0.1:8100/health`.

## Important

- Keep the internal service token private and set the same value in the backend and this service.
- Keep all Gemini flags set to `false`. Live provider use is not enabled for the current Phase 4 work.
- Use synthetic test data. Do not send real learner records or private course material to Gemini Free.
- The backend's Drizzle migrations remain the only way to create or change shared database tables. This service does not run migrations.

For commands and test boundaries, see [Testing](../docs/testing/README.md).
