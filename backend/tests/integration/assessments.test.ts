import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { closePlatformQueue } from '../../src/jobs/queue.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { and, eq, inArray } from 'drizzle-orm';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import {
  assignmentSubmissions,
  assignments,
  auditLogs,
  courses,
  enrollments,
  modules,
  notifications,
  quizAttempts,
  quizzes,
  refreshSessions,
  roles,
  streaks,
  tenants,
  userBadges,
  userRoles,
  users,
} from '../../src/db/schema/index.js';
import { createApp } from '../../src/app.js';
import { seedReferenceData } from '../../src/db/seed.js';

interface TestIdentity {
  id: string;
  token: string;
}

const createdUserIds: string[] = [];
const createdSessionIds: string[] = [];
const createdCourseIds: string[] = [];
const createdModuleIds: string[] = [];
const createdAssignmentIds: string[] = [];
const createdSubmissionIds: string[] = [];
const createdQuizIds: string[] = [];
const createdAttemptIds: string[] = [];

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor' | 'admin'): Promise<TestIdentity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);

  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-6 ${roleName} ${id.slice(0, 6)}`,
    email: `p26-${roleName}-${id}@example.test`,
    passwordHash: 'integration-test-only',
  });
  await db.insert(userRoles).values({ tenantId, userId: id, roleId: role.id });
  createdUserIds.push(id);

  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  await db.insert(refreshSessions).values({
    id: sessionId,
    tenantId,
    userId: id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  createdSessionIds.push(sessionId);
  return { id, token: await createAccessToken({ userId: id, tenantId, sessionId }) };
}

test('P2-6 assignment and quiz workflows enforce ownership, enrollment and grading rules', async () => {
  const tenantId = await seedReferenceData();
  const instructor = await createIdentity(tenantId, 'instructor');
  const otherInstructor = await createIdentity(tenantId, 'instructor');
  const student = await createIdentity(tenantId, 'student');
  const otherStudent = await createIdentity(tenantId, 'student');
  const admin = await createIdentity(tenantId, 'admin');

  const [course] = await db.insert(courses).values({
    tenantId,
    instructorId: instructor.id,
    title: `P2-6 Assessments ${randomUUID()}`,
    description: 'Integration test course',
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(course);
  createdCourseIds.push(course.id);

  const [module] = await db.insert(modules).values({
    tenantId,
    courseId: course.id,
    title: 'Assessment module',
    orderIndex: 0,
  }).returning({ id: modules.id });
  assert.ok(module);
  createdModuleIds.push(module.id);
  await db.insert(enrollments).values({ tenantId, userId: student.id, courseId: course.id });

  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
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
    const deniedAssignment = await request('/assignments', 'POST', {
      course_id: course.id,
      title: 'Other instructor assignment',
      instructions: 'This must be rejected.',
    }, otherInstructor.token);
    assert.equal(deniedAssignment.status, 403);

    const adminAssignmentCreate = await request('/assignments', 'POST', {
      course_id: course.id,
      title: 'Admin-created assignment',
      instructions: 'Manual assignment authoring is listed for Instructors in the PRD.',
    }, admin.token);
    assert.equal(adminAssignmentCreate.status, 403);

    const createdAssignmentResponse = await request('/assignments', 'POST', {
      course_id: course.id,
      title: 'Build a small API',
      instructions: 'Submit your API project as a ZIP file.',
      rubric: { correctness: 60, quality: 40 },
      due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    }, instructor.token);
    assert.equal(createdAssignmentResponse.status, 201);
    const createdAssignment = await createdAssignmentResponse.json() as { assignment: { id: string; title: string } };
    const assignmentId = createdAssignment.assignment.id;
    createdAssignmentIds.push(assignmentId);
    assert.equal(createdAssignment.assignment.title, 'Build a small API');

    const studentAssignments = await request('/assignments/me', 'GET', undefined, student.token);
    assert.equal(studentAssignments.status, 200);
    const studentAssignmentsBody = await studentAssignments.json() as { assignments: Array<{ id: string }> };
    assert.ok(studentAssignmentsBody.assignments.some((item) => item.id === assignmentId));

    const otherStudentAssignments = await request(`/assignments/${assignmentId}`, 'GET', undefined, otherStudent.token);
    assert.equal(otherStudentAssignments.status, 404);

    const blockedUpload = await request(`/assignments/${assignmentId}/submit`, 'POST', {}, student.token);
    assert.equal(blockedUpload.status, 409);
    assert.equal((await blockedUpload.json() as { error: { code: string } }).error.code, 'UPLOAD_POLICY_NOT_APPROVED');

    const [submission] = await db.insert(assignmentSubmissions).values({
      tenantId,
      assignmentId,
      userId: student.id,
      fileObjectKey: `test-only/${randomUUID()}`,
      originalFileName: 'project.zip',
      mimeType: 'application/zip',
      sizeBytes: 1_024,
    }).returning({ id: assignmentSubmissions.id });
    assert.ok(submission);
    createdSubmissionIds.push(submission.id);

    const otherInstructorGrade = await request(`/submissions/${submission.id}/grade`, 'PUT', {
      grade: 90,
      feedback: 'Not allowed.',
    }, otherInstructor.token);
    assert.equal(otherInstructorGrade.status, 403);

    const gradedResponse = await request(`/submissions/${submission.id}/grade`, 'PUT', {
      grade: 92.5,
      feedback: 'Clear structure and good error handling.',
    }, instructor.token);
    assert.equal(gradedResponse.status, 200);
    const gradedBody = await gradedResponse.json() as { submission: { grade: number; status: string } };
    assert.equal(gradedBody.submission.grade, 92.5);
    assert.equal(gradedBody.submission.status, 'graded');

    // The PRD role matrix explicitly grants Admins assignment-grading permission.
    const adminGradedResponse = await request(`/submissions/${submission.id}/grade`, 'PUT', {
      grade: 93,
      feedback: 'Tenant Admin review.',
    }, admin.token);
    assert.equal(adminGradedResponse.status, 200);
    assert.equal((await adminGradedResponse.json() as { submission: { grade: number } }).submission.grade, 93);

    const assignmentAudit = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.entityId, submission.id));
    assert.ok(assignmentAudit.some((row) => row.action === 'assessment.assignment.graded'));

    const studentAssignmentDetail = await request(`/assignments/${assignmentId}`, 'GET', undefined, student.token);
    const assignmentDetailBody = await studentAssignmentDetail.json() as { my_submission: { grade: number; feedback: string } };
    assert.equal(assignmentDetailBody.my_submission.grade, 93);
    assert.equal(assignmentDetailBody.my_submission.feedback, 'Tenant Admin review.');

    const quizResponse = await request('/quizzes', 'POST', {
      module_id: module.id,
      title: 'Core concepts check',
      description: 'Objective and written questions.',
      is_published: true,
      questions: [
        {
          question_text: 'Which status code means Not Found?',
          question_type: 'mcq',
          points: 2,
          options: [
            { option_text: '200', is_correct: false },
            { option_text: '404', is_correct: true },
          ],
        },
        {
          question_text: 'Which are valid HTTP methods?',
          question_type: 'multi_select',
          points: 3,
          options: [
            { option_text: 'GET', is_correct: true },
            { option_text: 'FETCH', is_correct: false },
            { option_text: 'POST', is_correct: true },
          ],
        },
        {
          question_text: 'Explain why request validation matters.',
          question_type: 'short_answer',
          points: 5,
          options: [],
        },
      ],
    }, instructor.token);
    assert.equal(quizResponse.status, 201);

    const adminManualQuiz = await request('/quizzes', 'POST', {
      module_id: module.id,
      title: 'Admin manual quiz',
      is_published: false,
      questions: [{ question_text: 'A question', question_type: 'short_answer', points: 1, options: [] }],
    }, admin.token);
    assert.equal(adminManualQuiz.status, 403);

    const quizBody = await quizResponse.json() as {
      quiz: { id: string; questions: Array<{ id: string; options: Array<{ id: string; is_correct?: boolean; option_text: string }> }> };
    };
    assert.ok(quizBody.quiz.id, 'Quiz creation must return quiz.id at the top level.');
    assert.ok(Array.isArray(quizBody.quiz.questions), 'Quiz creation must return its questions at the top level.');
    const quizId = quizBody.quiz.id;
    createdQuizIds.push(quizId);
    const [mcq, multiSelect, shortAnswer] = quizBody.quiz.questions;
    assert.ok(mcq && multiSelect && shortAnswer);
    const mcqCorrect = mcq.options.find((option) => option.is_correct);
    const multiCorrect = multiSelect.options.filter((option) => option.is_correct);
    assert.ok(mcqCorrect);
    assert.equal(multiCorrect.length, 2);

    const nonEnrolledQuiz = await request(`/quizzes/${quizId}/attempt`, 'POST', {}, otherStudent.token);
    assert.equal(nonEnrolledQuiz.status, 404);

    const studentQuiz = await request(`/quizzes/${quizId}`, 'GET', undefined, student.token);
    assert.equal(studentQuiz.status, 200);
    const studentQuizBody = await studentQuiz.json() as { quiz: { questions: Array<{ options: Array<Record<string, unknown>> }> } };
    assert.ok(studentQuizBody.quiz.questions.every((question) => question.options.every((option) => !('is_correct' in option))));

    // Admin can inspect published course content, but only the owning Instructor sees manual quiz answer keys.
    const adminQuiz = await request(`/quizzes/${quizId}`, 'GET', undefined, admin.token);
    assert.equal(adminQuiz.status, 200);
    const adminQuizBody = await adminQuiz.json() as { quiz: { questions: Array<{ options: Array<Record<string, unknown>> }> } };
    assert.ok(adminQuizBody.quiz.questions.every((question) => question.options.every((option) => !('is_correct' in option))));

    const instructorQuiz = await request(`/quizzes/${quizId}`, 'GET', undefined, instructor.token);
    assert.equal(instructorQuiz.status, 200);
    const instructorQuizBody = await instructorQuiz.json() as { quiz: { questions: Array<{ options: Array<Record<string, unknown>> }> } };
    assert.ok(instructorQuizBody.quiz.questions.some((question) => question.options.some((option) => option.is_correct === true)));

    const draftQuizResponse = await request('/quizzes', 'POST', {
      module_id: module.id,
      title: 'Instructor-only draft quiz',
      is_published: false,
      questions: [{ question_text: 'Draft question', question_type: 'short_answer', points: 1, options: [] }],
    }, instructor.token);
    assert.equal(draftQuizResponse.status, 201);
    const draftQuizBody = await draftQuizResponse.json() as { quiz: { id: string } };
    createdQuizIds.push(draftQuizBody.quiz.id);

    const adminDraftQuiz = await request(`/quizzes/${draftQuizBody.quiz.id}`, 'GET', undefined, admin.token);
    assert.equal(adminDraftQuiz.status, 404);
    const adminCourseQuizzes = await request(`/courses/${course.id}/quizzes`, 'GET', undefined, admin.token);
    assert.equal(adminCourseQuizzes.status, 200);
    const adminCourseQuizzesBody = await adminCourseQuizzes.json() as { quizzes: Array<{ id: string; is_published: boolean }> };
    assert.ok(adminCourseQuizzesBody.quizzes.every((item) => item.is_published));
    assert.ok(adminCourseQuizzesBody.quizzes.some((item) => item.id === quizId));
    assert.ok(!adminCourseQuizzesBody.quizzes.some((item) => item.id === draftQuizBody.quiz.id));

    const wrongOwnerQuiz = await request(`/quizzes/${quizId}`, 'GET', undefined, otherInstructor.token);
    assert.equal(wrongOwnerQuiz.status, 403);

    const attemptResponse = await request(`/quizzes/${quizId}/attempt`, 'POST', {}, student.token);
    assert.equal(attemptResponse.status, 201);
    const attemptBody = await attemptResponse.json() as { attempt: { id: string } };
    const attemptId = attemptBody.attempt.id;
    createdAttemptIds.push(attemptId);

    const adminAttemptRead = await request(`/attempts/${attemptId}`, 'GET', undefined, admin.token);
    assert.equal(adminAttemptRead.status, 403);

    const wrongOwnerAttempt = await request(`/attempts/${attemptId}`, 'GET', undefined, otherStudent.token);
    assert.equal(wrongOwnerAttempt.status, 404);

    const crossQuestionOption = await request(`/attempts/${attemptId}/submit`, 'POST', {
      answers: [{ question_id: multiSelect.id, selected_option_ids: [mcqCorrect.id] }],
    }, student.token);
    assert.equal(crossQuestionOption.status, 400);
    const [attemptAfterRejectedAnswer] = await db.select({ status: quizAttempts.status })
      .from(quizAttempts).where(eq(quizAttempts.id, attemptId)).limit(1);
    assert.equal(attemptAfterRejectedAnswer?.status, 'in_progress');

    const attemptSubmitResponse = await request(`/attempts/${attemptId}/submit`, 'POST', {
      answers: [
        { question_id: mcq.id, selected_option_ids: [mcqCorrect.id] },
        { question_id: multiSelect.id, selected_option_ids: multiCorrect.map((option) => option.id) },
        { question_id: shortAnswer.id, text_answer: 'Validation rejects malformed input before business logic runs.' },
      ],
    }, student.token);
    assert.equal(attemptSubmitResponse.status, 200);
    const attemptSubmitBody = await attemptSubmitResponse.json() as {
      attempt: { status: string; score_points: number; total_points: number; pending_short_answers: number };
    };
    assert.equal(attemptSubmitBody.attempt.status, 'submitted');
    assert.equal(attemptSubmitBody.attempt.score_points, 5);
    assert.equal(attemptSubmitBody.attempt.total_points, 10);
    assert.equal(attemptSubmitBody.attempt.pending_short_answers, 1);

    const duplicateSubmit = await request(`/attempts/${attemptId}/submit`, 'POST', { answers: [] }, student.token);
    assert.equal(duplicateSubmit.status, 409);

    const adminPendingReviews = await request(`/quizzes/${quizId}/reviews`, 'GET', undefined, admin.token);
    assert.equal(adminPendingReviews.status, 403);

    const pendingReviews = await request(`/quizzes/${quizId}/reviews`, 'GET', undefined, instructor.token);
    assert.equal(pendingReviews.status, 200);
    const pendingReviewsBody = await pendingReviews.json() as { reviews: Array<{ answer_id: string }> };
    assert.equal(pendingReviewsBody.reviews.length, 1);
    const answerId = pendingReviewsBody.reviews[0]?.answer_id;
    assert.ok(answerId);

    const deniedReview = await request(`/quiz-answers/${answerId}/review`, 'PUT', { points_awarded: 4.5 }, otherInstructor.token);
    assert.equal(deniedReview.status, 403);

    const adminReview = await request(`/quiz-answers/${answerId}/review`, 'PUT', { points_awarded: 4.5 }, admin.token);
    assert.equal(adminReview.status, 403);

    const reviewResponse = await request(`/quiz-answers/${answerId}/review`, 'PUT', { points_awarded: 4.5 }, instructor.token);
    assert.equal(reviewResponse.status, 200);
    const reviewBody = await reviewResponse.json() as { attempt: { status: string; score_points: number; pending_short_answers: number } };
    assert.equal(reviewBody.attempt.status, 'reviewed');
    assert.equal(reviewBody.attempt.score_points, 9.5);
    assert.equal(reviewBody.attempt.pending_short_answers, 0);
    const reviewAudit = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.entityId, answerId));
    assert.ok(reviewAudit.some((row) => row.action === 'assessment.quiz_answer.reviewed'));

    const repeatedReview = await request(`/quiz-answers/${answerId}/review`, 'PUT', { points_awarded: 5 }, instructor.token);
    assert.equal(repeatedReview.status, 409);

    const studentAttempt = await request(`/attempts/${attemptId}`, 'GET', undefined, student.token);
    assert.equal(studentAttempt.status, 200);
    const studentAttemptBody = await studentAttempt.json() as { attempt: { status: string; score_points: number } };
    assert.equal(studentAttemptBody.attempt.status, 'reviewed');
    assert.equal(studentAttemptBody.attempt.score_points, 9.5);

    const studentNotices = await db.select({ title: notifications.title }).from(notifications).where(and(
      eq(notifications.tenantId, tenantId),
      eq(notifications.userId, student.id),
    ));
    assert.ok(studentNotices.some((notice) => notice.title === 'Assignment graded'));
    assert.ok(studentNotices.some((notice) => notice.title === 'Quiz answer reviewed'));

    const unpublishedQuizResponse = await request('/quizzes', 'POST', {
      module_id: module.id,
      title: 'Instructor draft quiz',
      is_published: false,
      questions: [{ question_text: 'Draft question', question_type: 'short_answer', points: 1, options: [] }],
    }, instructor.token);
    assert.equal(unpublishedQuizResponse.status, 201);
    const unpublishedQuiz = await unpublishedQuizResponse.json() as { quiz: { id: string } };
    assert.ok(unpublishedQuiz.quiz.id, 'Draft quiz creation must return quiz.id at the top level.');
    createdQuizIds.push(unpublishedQuiz.quiz.id);
    const hiddenDraft = await request(`/quizzes/${unpublishedQuiz.quiz.id}`, 'GET', undefined, student.token);
    assert.equal(hiddenDraft.status, 404);

    const invalidQuiz = await request('/quizzes', 'POST', {
      module_id: module.id,
      title: 'Invalid question configuration',
      questions: [{
        question_text: 'An MCQ must have one correct answer.',
        question_type: 'mcq',
        options: [
          { option_text: 'A', is_correct: true },
          { option_text: 'B', is_correct: true },
        ],
      }],
    }, instructor.token);
    assert.equal(invalidQuiz.status, 400);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  const defaultTenantId = (await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, env.DEFAULT_TENANT_SLUG)).limit(1))[0]?.id;
  if (createdAttemptIds.length > 0) {
    await db.delete(quizAttempts).where(inArray(quizAttempts.id, createdAttemptIds));
  }
  if (createdQuizIds.length > 0) {
    await db.delete(quizzes).where(inArray(quizzes.id, createdQuizIds));
  }
  if (createdSubmissionIds.length > 0) {
    await db.delete(assignmentSubmissions).where(inArray(assignmentSubmissions.id, createdSubmissionIds));
  }
  if (createdAssignmentIds.length > 0) {
    await db.delete(assignments).where(inArray(assignments.id, createdAssignmentIds));
  }
  if (defaultTenantId && createdUserIds.length > 0) {
    await db.delete(auditLogs).where(inArray(auditLogs.actorId, createdUserIds));
    await db.delete(notifications).where(and(eq(notifications.tenantId, defaultTenantId), inArray(notifications.userId, createdUserIds)));
    await db.delete(enrollments).where(and(eq(enrollments.tenantId, defaultTenantId), inArray(enrollments.userId, createdUserIds)));
    await db.delete(streaks).where(and(eq(streaks.tenantId, defaultTenantId), inArray(streaks.userId, createdUserIds)));
    await db.delete(userBadges).where(and(eq(userBadges.tenantId, defaultTenantId), inArray(userBadges.userId, createdUserIds)));
    await db.delete(refreshSessions).where(inArray(refreshSessions.id, createdSessionIds));
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
  }
  if (createdModuleIds.length > 0) {
    await db.delete(modules).where(inArray(modules.id, createdModuleIds));
  }
  if (createdCourseIds.length > 0) {
    await db.delete(courses).where(inArray(courses.id, createdCourseIds));
  }
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closePlatformQueue();
  await closeRateLimitRedisClient();
  await databasePool.end();
});
