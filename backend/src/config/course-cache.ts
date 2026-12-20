import { createClient } from 'redis';
import { env } from './env.js';
import { logger } from './logger.js';

type CacheClient = ReturnType<typeof createClient>;

export const COURSE_CACHE_TTL_SECONDS = 300;

let cacheClient: CacheClient | null = null;
let connection: Promise<CacheClient> | null = null;

async function getClient(): Promise<CacheClient | null> {
  if (cacheClient?.isReady) return cacheClient;
  if (connection) {
    try {
      return await connection;
    } catch {
      return null;
    }
  }

  const client = createClient({
    url: env.REDIS_URL,
    socket: { connectTimeout: 2_000, reconnectStrategy: false },
  });
  client.on('error', (error) => {
    logger.warn('Course cache connection error', { errorName: error.name });
  });
  cacheClient = client;
  connection = client.connect()
    .then(() => client)
    .catch((error: unknown) => {
      cacheClient = null;
      client.destroy();
      logger.warn('Course cache is unavailable; database reads will be used', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      throw error;
    })
    .finally(() => {
      connection = null;
    });

  try {
    return await connection;
  } catch {
    return null;
  }
}

function versionKey(tenantId: string): string {
  return `vertexlearn:course-cache:version:${tenantId}`;
}

function dataKey(tenantId: string, key: string, version: string): string {
  return `vertexlearn:course-cache:${tenantId}:${version}:${key}`;
}

export async function getCourseCache<T>(tenantId: string, key: string): Promise<T | null> {
  const client = await getClient();
  if (!client) return null;

  try {
    const version = (await client.get(versionKey(tenantId))) ?? '0';
    const value = await client.get(dataKey(tenantId, key, version));
    return value ? JSON.parse(value) as T : null;
  } catch (error) {
    logger.warn('Course cache read failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    return null;
  }
}

export async function setCourseCache(
  tenantId: string,
  key: string,
  value: unknown,
  seconds = COURSE_CACHE_TTL_SECONDS,
): Promise<void> {
  const client = await getClient();
  if (!client) return;

  try {
    const version = (await client.get(versionKey(tenantId))) ?? '0';
    await client.set(dataKey(tenantId, key, version), JSON.stringify(value), { EX: seconds });
  } catch (error) {
    logger.warn('Course cache write failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}

export async function invalidateCourseCache(tenantId: string): Promise<void> {
  const client = await getClient();
  if (!client) return;

  try {
    await client.incr(versionKey(tenantId));
  } catch (error) {
    logger.warn('Course cache invalidation failed', {
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}

export async function closeCourseCache(): Promise<void> {
  if (cacheClient?.isOpen) await cacheClient.quit();
  cacheClient = null;
  connection = null;
}
