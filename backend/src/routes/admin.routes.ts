import { Router, type Request } from 'express';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import { updateUserRole, listAdminUsers, setUserSuspended } from '../admin/admin.service.js';
import { listModerationReports } from '../moderation/moderation.service.js';
import { moderationReportListQuerySchema } from '../moderation/validation.js';
import { adminRoleUpdateSchema, adminUserQuerySchema, adminUserStatusSchema } from '../admin/validation.js';
import { AppError } from '../utils/app-error.js';

function getAuth(request: Request) {
  if (!request.auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
  return request.auth;
}

export function createAdminRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));

  router.get('/users', async (request, response) => {
    const auth = getAuth(request);
    const query = adminUserQuerySchema.parse(request.query);
    const result = await listAdminUsers(auth.tenantId, query);
    response.status(200).json(result);
  });

  router.put('/users/:id/role', async (request, response) => {
    const auth = getAuth(request);
    const userId = request.params.id;
    if (typeof userId !== 'string') throw new AppError(400, 'INVALID_USER_ID', 'A single user ID is required.');
    const input = adminRoleUpdateSchema.parse(request.body);
    const result = await updateUserRole(auth.tenantId, userId, auth.id, input.role, input.action);
    response.status(200).json({ user: result });
  });

  router.put('/users/:id/suspend', async (request, response) => {
    const auth = getAuth(request);
    const userId = request.params.id;
    if (typeof userId !== 'string') throw new AppError(400, 'INVALID_USER_ID', 'A single user ID is required.');
    const input = adminUserStatusSchema.parse(request.body);
    const result = await setUserSuspended(auth.tenantId, userId, auth.id, input.suspended);
    response.status(200).json({ user: result });
  });

  router.get('/moderation/flagged-posts', async (request, response) => {
    response.setHeader('Cache-Control', 'private, no-store');
    const auth = getAuth(request);
    const query = moderationReportListQuerySchema.parse(request.query);
    response.status(200).json(await listModerationReports(auth.tenantId, auth.id, auth.roles, query));
  });

  return router;
}
