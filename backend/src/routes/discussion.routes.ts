import { Router, type Request } from 'express';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import {
  createDiscussionReply,
  createDiscussionThread,
  getCourseDiscussionThread,
  listCourseDiscussionThreads,
} from '../discussions/discussion.service.js';
import {
  discussionListQuerySchema,
  discussionReplyCreateSchema,
  discussionThreadCreateSchema,
} from '../discussions/validation.js';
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

export function createDiscussionRouter(): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  router.get('/courses/:courseId/discussions', requireAuth, requireRole('student', 'instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    const query = discussionListQuerySchema.parse(request.query);
    response.status(200).json(await listCourseDiscussionThreads(auth.tenantId, courseId, auth.id, auth.roles, query));
  });

  router.post('/courses/:courseId/discussions', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    const input = discussionThreadCreateSchema.parse(request.body);
    response.status(201).json(await createDiscussionThread(auth.tenantId, courseId, auth.id, auth.roles, input));
  });

  router.get('/courses/:courseId/discussions/:threadId', requireAuth, requireRole('student', 'instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    const threadId = getId(request.params.threadId, 'discussion thread ID');
    const query = discussionListQuerySchema.parse(request.query);
    response.status(200).json(await getCourseDiscussionThread(auth.tenantId, courseId, threadId, auth.id, auth.roles, query));
  });

  router.post('/courses/:courseId/discussions/:threadId/posts', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    const threadId = getId(request.params.threadId, 'discussion thread ID');
    const input = discussionReplyCreateSchema.parse(request.body);
    response.status(201).json(await createDiscussionReply(auth.tenantId, courseId, threadId, auth.id, auth.roles, input));
  });

  return router;
}
