# syntax=docker/dockerfile:1
# Build from backend/ with --target api or --target worker.
# Versioned official Node base image; final image digests are recorded at release.
FROM node:24.23.0-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json ./
COPY src ./src
RUN npm run build \
    && npm prune --omit=dev --no-audit --no-fund

# The worker health probe checks the main process and Redis without exposing a port.
FROM node:24.23.0-bookworm-slim AS worker
ENV NODE_ENV=production \
    AI_SERVICE_URL=http://ai-service:8100 \
    MAIL_SMTP_ENABLED=false \
    MAIL_SMTP_HOST=smtp.gmail.com \
    MAIL_SMTP_PORT=587
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/package-lock.json ./package-lock.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node docker/worker-healthcheck.mjs ./worker-healthcheck.mjs
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "worker-healthcheck.mjs"]
CMD ["node", "dist/jobs/worker-main.js"]


# Default target: API. The worker is built explicitly with --target worker.
FROM node:24.23.0-bookworm-slim AS api
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    AI_SERVICE_URL=http://ai-service:8100 \
    MAIL_SMTP_ENABLED=false \
    MAIL_SMTP_HOST=smtp.gmail.com \
    MAIL_SMTP_PORT=587
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/package-lock.json ./package-lock.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/v1/ready', { signal: AbortSignal.timeout(2000) }).then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "dist/server.js"]
