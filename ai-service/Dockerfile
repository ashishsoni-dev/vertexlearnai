# syntax=docker/dockerfile:1
# Build with ai-service/ as the context. The base tag is pinned to Python 3.12.16.
FROM python:3.12.16-slim-bookworm AS dependencies

WORKDIR /build
COPY requirements.txt ./requirements.txt
RUN python -m pip wheel --only-binary=:all: --no-cache-dir --wheel-dir /wheels -r requirements.txt

FROM python:3.12.16-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONPATH=/app \
    AI_APP_ENV=production \
    AI_HOST=0.0.0.0 \
    AI_PORT=8100 \
    AI_LOG_LEVEL=INFO \
    AI_GEMINI_ENABLED=false \
    AI_GEMINI_TUTOR_ENABLED=false \
    AI_GEMINI_LEARNING_TOOLS_ENABLED=false \
    AI_GEMINI_TRANSCRIPTION_ENABLED=false

RUN apt-get update \
    && apt-get install --no-install-recommends -y ca-certificates ffmpeg \
    && ffmpeg -version >/dev/null \
    && ffprobe -version >/dev/null \
    && groupadd --gid 10001 app \
    && useradd --uid 10001 --gid app --create-home --shell /usr/sbin/nologin app \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt /tmp/requirements.txt
COPY --from=dependencies /wheels /wheels
RUN python -m pip install --only-binary=:all: --no-cache-dir --no-index --find-links=/wheels -r /tmp/requirements.txt \
    && rm -rf /wheels /tmp/requirements.txt
COPY --chown=app:app app ./app

USER 10001:10001
EXPOSE 8100
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8100/ready', timeout=2).read()"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100", "--workers", "1", "--no-access-log"]



# Default target for the standard FastAPI runtime.
FROM runtime AS default-runtime
