import { Router, type Request } from 'express';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import {
  createCourseAnnouncement,
  dismissNotification,
  listCourseAnnouncements,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../communications/communication.service.js';
import {
  announcementCreateSchema,
  communicationListQuerySchema,
  notificationListQuerySchema,
} from '../communications/validation.js';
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

export function createCommunicationRouter(): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/courses/:courseId/announcements', requireAuth, requireRole('instructor'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    const input = announcementCreateSchema.parse(request.body);
    const result = await createCourseAnnouncement(
      auth.tenantId,
      courseId,
      auth.id,
      input,
    );
    response.status(201).json(result);
  });

  router.get('/courses/:courseId/announcements', requireAuth, requireRole('student', 'instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    const query = communicationListQuerySchema.parse(request.query);
    response.status(200).json(await listCourseAnnouncements(
      auth.tenantId,
      courseId,
      auth.id,
      auth.roles,
      query,
    ));
  });

  router.get('/notifications/me', requireAuth, async (request, response) => {
    const auth = getAuth(request);
    const query = notificationListQuerySchema.parse(request.query);
    response.status(200).json(await listMyNotifications(auth.tenantId, auth.id, query));
  });

  router.patch('/notifications/:id/read', requireAuth, async (request, response) => {
    const auth = getAuth(request);
    const notificationId = getId(request.params.id, 'notification ID');
    response.status(200).json(await markNotificationRead(auth.tenantId, auth.id, notificationId));
  });

  router.post('/notifications/read-all', requireAuth, async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await markAllNotificationsRead(auth.tenantId, auth.id));
  });

  router.delete('/notifications/:id', requireAuth, async (request, response) => {
    const auth = getAuth(request);
    const notificationId = getId(request.params.id, 'notification ID');
    response.status(200).json(await dismissNotification(auth.tenantId, auth.id, notificationId));
  });

  return router;
}
