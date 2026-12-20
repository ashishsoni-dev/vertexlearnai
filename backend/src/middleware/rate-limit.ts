import { createHash } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import { createClient } from 'redis';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import { getClientIp } from './client-ip.js';

type RateLimitClient = ReturnType<typeof createClient>;

const FIXED_WINDOW_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local remaining = redis.call('PTTL', KEYS[1])
return { count, remaining }
`;

let redisClient: RateLimitClient | null = null;
let redisConnection: Promise<RateLimitClient> | null = null;

async function getRateLimitRedisClient(): Promise<RateLimitClient> {
  if (redisClient?.isReady) return redisClient;
  if (redisConnection) return redisConnection;

  if (redisClient) {
    try {
      redisClient.destroy();
    } catch {
      // The old disconnected socket is no longer useful.
    }
    redisClient = null;
  }

  const client = createClient({
    url: env.REDIS_URL,
    socket: {
      connectTimeout: 2_000,
      reconnectStrategy: false,
    },
  });

  client.on('error', (error) => {
    logger.warn('Rate-limit Redis connection error', { errorName: error.name });
  });

  redisClient = client;
  redisConnection = client.connect()
    .then(() => client)
    .catch((error: unknown) => {
      redisClient = null;
      client.destroy();
      logger.error('Redis rate limiter is unavailable', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      throw new AppError(503, 'RATE_LIMIT_UNAVAILABLE', 'Request protection is temporarily unavailable. Please retry shortly.');
    })
    .finally(() => {
      redisConnection = null;
    });

  return redisConnection;
}

export function createRateLimitKey(scope: string, identity: string): string {
  const digest = createHash('sha256').update(identity).digest('hex');
  return `vertexlearn:rate-limit:${scope}:${digest}`;
}

export interface FixedWindowState {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  retryAfterSeconds: number;
}

export function toFixedWindowState(count: number, ttlMilliseconds: number, limit: number): FixedWindowState {
  const resetSeconds = Math.max(1, Math.ceil(Math.max(0, ttlMilliseconds) / 1000));
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    resetSeconds,
    retryAfterSeconds: resetSeconds,
  };
}

export async function consumeFixedWindow(
  scope: string,
  identity: string,
  limit: number,
  windowMilliseconds = 60_000,
): Promise<FixedWindowState> {
  const client = await getRateLimitRedisClient();
  try {
    const result = await client.eval(FIXED_WINDOW_SCRIPT, {
      keys: [createRateLimitKey(scope, identity)],
      arguments: [String(windowMilliseconds)],
    });

    if (!Array.isArray(result) || result.length < 2) {
      throw new Error('Redis returned an invalid rate-limit result');
    }

    return toFixedWindowState(Number(result[0]), Number(result[1]), limit);
  } catch {
    throw new AppError(503, 'RATE_LIMIT_UNAVAILABLE', 'Request protection is temporarily unavailable. Please retry shortly.');
  }
}

function setRateLimitHeaders(response: Response, state: FixedWindowState): void {
  response.setHeader('RateLimit-Limit', String(state.limit));
  response.setHeader('RateLimit-Remaining', String(state.remaining));
  response.setHeader('RateLimit-Reset', String(state.resetSeconds));
  if (!state.allowed) response.setHeader('Retry-After', String(state.retryAfterSeconds));
}



export function createIpRateLimit(
  limit: number,
  errorCode: string,
  message: string,
): RequestHandler {
  return async (request, response, next) => {
    try {
      const state = await consumeFixedWindow('auth-ip', getClientIp(request), limit);
      setRateLimitHeaders(response, state);
      if (!state.allowed) {
        next(new AppError(429, errorCode, message));
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export async function applyAuthenticatedRateLimit(
  response: Response,
  tenantId: string,
  userId: string,
): Promise<void> {
  const state = await consumeFixedWindow(`authenticated-user:${tenantId}`, userId, 100);
  setRateLimitHeaders(response, state);
  if (!state.allowed) {
    throw new AppError(429, 'RATE_LIMITED', 'You have sent too many requests. Please try again shortly.');
  }
}

export async function closeRateLimitRedisClient(): Promise<void> {
  if (redisConnection) await redisConnection.catch(() => undefined);
  if (redisClient?.isOpen) await redisClient.quit();
  else redisClient?.destroy();
  redisClient = null;
  redisConnection = null;
}
