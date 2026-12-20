import { Router } from 'express';
import type { RequestHandler } from 'express';
import { logger } from '../config/logger.js';

export interface ReadinessChecks {
  postgres: () => Promise<void>;
  redis: () => Promise<void>;
}

export function createHealthRouter(checks: ReadinessChecks): Router {
  const router = Router();

  // Liveness: confirms that the Node process and HTTP application are responding.
  router.get('/health', (_request, response) => {
    response.status(200).json({
      status: 'ok',
      service: 'vertexlearn-ai-api',
      timestamp: new Date().toISOString(),
      requestId: response.locals.requestId,
    });
  });

  // Readiness: confirms that the dependencies required by the API are reachable.
  const readinessHandler: RequestHandler = async (_request, response) => {
    const [postgresResult, redisResult] = await Promise.allSettled([
      checks.postgres(),
      checks.redis(),
    ]);

    const dependencies = {
      postgres: postgresResult.status === 'fulfilled' ? 'ok' : 'unavailable',
      redis: redisResult.status === 'fulfilled' ? 'ok' : 'unavailable',
    } as const;

    const ready = dependencies.postgres === 'ok' && dependencies.redis === 'ok';

    if (!ready) {
      logger.warn('API readiness check failed', {
        requestId: response.locals.requestId,
        dependencies,
      });
    }

    response.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      dependencies,
      requestId: response.locals.requestId,
    });
  };

  router.get('/ready', readinessHandler);

  return router;
}
