import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { and, eq, inArray } from 'drizzle-orm';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import {
  aiChatMessages,
  aiChatSessions,
  courses,
  enrollments,
  lectures,
  modules,
  refreshSessions,
  roles,
  tenants,
  userRoles,
  users,
} from '../../src/db/schema/index.js';
import { seedReferenceData } from '../../src/db/seed.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { createApp } from '../../src/app.js';
import type { AiServiceClient, ExplanationMode } from '../../src/ai/ai-service-client.js';

interface Identity {
  id: string;
  tenantId: string;
  token: string;
}

const tenantIds: string[] = [];
const userIds: string[] = [];
const courseIds: string[] = [];
const moduleIds: string[] = [];
const lectureIds: string[] = [];
const sessionIds: string[] = [];
const observedContexts: Array<{ context: Record<string, unknown>; requestId: string }> = [];

async function createTenant(): Promise<string> {
  const id = randomUUID();
  await db.insert(tenants).values({ id, name: `P4 AI tenant ${id}`, slug: `p4-ai-${id}` });
  tenantIds.push(id);
  return id;
}

async function createIdentity(
  tenantId: string,
  roleNames: Array<'student' | 'instructor' | 'admin'>,
): Promise<Identity> {
  const id = randomUUID();
  await db.insert(users).values({
    id,
    tenantId,
    fullName: 'AI Proxy Test User',
    email: `${id}@example.test`,
    passwordHash: 'integration-test-only',
  });
  userIds.push(id);

  const roleRows = await db.select({ id: roles.id, name: roles.name }).from(roles).where(inArray(roles.name, roleNames));
  assert.equal(roleRows.length, roleNames.length);
  await db.insert(userRoles).values(roleRows.map((role) => ({ tenantId, userId: id, roleId: role.id })));

  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  await db.insert(refreshSessions).values({
    id: sessionId,
    tenantId,
    userId: id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

  return { id, tenantId, token: await createAccessToken({ userId: id, tenantId, sessionId }) };
}

async function createCourse(tenantId: string, instructorId: string): Promise<{ courseId: string; moduleId: string; lectureId: string }> {
  const [course] = await db.insert(courses).values({
    tenantId,
    instructorId,
    title: `AI Tutor course ${randomUUID()}`,
    status: 'approved',
    price: '0',
  }).returning({ id: courses.id });
  assert.ok(course);
  courseIds.push(course.id);

  const [module] = await db.insert(modules).values({
    tenantId,
    courseId: course.id,
    title: 'AI Tutor module',
    orderIndex: 0,
  }).returning({ id: modules.id });
  assert.ok(module);
  moduleIds.push(module.id);

  const [lecture] = await db.insert(lectures).values({
    tenantId,
    moduleId: module.id,
    title: 'AI Tutor lecture',
    orderIndex: 0,
  }).returning({ id: lectures.id });
  assert.ok(lecture);
  lectureIds.push(lecture.id);

  return { courseId: course.id, moduleId: module.id, lectureId: lecture.id };
}

function createMockAiService(): Pick<AiServiceClient,
  'startTutorSession' | 'sendTutorMessage' | 'setTutorMode' |
  'summarizeLecture' | 'generateFlashcards' | 'generateQuizDraft' |
  'getModuleMastery' | 'getEmbeddingRecommendations'
> {
  return {
    startTutorSession: async ({ context, mode }) => {
      const requestId = String(context.request_id ?? '');
      observedContexts.push({ context, requestId });
      const sessionId = randomUUID();
      await db.insert(aiChatSessions).values({
        id: sessionId,
        tenantId: String(context.tenant_id),
        userId: String(context.user_id),
        courseId: String(context.course_id),
        mode,
      });
      sessionIds.push(sessionId);
      return { session_id: sessionId, mode };
    },
    sendTutorMessage: async (sessionId, { context, message }) => {
      const requestId = String(context.request_id ?? '');
      observedContexts.push({ context, requestId });
      const tenantId = String(context.tenant_id);
      await db.insert(aiChatMessages).values([
        { tenantId, sessionId, sender: 'user', content: message },
        { tenantId, sessionId, sender: 'ai', content: 'A grounded test response.', citations: [] },
      ]);
      return {
        reply: 'A grounded test response.',
        sources: [],
        mode: 'intermediate',
        no_context: true,
        recommended_mode: null,
      };
    },
    setTutorMode: async (sessionId, { context, mode }) => {
      const requestId = String(context.request_id ?? '');
      observedContexts.push({ context, requestId });
      await db.update(aiChatSessions).set({ mode }).where(and(
        eq(aiChatSessions.id, sessionId),
        eq(aiChatSessions.tenantId, String(context.tenant_id)),
        eq(aiChatSessions.userId, String(context.user_id)),
      ));
      return { mode };
    },
    summarizeLecture: async ({ context }, requestId) => {
      observedContexts.push({ context, requestId });
      return {
        status: 'completed',
        lecture_id: String(context.lecture_id),
        lecture_title: 'AI Tutor lecture',
        key_points: ['Evidence-backed point one'],
        citations: [{
          chunk_id: randomUUID(),
          lecture_id: String(context.lecture_id),
          lecture_title: 'AI Tutor lecture',
          timestamp_seconds: 42,
          page_number: null,
        }],
      };
    },
    generateFlashcards: async ({ context }, requestId) => {
      observedContexts.push({ context, requestId });
      return {
        module_id: String(context.module_id),
        generation_id: randomUUID(),
        cards: [{ question: 'What is the tested concept?', answer: 'The answer comes from the test fixture.' }],
        reused_existing_generation: false,
      };
    },
    generateQuizDraft: async ({ context }, requestId) => {
      observedContexts.push({ context, requestId });
      return {
        quiz_id: randomUUID(),
        status: 'review_required',
        is_published: false,
        questions: Array.from({ length: 5 }, (_, index) => ({
          question: `Draft question ${index + 1}`,
          options: ['A', 'B', 'C', 'D'],
          correct_option_indices: [1],
          explanation: 'Instructor review required.',
        })),
      };
    },
    getModuleMastery: async ({ context }, requestId) => {
      observedContexts.push({ context, requestId });
      return {
        course_id: String(context.course_id),
        module_id: String(context.module_id),
        module_title: 'AI Tutor module',
        assessment_status: 'not_assessed',
        eligible_answer_count: 0,
        correct_answer_count: 0,
        mastery_percent: null,
        recommended_explanation_mode: 'intermediate',
        recommended_quiz_difficulty: 'intermediate',
      };
    },
    getEmbeddingRecommendations: async ({ context, top_k }, requestId) => {
      observedContexts.push({ context: { ...context, top_k }, requestId });
      return {
        status: 'not_assessed',
        source_course_id: String(context.course_id),
        source_module_id: null,
        source_module_title: null,
        source_mastery_percent: null,
        recommendations: [],
      };
    },
  };
}

test('Express AI Tutor proxy derives trusted context and enforces session, tenant, enrollment and role scope', async () => {
  await seedReferenceData();
  const tenantId = await createTenant();
  const otherTenantId = await createTenant();
  const otherTenantStudent = await createIdentity(otherTenantId, ['student']);
  const instructor = await createIdentity(tenantId, ['instructor']);
  const otherInstructor = await createIdentity(tenantId, ['instructor']);
  const student = await createIdentity(tenantId, ['student']);
  const otherStudent = await createIdentity(tenantId, ['student']);
  const adminWithStudentRole = await createIdentity(tenantId, ['admin', 'student']);
  const { courseId, moduleId, lectureId } = await createCourse(tenantId, instructor.id);
  await db.insert(enrollments).values({ tenantId, userId: student.id, courseId });

  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
    aiServiceClient: createMockAiService(),
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  async function request(path: string, method = 'GET', body?: unknown, token?: string) {
    const headers = new Headers();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  try {
    const spoofedCreate = await request('/ai/chat/sessions', 'POST', {
      course_id: courseId,
      mode: 'intermediate',
      tenant_id: randomUUID(),
      user_id: randomUUID(),
      role: 'admin',
    }, student.token);
    assert.equal(spoofedCreate.status, 400);
    assert.equal(observedContexts.length, 0);

    const createResponse = await request('/ai/chat/sessions', 'POST', {
      course_id: courseId,
      mode: 'beginner',
    }, student.token);
    assert.equal(createResponse.status, 201);
    const created = await createResponse.json() as { session: { session_id: string; mode: ExplanationMode } };
    assert.equal(created.session.mode, 'beginner');
    assert.equal(observedContexts.length, 1);
    const createdContext = observedContexts[0]?.context;
    assert.equal(createdContext?.tenant_id, tenantId);
    assert.equal(createdContext?.user_id, student.id);
    assert.equal(createdContext?.role, 'student');
    assert.equal(createdContext?.course_id, courseId);
    assert.match(String(createdContext?.request_id), /^[A-Za-z0-9._-]{1,64}$/);

    const ownHistory = await request(`/ai/chat/sessions/${created.session.session_id}`, 'GET', undefined, student.token);
    assert.equal(ownHistory.status, 200);
    const otherHistory = await request(`/ai/chat/sessions/${created.session.session_id}`, 'GET', undefined, otherStudent.token);
    assert.equal(otherHistory.status, 404);
    const crossTenantHistory = await request(`/ai/chat/sessions/${created.session.session_id}`, 'GET', undefined, otherTenantStudent.token);
    assert.equal(crossTenantHistory.status, 404);

    const spoofedMessage = await request(`/ai/chat/sessions/${created.session.session_id}/messages`, 'POST', {
      message: 'Explain this lesson.',
      context: { tenant_id: randomUUID(), user_id: randomUUID(), role: 'admin', course_id: randomUUID() },
    }, student.token);
    assert.equal(spoofedMessage.status, 400);
    assert.equal(observedContexts.length, 1);

    const invalidResourceScope = await request(`/ai/chat/sessions/${created.session.session_id}/messages`, 'POST', {
      message: 'Explain this lesson.',
      lecture_id: randomUUID(),
    }, student.token);
    assert.equal(invalidResourceScope.status, 404);
    assert.equal(observedContexts.length, 1);

    const messageResponse = await request(`/ai/chat/sessions/${created.session.session_id}/messages`, 'POST', {
      message: 'Explain this lesson.',
      module_id: moduleId,
      lecture_id: lectureId,
    }, student.token);
    assert.equal(messageResponse.status, 200);
    const messageBody = await messageResponse.json() as { reply: string; no_context: boolean };
    assert.equal(messageBody.reply, 'A grounded test response.');
    assert.equal(messageBody.no_context, true);
    const messageContext = observedContexts[1]?.context;
    assert.equal(messageContext?.tenant_id, tenantId);
    assert.equal(messageContext?.user_id, student.id);
    assert.equal(messageContext?.role, 'student');
    assert.equal(messageContext?.course_id, courseId);
    assert.equal(messageContext?.module_id, moduleId);
    assert.equal(messageContext?.lecture_id, lectureId);

    const modeResponse = await request(`/ai/chat/sessions/${created.session.session_id}/mode`, 'PUT', { mode: 'advanced' }, student.token);
    assert.equal(modeResponse.status, 200);
    assert.equal((await modeResponse.json() as { mode: string }).mode, 'advanced');

    const adminCreate = await request('/ai/chat/sessions', 'POST', { course_id: courseId }, adminWithStudentRole.token);
    assert.equal(adminCreate.status, 403);

    const instructorCreate = await request('/ai/chat/sessions', 'POST', { course_id: courseId }, instructor.token);
    assert.equal(instructorCreate.status, 201);
    const instructorContext = observedContexts.at(-1)?.context;
    assert.equal(instructorContext?.role, 'instructor');
    assert.equal(instructorContext?.user_id, instructor.id);

    const instructorOwnershipDenied = await request('/ai/chat/sessions', 'POST', { course_id: courseId }, otherInstructor.token);
    assert.equal(instructorOwnershipDenied.status, 403);

    const unEnrolledStudentDenied = await request('/ai/chat/sessions', 'POST', { course_id: courseId }, otherStudent.token);
    assert.equal(unEnrolledStudentDenied.status, 403);

    const contextCountBeforeTools = observedContexts.length;
    const spoofedSummary = await request(`/ai/lectures/${lectureId}/summary`, 'POST', {
      context: { tenant_id: randomUUID(), user_id: randomUUID(), role: 'admin', course_id: randomUUID() },
    }, student.token);
    assert.equal(spoofedSummary.status, 400);
    assert.equal(observedContexts.length, contextCountBeforeTools);

    const summaryResponse = await request(`/ai/lectures/${lectureId}/summary`, 'POST', {}, student.token);
    assert.equal(summaryResponse.status, 200);
    const summary = await summaryResponse.json() as { status: string; lecture_id: string; key_points: string[] };
    assert.equal(summary.status, 'completed');
    assert.equal(summary.lecture_id, lectureId);
    assert.deepEqual(summary.key_points, ['Evidence-backed point one']);
    const summaryContext = observedContexts.at(-1)?.context;
    assert.equal(summaryContext?.tenant_id, tenantId);
    assert.equal(summaryContext?.user_id, student.id);
    assert.equal(summaryContext?.role, 'student');
    assert.equal(summaryContext?.course_id, courseId);
    assert.equal(summaryContext?.module_id, moduleId);
    assert.equal(summaryContext?.lecture_id, lectureId);
    assert.match(String(observedContexts.at(-1)?.requestId), /^[A-Za-z0-9._-]{1,64}$/);

    const deniedSummary = await request(`/ai/lectures/${lectureId}/summary`, 'POST', {}, otherStudent.token);
    assert.equal(deniedSummary.status, 403);
    assert.equal(observedContexts.length, contextCountBeforeTools + 1);

    const flashcardsResponse = await request(`/ai/modules/${moduleId}/flashcards`, 'POST', { card_count: 10 }, student.token);
    assert.equal(flashcardsResponse.status, 200);
    const flashcards = await flashcardsResponse.json() as { module_id: string; cards: Array<{ question: string }> };
    assert.equal(flashcards.module_id, moduleId);
    assert.equal(flashcards.cards.length, 1);
    const flashcardContext = observedContexts.at(-1)?.context;
    assert.equal(flashcardContext?.tenant_id, tenantId);
    assert.equal(flashcardContext?.user_id, student.id);
    assert.equal(flashcardContext?.role, 'student');
    assert.equal(flashcardContext?.course_id, courseId);
    assert.equal(flashcardContext?.module_id, moduleId);
    assert.equal(flashcardContext?.lecture_id, undefined);

    const deniedFlashcards = await request(`/ai/modules/${moduleId}/flashcards`, 'POST', {}, otherStudent.token);
    assert.equal(deniedFlashcards.status, 403);

    const studentQuizDraftDenied = await request(`/ai/lectures/${lectureId}/quiz-drafts`, 'POST', {}, student.token);
    assert.equal(studentQuizDraftDenied.status, 403);
    const otherInstructorQuizDraftDenied = await request(`/ai/lectures/${lectureId}/quiz-drafts`, 'POST', {}, otherInstructor.token);
    assert.equal(otherInstructorQuizDraftDenied.status, 403);

    const quizDraftResponse = await request(`/ai/lectures/${lectureId}/quiz-drafts`, 'POST', { question_count: 5 }, instructor.token);
    assert.equal(quizDraftResponse.status, 201);
    const quizDraft = await quizDraftResponse.json() as { status: string; is_published: boolean; questions: unknown[] };
    assert.equal(quizDraft.status, 'review_required');
    assert.equal(quizDraft.is_published, false);
    assert.equal(quizDraft.questions.length, 5);
    const quizDraftContext = observedContexts.at(-1)?.context;
    assert.equal(quizDraftContext?.tenant_id, tenantId);
    assert.equal(quizDraftContext?.user_id, instructor.id);
    assert.equal(quizDraftContext?.role, 'instructor');
    assert.equal(quizDraftContext?.course_id, courseId);
    assert.equal(quizDraftContext?.module_id, moduleId);
    assert.equal(quizDraftContext?.lecture_id, lectureId);

    const contextCountBeforeAdaptation = observedContexts.length;
    const masterySpoof = await request(`/ai/modules/${moduleId}/mastery`, 'POST', {
      context: { tenant_id: randomUUID(), user_id: randomUUID(), role: 'admin', course_id: randomUUID() },
    }, student.token);
    assert.equal(masterySpoof.status, 400);
    assert.equal(observedContexts.length, contextCountBeforeAdaptation);

    const masteryResponse = await request(`/ai/modules/${moduleId}/mastery`, 'POST', {}, student.token);
    assert.equal(masteryResponse.status, 200);
    const mastery = await masteryResponse.json() as { assessment_status: string; mastery_percent: number | null; eligible_answer_count: number };
    assert.equal(mastery.assessment_status, 'not_assessed');
    assert.equal(mastery.mastery_percent, null);
    assert.equal(mastery.eligible_answer_count, 0);
    const masteryContext = observedContexts.at(-1)?.context;
    assert.equal(masteryContext?.tenant_id, tenantId);
    assert.equal(masteryContext?.user_id, student.id);
    assert.equal(masteryContext?.role, 'student');
    assert.equal(masteryContext?.course_id, courseId);
    assert.equal(masteryContext?.module_id, moduleId);

    const deniedMasteryByOtherStudent = await request(`/ai/modules/${moduleId}/mastery`, 'POST', {}, otherStudent.token);
    assert.equal(deniedMasteryByOtherStudent.status, 403);
    const deniedMasteryByInstructor = await request(`/ai/modules/${moduleId}/mastery`, 'POST', {}, instructor.token);
    assert.equal(deniedMasteryByInstructor.status, 403);
    const deniedMasteryByAdmin = await request(`/ai/modules/${moduleId}/mastery`, 'POST', {}, adminWithStudentRole.token);
    assert.equal(deniedMasteryByAdmin.status, 403);

    const recommendationSpoof = await request(`/ai/courses/${courseId}/embedding-recommendations`, 'POST', {
      top_k: 3,
      context: { tenant_id: randomUUID(), user_id: randomUUID(), role: 'admin', course_id: randomUUID() },
    }, student.token);
    assert.equal(recommendationSpoof.status, 400);
    assert.equal(observedContexts.length, contextCountBeforeAdaptation + 1);

    const recommendationsResponse = await request(`/ai/courses/${courseId}/embedding-recommendations`, 'POST', {}, student.token);
    assert.equal(recommendationsResponse.status, 200);
    const recommendations = await recommendationsResponse.json() as { status: string; source_course_id: string; recommendations: unknown[] };
    assert.equal(recommendations.status, 'not_assessed');
    assert.equal(recommendations.source_course_id, courseId);
    assert.deepEqual(recommendations.recommendations, []);
    const recommendationContext = observedContexts.at(-1)?.context;
    assert.equal(recommendationContext?.tenant_id, tenantId);
    assert.equal(recommendationContext?.user_id, student.id);
    assert.equal(recommendationContext?.role, 'student');
    assert.equal(recommendationContext?.course_id, courseId);
    assert.equal(recommendationContext?.module_id, undefined);
    assert.equal(recommendationContext?.top_k, 3);

    const contextCountBeforeInvalidTopK = observedContexts.length;
    const invalidTopK = await request(`/ai/courses/${courseId}/embedding-recommendations`, 'POST', { top_k: 6 }, student.token);
    assert.equal(invalidTopK.status, 400);
    assert.equal(observedContexts.length, contextCountBeforeInvalidTopK);

    const deniedRecommendationsByOtherStudent = await request(`/ai/courses/${courseId}/embedding-recommendations`, 'POST', {}, otherStudent.token);
    assert.equal(deniedRecommendationsByOtherStudent.status, 403);
    const deniedRecommendationsByInstructor = await request(`/ai/courses/${courseId}/embedding-recommendations`, 'POST', {}, instructor.token);
    assert.equal(deniedRecommendationsByInstructor.status, 403);
    const deniedRecommendationsByAdmin = await request(`/ai/courses/${courseId}/embedding-recommendations`, 'POST', {}, adminWithStudentRole.token);
    assert.equal(deniedRecommendationsByAdmin.status, 403);
    const crossTenantRecommendations = await request(`/ai/courses/${courseId}/embedding-recommendations`, 'POST', {}, otherTenantStudent.token);
    assert.equal(crossTenantRecommendations.status, 404);
    const crossTenantMastery = await request(`/ai/modules/${moduleId}/mastery`, 'POST', {}, otherTenantStudent.token);
    assert.equal(crossTenantMastery.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  try {
    const defaultTenantId = (await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, env.DEFAULT_TENANT_SLUG)).limit(1))[0]?.id;
    const scopedTenantIds = [...tenantIds, ...(defaultTenantId ? [defaultTenantId] : [])];

    if (sessionIds.length > 0) {
      for (const tenantId of scopedTenantIds) {
        await db.delete(aiChatMessages).where(and(eq(aiChatMessages.tenantId, tenantId), inArray(aiChatMessages.sessionId, sessionIds)));
        await db.delete(aiChatSessions).where(and(eq(aiChatSessions.tenantId, tenantId), inArray(aiChatSessions.id, sessionIds)));
      }
    }
    if (userIds.length > 0) {
      for (const tenantId of scopedTenantIds) {
        await db.delete(refreshSessions).where(and(eq(refreshSessions.tenantId, tenantId), inArray(refreshSessions.userId, userIds)));
        await db.delete(userRoles).where(and(eq(userRoles.tenantId, tenantId), inArray(userRoles.userId, userIds)));
      }
    }
    if (courseIds.length > 0) {
      for (const tenantId of scopedTenantIds) {
        await db.delete(enrollments).where(and(eq(enrollments.tenantId, tenantId), inArray(enrollments.courseId, courseIds)));
      }
    }
    if (lectureIds.length > 0) {
      for (const tenantId of scopedTenantIds) await db.delete(lectures).where(and(eq(lectures.tenantId, tenantId), inArray(lectures.id, lectureIds)));
    }
    if (moduleIds.length > 0) {
      for (const tenantId of scopedTenantIds) await db.delete(modules).where(and(eq(modules.tenantId, tenantId), inArray(modules.id, moduleIds)));
    }
    if (courseIds.length > 0) {
      for (const tenantId of scopedTenantIds) await db.delete(courses).where(and(eq(courses.tenantId, tenantId), inArray(courses.id, courseIds)));
    }
    if (userIds.length > 0) {
      for (const tenantId of scopedTenantIds) await db.delete(users).where(and(eq(users.tenantId, tenantId), inArray(users.id, userIds)));
    }
    for (const tenantId of tenantIds) await db.delete(tenants).where(eq(tenants.id, tenantId));
  } finally {
    await closeRateLimitRedisClient();
    await databasePool.end();
  }
});
