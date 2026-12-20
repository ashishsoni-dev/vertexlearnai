import { databasePool } from '../config/database.js';
import { logger } from '../config/logger.js';
import { createPlatformWorker } from './worker.js';

const worker = createPlatformWorker();
let isShuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('Platform worker shutdown started', { signal });
  try {
    await worker.close();
    await databasePool.end();
    logger.info('Platform worker shutdown completed');
  } catch (error) {
    logger.error('Platform worker shutdown failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    process.exitCode = 1;
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await worker.waitUntilReady();
  logger.info('VertexLearn AI platform worker is running');
} catch (error) {
  logger.error('Platform worker could not connect to Redis', {
    errorName: error instanceof Error ? error.name : 'UnknownError',
  });
  await shutdown('SIGTERM');
  process.exitCode = 1;
}
