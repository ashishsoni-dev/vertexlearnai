import { Router, type Request } from 'express';
import {
  requireAuth,
  requireCourseOwnerOrAdmin,
  requireLectureOwnerOrAdmin,
  requireModuleOwnerOrAdmin,
  requireRole,
} from '../middleware/authentication.js';
import { AppError } from '../utils/app-error.js';
import { getMyCourseRating, upsertCourseRating } from '../courses/rating.service.js';
import {
  createCourse,
  createLecture,
  createModule,
  getManagedCourseDetails,
  getPublicCourseDetails,
  listManagedCourses,
  listPendingCourses,
  listPublicCourses,
  reorderLectures,
  reorderModules,
  reviewCourse,
  updateCourse,
  updateLecture,
  updateModule,
} from '../courses/course.service.js';
import {
  courseApprovalSchema,
  courseRatingSchema,
  managedCourseListQuerySchema,
  courseCreateSchema,
  courseListQuerySchema,
  courseUpdateSchema,
  lectureCreateSchema,
  lectureUpdateSchema,
  moduleCreateSchema,
  moduleUpdateSchema,
  pendingCourseQuerySchema,
  reorderSchema,
} from '../courses/validation.js';

function getAuth(request: Request) {
  if (!request.auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
  return request.auth;
}

function ensureStudentCanRate(request: Request) {
  const auth = getAuth(request);
  if (auth.roles.includes('instructor') || auth.roles.includes('admin')) {
    throw new AppError(403, 'COURSE_RATING_NOT_ALLOWED', 'Only student accounts can rate courses.');
  }
  return auth;
}

export function createCourseRouter(): Router {
  const router = Router();

  router.get('/courses', async (request, response) => {
    const query = courseListQuerySchema.parse(request.query);
    const result = await listPublicCourses(query);
    response.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    response.status(200).json(result);
  });

  router.get('/courses/:id', async (request, response) => {
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const result = await getPublicCourseDetails(courseId);
    response.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    response.status(200).json(result);
  });

  router.get('/courses/:id/rating/me', requireAuth, requireRole('student'), async (request, response) => {
    const auth = ensureStudentCanRate(request);
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const result = await getMyCourseRating(auth.tenantId, auth.id, courseId);
    response.status(200).json(result);
  });

  router.put('/courses/:id/rating', requireAuth, requireRole('student'), async (request, response) => {
    const auth = ensureStudentCanRate(request);
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const input = courseRatingSchema.parse(request.body);
    const result = await upsertCourseRating(auth.tenantId, auth.id, courseId, input.rating);
    response.status(200).json(result);
  });

  router.post('/courses', requireAuth, requireRole('instructor'), async (request, response) => {
    const auth = getAuth(request);
    const input = courseCreateSchema.parse(request.body);
    const result = await createCourse(auth.tenantId, auth.id, input);
    response.status(201).json({ course: result });
  });

  router.get('/instructor/courses', requireAuth, requireRole('instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const query = managedCourseListQuerySchema.parse(request.query);
    const result = await listManagedCourses(auth.tenantId, auth.id, auth.roles.includes('admin'), query);
    response.status(200).json(result);
  });

  router.get('/instructor/courses/:id', requireAuth, requireRole('instructor', 'admin'), requireCourseOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const result = await getManagedCourseDetails(auth.tenantId, courseId);
    response.status(200).json(result);
  });

  router.put('/courses/:id', requireAuth, requireRole('instructor', 'admin'), requireCourseOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const input = courseUpdateSchema.parse(request.body);
    const result = await updateCourse(auth.tenantId, courseId, auth.id, auth.roles.includes('admin'), input);
    response.status(200).json({ course: result });
  });

  router.post('/courses/:id/modules', requireAuth, requireRole('instructor', 'admin'), requireCourseOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const input = moduleCreateSchema.parse(request.body);
    const result = await createModule(auth.tenantId, courseId, auth.id, auth.roles.includes('admin'), input);
    response.status(201).json({ module: result });
  });

  router.patch('/modules/:id', requireAuth, requireRole('instructor', 'admin'), requireModuleOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const moduleId = request.params.id;
    if (typeof moduleId !== 'string') throw new AppError(400, 'INVALID_MODULE_ID', 'A single module ID is required.');
    const input = moduleUpdateSchema.parse(request.body);
    const result = await updateModule(auth.tenantId, moduleId, auth.id, auth.roles.includes('admin'), input);
    response.status(200).json({ module: result });
  });

  router.put('/courses/:id/modules/order', requireAuth, requireRole('instructor', 'admin'), requireCourseOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const { ordered_ids: orderedIds } = reorderSchema.parse(request.body);
    await reorderModules(auth.tenantId, courseId, auth.id, auth.roles.includes('admin'), orderedIds);
    response.status(204).end();
  });

  router.post('/modules/:id/lectures', requireAuth, requireRole('instructor', 'admin'), requireModuleOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const moduleId = request.params.id;
    if (typeof moduleId !== 'string') throw new AppError(400, 'INVALID_MODULE_ID', 'A single module ID is required.');
    const input = lectureCreateSchema.parse(request.body);
    const result = await createLecture(auth.tenantId, moduleId, auth.id, auth.roles.includes('admin'), input);
    response.status(201).json({ lecture: result });
  });

  router.patch('/lectures/:id', requireAuth, requireRole('instructor', 'admin'), requireLectureOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const lectureId = request.params.id;
    if (typeof lectureId !== 'string') throw new AppError(400, 'INVALID_LECTURE_ID', 'A single lecture ID is required.');
    const input = lectureUpdateSchema.parse(request.body);
    const result = await updateLecture(auth.tenantId, lectureId, auth.id, auth.roles.includes('admin'), input);
    response.status(200).json({ lecture: result });
  });

  router.put('/modules/:id/lectures/order', requireAuth, requireRole('instructor', 'admin'), requireModuleOwnerOrAdmin('id'), async (request, response) => {
    const auth = getAuth(request);
    const moduleId = request.params.id;
    if (typeof moduleId !== 'string') throw new AppError(400, 'INVALID_MODULE_ID', 'A single module ID is required.');
    const { ordered_ids: orderedIds } = reorderSchema.parse(request.body);
    await reorderLectures(auth.tenantId, moduleId, auth.id, auth.roles.includes('admin'), orderedIds);
    response.status(204).end();
  });

  router.get('/admin/courses/pending', requireAuth, requireRole('admin'), async (request, response) => {
    const auth = getAuth(request);
    const query = pendingCourseQuerySchema.parse(request.query);
    const result = await listPendingCourses(auth.tenantId, query.page, query.limit);
    response.status(200).json(result);
  });

  router.post('/courses/:id/approve', requireAuth, requireRole('admin'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = request.params.id;
    if (typeof courseId !== 'string') throw new AppError(400, 'INVALID_COURSE_ID', 'A single course ID is required.');
    const input = courseApprovalSchema.parse(request.body);
    const result = await reviewCourse(auth.tenantId, courseId, auth.id, input.decision, input.comment);
    response.status(200).json({ course: result });
  });

  return router;
}
