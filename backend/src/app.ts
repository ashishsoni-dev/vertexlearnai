import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { ReadinessChecks } from './routes/health.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createCourseRouter } from './routes/course.routes.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createLearningRouter } from './routes/learning.routes.js';
import { createAssessmentRouter } from './routes/assessment.routes.js';
import { createOutcomesRouter } from './routes/outcomes.routes.js';
import { createCommunicationRouter } from './routes/communication.routes.js';
import { createDiscussionRouter } from './routes/discussion.routes.js';
import { createModerationRouter } from './routes/moderation.routes.js';
import { createAnalyticsRouter } from './routes/analytics.routes.js';
import { createAiRouter } from './routes/ai.routes.js';
import type { AiServiceClient } from './ai/ai-service-client.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFoundHandler } from './middleware/not-found.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { requestLogger } from './middleware/request-logger.js';

export interface CreateAppOptions {
  corsOrigins: string[];
  /** Exact peer IP for a conventional proxy; false disables Express proxy trust. */
  trustProxy?: string | boolean;
  readinessChecks: ReadinessChecks;
  mediaPlaybackTokenSecret?: string;
  aiServiceClient?: Pick<AiServiceClient,
    'startTutorSession' | 'sendTutorMessage' | 'setTutorMode' |
    'summarizeLecture' | 'generateFlashcards' | 'generateQuizDraft' |
    'getModuleMastery' | 'getEmbeddingRecommendations'
  >;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();
  const allowedOrigins = new Set(options.corsOrigins);

  app.disable('x-powered-by');
  // Local development trusts loopback only. Railway explicitly disables Express
  // proxy trust and reads the edge-provided X-Real-IP separately for client IPs.
  app.set('trust proxy', options.trustProxy ?? 'loopback');
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        callback(null, origin === undefined || allowedOrigins.has(origin));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'],
      maxAge: 600,
    }),
  );
  app.use(requestLogger);
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_request, response) => {
    response.status(200).json({
      name: 'VertexLearn AI Core LMS API',
      apiPrefix: '/api/v1',
      health: '/api/v1/health',
      readiness: '/api/v1/ready',
    });
  });

  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/admin', createAdminRouter());
  app.use('/api/v1', createCourseRouter());
  app.use('/api/v1', createLearningRouter(
    options.mediaPlaybackTokenSecret ? { playbackTokenSecret: options.mediaPlaybackTokenSecret } : {},
  ));
  app.use('/api/v1', createAssessmentRouter());
  app.use('/api/v1', createOutcomesRouter());
  app.use('/api/v1', createCommunicationRouter());
  app.use('/api/v1', createDiscussionRouter());
  app.use('/api/v1', createModerationRouter());
  app.use('/api/v1', createAnalyticsRouter());
  app.use('/api/v1', createAiRouter(options.aiServiceClient));
  app.use('/api/v1', createHealthRouter(options.readinessChecks));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
