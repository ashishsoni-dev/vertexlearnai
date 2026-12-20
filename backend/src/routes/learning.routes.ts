import { Router, type Request } from 'express';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import {
  createLectureBookmark,
  createLectureNote,
  enrollInCourse,
  listBookmarksForLecture,
  listMyBookmarks,
  listMyEnrollments,
  listMyNotes,
  listNotesForLecture,
  updateLectureProgress,
} from '../learning/learning.service.js';
import {
  lectureBookmarkSchema,
  lectureNoteSchema,
  lectureProgressSchema,
  resourceIdSchema,
} from '../learning/validation.js';
import { AppError } from '../utils/app-error.js';
import { issueLecturePlaybackToken } from '../media/playback.service.js';
import { isValidPlaybackTokenSecret } from '../media/playback-token.js';

function getAuth(request: Request) {
  if (!request.auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
  return request.auth;
}

function getId(value: string | string[] | undefined, label: string): string {
  if (typeof value !== 'string') throw new AppError(400, 'INVALID_RESOURCE_ID', `A single ${label} is required.`);
  return resourceIdSchema.parse(value);
}

export interface LearningRouterOptions {
  playbackTokenSecret?: string;
}

export function createLearningRouter(options: LearningRouterOptions = {}): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/courses/:id/enroll', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.id, 'course ID');
    const result = await enrollInCourse(auth.tenantId, auth.id, courseId);
    response.status(result.created ? 201 : 200).json(result);
  });

  router.get('/enrollments/me', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await listMyEnrollments(auth.tenantId, auth.id));
  });

  router.post('/lectures/:id/playback-token', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const lectureId = getId(request.params.id, 'lecture ID');
    const playbackTokenSecret = options.playbackTokenSecret;
    if (!isValidPlaybackTokenSecret(playbackTokenSecret)) {
      throw new AppError(503, 'PLAYBACK_NOT_CONFIGURED', 'Lecture playback is not configured.');
    }
    const playback = await issueLecturePlaybackToken(auth.tenantId, auth.id, lectureId, playbackTokenSecret);
    response.status(200).json(playback);
  });

  router.post('/lectures/:id/progress', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const lectureId = getId(request.params.id, 'lecture ID');
    const input = lectureProgressSchema.parse(request.body);
    const progress = await updateLectureProgress(auth.tenantId, auth.id, lectureId, input);
    response.status(200).json({ progress });
  });

  router.get('/notes/me', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await listMyNotes(auth.tenantId, auth.id));
  });

  router.get('/bookmarks/me', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await listMyBookmarks(auth.tenantId, auth.id));
  });

  router.get('/lectures/:id/notes', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const lectureId = getId(request.params.id, 'lecture ID');
    response.status(200).json(await listNotesForLecture(auth.tenantId, auth.id, lectureId));
  });

  router.post('/lectures/:id/notes', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const lectureId = getId(request.params.id, 'lecture ID');
    const input = lectureNoteSchema.parse(request.body);
    const note = await createLectureNote(auth.tenantId, auth.id, lectureId, input);
    response.status(201).json({ note });
  });

  router.get('/lectures/:id/bookmarks', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const lectureId = getId(request.params.id, 'lecture ID');
    response.status(200).json(await listBookmarksForLecture(auth.tenantId, auth.id, lectureId));
  });

  router.post('/lectures/:id/bookmarks', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const lectureId = getId(request.params.id, 'lecture ID');
    const input = lectureBookmarkSchema.parse(request.body);
    const result = await createLectureBookmark(auth.tenantId, auth.id, lectureId, input);
    response.status(result.created ? 201 : 200).json(result);
  });

  return router;
}
