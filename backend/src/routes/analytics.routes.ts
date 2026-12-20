import { Router } from 'express';
import { analyticsDefinitionsPending } from '../analytics/analytics.service.js';
import { requireAuth, requireCourseOwnerOrAdmin, requireRole } from '../middleware/authentication.js';

export function createAnalyticsRouter(): Router {
  const router = Router();

  router.get('/admin/analytics/overview', requireAuth, requireRole('admin'), () => {
    analyticsDefinitionsPending();
  });

  router.get('/courses/:courseId/analytics', requireAuth, requireCourseOwnerOrAdmin('courseId'), () => {
    analyticsDefinitionsPending();
  });

  return router;
}
