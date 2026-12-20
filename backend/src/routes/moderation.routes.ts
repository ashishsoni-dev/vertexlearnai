import { Router, type Request } from 'express';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import {
  createDiscussionPostReport,
  listModerationReports,
  reviewContentReport,
} from '../moderation/moderation.service.js';
import {
  discussionPostReportCreateSchema,
  moderationReportListQuerySchema,
  moderationReportReviewSchema,
} from '../moderation/validation.js';
import { resourceIdSchema } from '../learning/validation.js';
import { AppError } from '../utils/app-error.js';

function getAuth(request: Request) {
  if (!request.auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
  return request.auth;
}

function getId(value: string | string[] | undefined, label: string): string {
  if (typeof value !== 'string') throw new AppError(400, 'INVALID_RESOURCE_ID', `A single ${label} is required.`);
  return resourceIdSchema.parse(value);
}

export function createModerationRouter(): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  router.post(
    '/courses/:courseId/discussions/:threadId/posts/:postId/reports',
    requireAuth,
    requireRole('student', 'instructor'),
    async (request, response) => {
      const auth = getAuth(request);
      const courseId = getId(request.params.courseId, 'course ID');
      const threadId = getId(request.params.threadId, 'discussion thread ID');
      const postId = getId(request.params.postId, 'discussion post ID');
      const input = discussionPostReportCreateSchema.parse(request.body);
      response.status(201).json(await createDiscussionPostReport(
        auth.tenantId,
        courseId,
        threadId,
        postId,
        auth.id,
        auth.roles,
        input,
      ));
    },
  );

  router.get('/moderation/reports', requireAuth, requireRole('instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const query = moderationReportListQuerySchema.parse(request.query);
    response.status(200).json(await listModerationReports(auth.tenantId, auth.id, auth.roles, query));
  });

  router.patch('/moderation/reports/:reportId', requireAuth, requireRole('instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const reportId = getId(request.params.reportId, 'report ID');
    const input = moderationReportReviewSchema.parse(request.body);
    response.status(200).json(await reviewContentReport(auth.tenantId, reportId, auth.id, auth.roles, input));
  });

  return router;
}
