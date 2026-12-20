import { createServer } from 'node:http';
import { createApp } from './app.js';
import { databasePool } from './config/database.js';
import { env } from './config/env.js';
import { loadProxyTrust } from './config/proxy-trust.js';
import { logger } from './config/logger.js';
import { checkRedisConnection } from './config/redis.js';
import { closeCourseCache } from './config/course-cache.js';
import { closeRateLimitRedisClient } from './middleware/rate-limit.js';
import { closePlatformQueue } from './jobs/queue.js';

databasePool.on('error', (error: Error) => {
  // Avoid logging connection details or the configured database URL.
  logger.error('Unexpected idle PostgreSQL client error', { errorName: error.name });
});

const app = createApp({
  corsOrigins: env.CORS_ORIGINS,
  trustProxy: loadProxyTrust(process.env),
  ...(env.MEDIA_PLAYBACK_TOKEN_SECRET ? { mediaPlaybackTokenSecret: env.MEDIA_PLAYBACK_TOKEN_SECRET } : {}),
  readinessChecks: {
    postgres: async () => {
      await databasePool.query('SELECT 1');
    },
    redis: async () => checkRedisConnection(),
  },
});

const server = createServer(app);
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;
server.maxRequestsPerSocket = 1_000;

server.once('error', (error: Error) => {
  const errorCode = 'code' in error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
  logger.error('HTTP server failed to start', {
    errorName: error.name,
    errorCode,
  });
  void databasePool.end();
  process.exitCode = 1;
});

server.listen(env.PORT, env.HOST, () => {
  logger.info('VertexLearn AI backend is listening', {
    host: env.HOST,
    port: env.PORT,
    environment: env.NODE_ENV,
  });
});

let isShuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info('Graceful shutdown started', { signal });
  const forceCloseTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; closing active HTTP connections');
    server.closeAllConnections();
  }, 10_000);
  forceCloseTimer.unref();

  try {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await closePlatformQueue();
    await closeRateLimitRedisClient();
    await closeCourseCache();
    await databasePool.end();
    logger.info('Graceful shutdown completed');
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    logger.error('Graceful shutdown encountered an error', { errorName });
    process.exitCode = 1;
  } finally {
    clearTimeout(forceCloseTimer);
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
