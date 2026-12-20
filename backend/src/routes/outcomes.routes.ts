import { Router, type Request } from 'express';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import {
  getCertificatePdf,
  getMyRecommendations,
  getMyStreak,
  listMyBadges,
  listMyCertificates,
} from '../outcomes/outcomes.service.js';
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

export function createOutcomesRouter(): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  router.get('/certificates/me', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const result = await listMyCertificates(auth.tenantId, auth.id);
    response.status(200).json({
      ...result,
      certificate_issuance_enabled: true,
    });
  });

  router.get('/certificates/:id/download', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const certificateId = getId(request.params.id, 'certificate ID');
    const pdf = await getCertificatePdf(auth.tenantId, auth.id, certificateId);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="${pdf.fileName}"`);
    response.setHeader('Content-Length', pdf.bytes.length);
    response.status(200).end(pdf.bytes);
  });

  router.get('/users/me/badges', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await listMyBadges(auth.tenantId, auth.id));
  });

  router.get('/users/me/streak', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await getMyStreak(auth.tenantId, auth.id));
  });

  router.get('/recommendations/me', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await getMyRecommendations(auth.tenantId, auth.id));
  });

  return router;
}
