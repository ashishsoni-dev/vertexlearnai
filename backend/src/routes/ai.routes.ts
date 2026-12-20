import { and, desc, eq } from 'drizzle-orm';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import {
  aiChatMessages,
  aiChatSessions,
  courses,
  enrollments,
  lectures,
  modules,
} from '../db/schema/index.js';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import { aiServiceClient, type AiServiceClient, type ExplanationMode } from '../ai/ai-service-client.js';
import { AppError } from '../utils/app-error.js';

const explanationModeSchema = z.enum(['beginner', 'intermediate', 'advanced']);
const resourceIdSchema = z.string().uuid();
const startSessionSchema = z.object({
  course_id: resourceIdSchema,
  mode: explanationModeSchema.default('intermediate'),
}).strict();
const sendMessageSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  module_id: resourceIdSchema.optional(),
  lecture_id: resourceIdSchema.optional(),
}).strict();
const setModeSchema = z.object({ mode: explanationModeSchema }).strict();
const sessionsQuerySchema = z.object({ course_id: resourceIdSchema }).strict();
const emptyLearningToolBodySchema = z.object({}).strict();
const flashcardRequestSchema = z.object({ card_count: z.number().int().min(1).max(30).default(10) }).strict();
const quizDraftRequestSchema = z.object({ question_count: z.number().int().min(5).max(10).default(5) }).strict();
const embeddingRecommendationsRequestSchema = z.object({ top_k: z.number().int().min(1).max(5).default(3) }).strict();

function getAuth(request: Request) {
  if (!request.auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
  return request.auth;
}

function getActorRole(request: Request): 'student' | 'instructor' {
  const auth = getAuth(request);
  // `auth.role` is selected from current database assignments with Admin priority.
  // Do not let a multi-role Admin borrow a Student/Instructor role for AI access.
  if (auth.role === 'admin') {
    throw new AppError(403, 'AI_ACCESS_DENIED', 'Admin accounts cannot access the AI Tutor.');
  }
  if (auth.role !== 'student' && auth.role !== 'instructor') {
    throw new AppError(403, 'AI_ACCESS_DENIED', 'Student or Instructor access is required.');
  }
  return auth.role;
}

function getRequestId(response: { locals: Record<string, unknown> }): string {
  const requestId = response.locals.requestId;
  if (typeof requestId !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(requestId)) {
    throw new AppError(503, 'REQUEST_CONTEXT_UNAVAILABLE', 'The request could not be processed safely.');
  }
  return requestId;
}

async function assertCourseReadAccess(
  tenantId: string,
  userId: string,
  role: 'student' | 'instructor',
  courseId: string,
): Promise<void> {
  const [course] = await db
    .select({ id: courses.id, instructorId: courses.instructorId, status: courses.status })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.tenantId, tenantId)))
    .limit(1);

  if (!course) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested course was not found.');

  if (role === 'instructor') {
    if (course.instructorId !== userId) {
      throw new AppError(403, 'AI_ACCESS_DENIED', 'You do not have access to this course.');
    }
    return;
  }

  if (course.status !== 'approved') {
    throw new AppError(403, 'AI_ACCESS_DENIED', 'You do not have access to this course.');
  }

  const [enrollment] = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(
      eq(enrollments.tenantId, tenantId),
      eq(enrollments.userId, userId),
      eq(enrollments.courseId, courseId),
    ))
    .limit(1);

  if (!enrollment) throw new AppError(403, 'AI_ACCESS_DENIED', 'You do not have access to this course.');
}

async function getOwnedSession(tenantId: string, userId: string, sessionId: string) {
  const [session] = await db
    .select({
      id: aiChatSessions.id,
      courseId: aiChatSessions.courseId,
      mode: aiChatSessions.mode,
      createdAt: aiChatSessions.createdAt,
      updatedAt: aiChatSessions.updatedAt,
    })
    .from(aiChatSessions)
    .where(and(
      eq(aiChatSessions.id, sessionId),
      eq(aiChatSessions.tenantId, tenantId),
      eq(aiChatSessions.userId, userId),
    ))
    .limit(1);

  if (!session) throw new AppError(404, 'AI_SESSION_NOT_FOUND', 'The requested AI session was not found.');
  return session;
}

async function resolveOptionalResourceScope(
  tenantId: string,
  courseId: string,
  moduleId?: string,
  lectureId?: string,
): Promise<{ moduleId?: string; lectureId?: string }> {
  let resolvedModuleId = moduleId;

  if (lectureId) {
    const [lecture] = await db
      .select({ id: lectures.id, moduleId: lectures.moduleId })
      .from(lectures)
      .innerJoin(modules, and(
        eq(modules.id, lectures.moduleId),
        eq(modules.tenantId, lectures.tenantId),
      ))
      .where(and(
        eq(lectures.id, lectureId),
        eq(lectures.tenantId, tenantId),
        eq(modules.courseId, courseId),
      ))
      .limit(1);

    if (!lecture) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'The selected lecture was not found in this course.');
    if (resolvedModuleId && resolvedModuleId !== lecture.moduleId) {
      throw new AppError(400, 'AI_RESOURCE_SCOPE_INVALID', 'The selected lecture does not belong to the selected module.');
    }
    resolvedModuleId = lecture.moduleId;
  }

  if (resolvedModuleId) {
    const [module] = await db
      .select({ id: modules.id })
      .from(modules)
      .where(and(
        eq(modules.id, resolvedModuleId),
        eq(modules.tenantId, tenantId),
        eq(modules.courseId, courseId),
      ))
      .limit(1);
    if (!module) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'The selected module was not found in this course.');
  }

  return {
    ...(resolvedModuleId ? { moduleId: resolvedModuleId } : {}),
    ...(lectureId ? { lectureId } : {}),
  };
}

async function resolveLectureCourseScope(tenantId: string, lectureId: string): Promise<{ courseId: string; moduleId: string; lectureId: string }> {
  const [row] = await db
    .select({ lectureId: lectures.id, moduleId: lectures.moduleId, courseId: modules.courseId })
    .from(lectures)
    .innerJoin(modules, and(
      eq(modules.id, lectures.moduleId),
      eq(modules.tenantId, lectures.tenantId),
    ))
    .where(and(eq(lectures.id, lectureId), eq(lectures.tenantId, tenantId)))
    .limit(1);
  if (!row) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'The selected lecture was not found.');
  return { courseId: row.courseId, moduleId: row.moduleId, lectureId: row.lectureId };
}

async function resolveModuleCourseScope(tenantId: string, moduleId: string): Promise<{ courseId: string; moduleId: string }> {
  const [row] = await db
    .select({ courseId: modules.courseId, moduleId: modules.id })
    .from(modules)
    .where(and(eq(modules.id, moduleId), eq(modules.tenantId, tenantId)))
    .limit(1);
  if (!row) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'The selected module was not found.');
  return { courseId: row.courseId, moduleId: row.moduleId };
}

function createTrustedContext(
  request: Request,
  courseId: string,
  requestId: string,
  scope: { moduleId?: string; lectureId?: string } = {},
) {
  const auth = getAuth(request);
  const role = getActorRole(request);
  return {
    tenant_id: auth.tenantId,
    user_id: auth.id,
    role,
    course_id: courseId,
    ...(scope.moduleId ? { module_id: scope.moduleId } : {}),
    ...(scope.lectureId ? { lecture_id: scope.lectureId } : {}),
    request_id: requestId,
  };
}

export function createAiRouter(service: Pick<AiServiceClient,
  'startTutorSession' | 'sendTutorMessage' | 'setTutorMode' |
  'summarizeLecture' | 'generateFlashcards' | 'generateQuizDraft' |
  'getModuleMastery' | 'getEmbeddingRecommendations'
> = aiServiceClient): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/ai/lectures/:lectureId/summary', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    const lectureId = resourceIdSchema.parse(request.params.lectureId);
    emptyLearningToolBodySchema.parse(request.body ?? {});
    const scope = await resolveLectureCourseScope(auth.tenantId, lectureId);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, scope.courseId);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, scope.courseId, requestId, {
      moduleId: scope.moduleId,
      lectureId: scope.lectureId,
    });
    const result = await service.summarizeLecture({ context }, requestId);
    response.status(200).json(result);
  });

  router.post('/ai/modules/:moduleId/flashcards', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    const moduleId = resourceIdSchema.parse(request.params.moduleId);
    const input = flashcardRequestSchema.parse(request.body ?? {});
    const scope = await resolveModuleCourseScope(auth.tenantId, moduleId);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, scope.courseId);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, scope.courseId, requestId, { moduleId: scope.moduleId });
    const result = await service.generateFlashcards({ context, card_count: input.card_count }, requestId);
    response.status(200).json(result);
  });

  router.post('/ai/modules/:moduleId/mastery', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    if (role !== 'student') {
      throw new AppError(403, 'AI_ACCESS_DENIED', 'Module mastery is available only to the authenticated Student.');
    }
    const moduleId = resourceIdSchema.parse(request.params.moduleId);
    emptyLearningToolBodySchema.parse(request.body ?? {});
    const scope = await resolveModuleCourseScope(auth.tenantId, moduleId);
    await assertCourseReadAccess(auth.tenantId, auth.id, 'student', scope.courseId);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, scope.courseId, requestId, { moduleId: scope.moduleId });
    const result = await service.getModuleMastery({ context }, requestId);
    response.status(200).json(result);
  });

  router.post('/ai/courses/:courseId/embedding-recommendations', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    if (role !== 'student') {
      throw new AppError(403, 'AI_ACCESS_DENIED', 'Embedding recommendations are available only to the authenticated Student.');
    }
    const courseId = resourceIdSchema.parse(request.params.courseId);
    const input = embeddingRecommendationsRequestSchema.parse(request.body ?? {});
    await assertCourseReadAccess(auth.tenantId, auth.id, 'student', courseId);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, courseId, requestId);
    const result = await service.getEmbeddingRecommendations({ context, top_k: input.top_k }, requestId);
    response.status(200).json(result);
  });

  router.post('/ai/lectures/:lectureId/quiz-drafts', requireAuth, requireRole('instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    if (role !== 'instructor') throw new AppError(403, 'AI_ACCESS_DENIED', 'Only the owning Instructor may generate quiz drafts.');
    const lectureId = resourceIdSchema.parse(request.params.lectureId);
    const input = quizDraftRequestSchema.parse(request.body ?? {});
    const scope = await resolveLectureCourseScope(auth.tenantId, lectureId);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, scope.courseId);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, scope.courseId, requestId, {
      moduleId: scope.moduleId,
      lectureId: scope.lectureId,
    });
    const result = await service.generateQuizDraft({ context, question_count: input.question_count }, requestId);
    response.status(201).json(result);
  });

  router.post('/ai/chat/sessions', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    const input = startSessionSchema.parse(request.body);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, input.course_id);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, input.course_id, requestId);
    const result = await service.startTutorSession({ context, mode: input.mode }, requestId);
    response.status(201).json({ session: result });
  });

  router.get('/ai/chat/sessions', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    const { course_id: courseId } = sessionsQuerySchema.parse(request.query);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, courseId);

    const rows = await db
      .select({
        id: aiChatSessions.id,
        course_id: aiChatSessions.courseId,
        mode: aiChatSessions.mode,
        created_at: aiChatSessions.createdAt,
        updated_at: aiChatSessions.updatedAt,
      })
      .from(aiChatSessions)
      .where(and(
        eq(aiChatSessions.tenantId, auth.tenantId),
        eq(aiChatSessions.userId, auth.id),
        eq(aiChatSessions.courseId, courseId),
      ))
      .orderBy(desc(aiChatSessions.updatedAt), desc(aiChatSessions.id))
      .limit(50);

    response.status(200).json({ sessions: rows.map((row) => ({
      ...row,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    })) });
  });

  router.get('/ai/chat/sessions/:sessionId', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    const sessionId = resourceIdSchema.parse(request.params.sessionId);
    const session = await getOwnedSession(auth.tenantId, auth.id, sessionId);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, session.courseId);

    const messageRows = await db
      .select({
        id: aiChatMessages.id,
        sender: aiChatMessages.sender,
        content: aiChatMessages.content,
        citations: aiChatMessages.citations,
        created_at: aiChatMessages.createdAt,
      })
      .from(aiChatMessages)
      .where(and(
        eq(aiChatMessages.tenantId, auth.tenantId),
        eq(aiChatMessages.sessionId, sessionId),
      ))
      .orderBy(desc(aiChatMessages.createdAt), desc(aiChatMessages.id))
      .limit(200);

    response.status(200).json({
      session: {
        id: session.id,
        course_id: session.courseId,
        mode: session.mode,
        created_at: session.createdAt.toISOString(),
        updated_at: session.updatedAt.toISOString(),
      },
      messages: messageRows.reverse().map((row) => ({
        id: row.id,
        role: row.sender === 'ai' ? 'assistant' : 'user',
        content: row.content,
        citations: row.citations,
        created_at: row.created_at.toISOString(),
      })),
    });
  });

  router.post('/ai/chat/sessions/:sessionId/messages', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    const sessionId = resourceIdSchema.parse(request.params.sessionId);
    const input = sendMessageSchema.parse(request.body);
    const session = await getOwnedSession(auth.tenantId, auth.id, sessionId);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, session.courseId);
    const scope = await resolveOptionalResourceScope(auth.tenantId, session.courseId, input.module_id, input.lecture_id);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, session.courseId, requestId, scope);
    const result = await service.sendTutorMessage(
      sessionId,
      { context, message: input.message },
      requestId,
    );
    response.status(200).json(result);
  });

  router.put('/ai/chat/sessions/:sessionId/mode', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const role = getActorRole(request);
    const sessionId = resourceIdSchema.parse(request.params.sessionId);
    const input = setModeSchema.parse(request.body);
    const session = await getOwnedSession(auth.tenantId, auth.id, sessionId);
    await assertCourseReadAccess(auth.tenantId, auth.id, role, session.courseId);

    const requestId = getRequestId(response);
    const context = createTrustedContext(request, session.courseId, requestId);
    const result = await service.setTutorMode(sessionId, { context, mode: input.mode as ExplanationMode }, requestId);
    response.status(200).json(result);
  });

  return router;
}
