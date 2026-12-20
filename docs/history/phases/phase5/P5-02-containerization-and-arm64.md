# P5-02 — Production containerization and ARM64

**Status:** AMD64 and ARM64 images built locally; non-root identities verified; ARM64 Node/Python/FFmpeg commands passed; FastAPI ARM64 health/readiness passed under Docker Desktop emulation. Express API and BullMQ worker ARM64 runtime checks remain pending. Native OCI A1 runtime remains unverified.

## Scope

This task adds production build targets for the existing Core LMS API, the separate BullMQ worker and the private FastAPI service. It does not change product behavior, deploy infrastructure, publish images, run migrations, enable providers or expose the AI service publicly.

## Build targets

| Image | Dockerfile target | Runtime | Health check |
|---|---|---|---|
| Core API | `backend/Dockerfile` target `api` (default) | Node 24.23.0, non-root `node` user | Express `/api/v1/ready` |
| BullMQ worker | `backend/Dockerfile` target `worker` | Same Node build and production dependencies as API | Main process liveness + Redis `PING`; no listener is exposed |
| AI service | `ai-service/Dockerfile` | Python 3.12.16, non-root UID/GID 10001 | FastAPI `/ready` |

The backend API and worker are built from one backend source and one TypeScript compilation stage. Production runtime layers contain only compiled output and production dependencies. Drizzle migrations remain a separately controlled release operation; no container starts migrations automatically.

The AI image installs FFmpeg/FFprobe for the existing audio-extraction path. Dependency wheels are required for the selected target architecture; the image build fails rather than silently compiling an unreviewed source dependency. All Gemini flags are explicitly disabled in the image defaults. The service remains private; `EXPOSE 8100` is image metadata and must not be translated into a public host port mapping.

## Security and image boundaries

- No secrets are accepted as Docker build arguments or copied into layers.
- Both build contexts use strict allow-lists: only the manifests, application source and the worker health probe required by each Dockerfile are sent to the Docker builder. `.env` files, developer configs, tests, documentation, local caches and untracked files are excluded by default.
- API and worker run as the built-in non-root `node` user. FastAPI runs as UID/GID 10001.
- API listens on `0.0.0.0:4000` inside its container. The deployment network must expose it only through the approved NGINX boundary.
- FastAPI listens on `0.0.0.0:8100` inside the private container network only. Do not use `-p` for the AI service.
- Gmail is disabled in the image. The production SMTP hostname/port are set only because the production validator requires those fixed values even while email is disabled; the SMTP authentication mode is intentionally left to the application safe default (`none`) rather than declared in Docker `ENV`. No credentials are included.
- Gemini and transcription feature flags stay false. Runtime secrets and account-verified settings must be injected at deployment, not baked into an image.
- Health checks do not print credentials or connection strings. `/ready` must not be treated as proof that provider integrations are enabled or functional.
- Base image tags are version-pinned (`node:24.23.0-bookworm-slim`, `python:3.12.16-slim-bookworm`). Release records must still capture the resolved image digests.

## Local build and architecture verification

Run the commands in `PHASE5_DEVELOPMENT_PROMPT_v1.0` or the P5 handover from the repository root to build API, worker and AI images for `linux/amd64` and `linux/arm64`. Builds use `--load`; no registry push occurs.

Owner-run evidence received 5 December 2026:

- All three `linux/amd64` images built successfully.
- All three `linux/arm64` images built successfully.
- `docker image inspect` reported `linux/arm64` and non-root users `node`, `node`, `10001:10001`.
- ARM64 Node reported `process.arch=arm64`; Python reported `aarch64`; FFmpeg reported an ARM64 build.
- FastAPI ARM64 container reached Docker health `healthy`; `/health` returned `ok` and `/ready` returned `ready` after the 30-second startup allowance.
- Docker Desktop host is AMD64 and used ARM64 emulation. This is not native OCI A1 runtime proof.

## Disposable API/worker runtime smoke

After all six local images have been built and the FastAPI ARM64 health test passes, run from the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\P5-02-runtime-smoke.ps1
```

The script:

- verifies the three ARM64 images and non-root users;
- starts an internal-only Docker network (no external egress), ephemeral PostgreSQL on tmpfs, and empty non-persistent Redis;
- starts the private FastAPI service, Express API and BullMQ worker as ARM64 containers;
- checks Docker health for all three application services and private API-to-AI DNS/HTTP connectivity;
- generates temporary test-only secrets in process memory and never prints them;
- performs no migrations, writes no persistent database volume, publishes no ports, invokes no external provider, and removes all smoke containers/network on completion (including on failure after printing bounded service logs).

A passing run demonstrates local Docker Desktop ARM64-emulated startup and dependency connectivity only. It does not prove execution on Oracle A1 hardware or deployed production readiness.

## Remaining acceptance limits

Before P5-05 deployment, run the images on actual OCI A1 hardware and verify:

- backend API and worker startup/readiness with private PostgreSQL, Redis and FastAPI connectivity;
- Python ARM64 wheels/native dependencies and FFmpeg/FFprobe execution;
- audio processing memory/CPU/disk headroom and sequential job behavior;
- container non-root permissions and graceful shutdown;
- image digests and resolved base-image digests for the release record.

Do not build with secrets in `--build-arg`, do not run migrations during image startup, do not run `docker push`, and do not add Kubernetes or other infrastructure in this task. Hosted CI remains disabled until P5-03 account budget/stop controls are verified.
