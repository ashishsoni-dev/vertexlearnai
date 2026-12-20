import { Router, type Request } from 'express';
import { requireAuth, requireRole } from '../middleware/authentication.js';
import {
  createAssignment,
  createQuiz,
  getAssignment,
  getQuiz,
  getQuizAttempt,
  gradeAssignmentSubmission,
  listAssignmentSubmissions,
  listAssignmentsForCourse,
  listMyAssignments,
  listMyQuizAttempts,
  listPendingQuizReviews,
  listQuizzesForCourse,
  reviewQuizAnswer,
  startQuizAttempt,
  submitAssignment,
  submitQuizAttempt,
} from '../assessments/assessment.service.js';
import {
  assessmentResourceIdSchema,
  assignmentCreateSchema,
  assignmentGradeSchema,
  assignmentListQuerySchema,
  quizAttemptSubmitSchema,
  quizCreateSchema,
  quizReviewSchema,
} from '../assessments/validation.js';
import { AppError } from '../utils/app-error.js';

function getAuth(request: Request) {
  if (!request.auth) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');
  return request.auth;
}

function getId(value: string | string[] | undefined, label: string): string {
  if (typeof value !== 'string') throw new AppError(400, 'INVALID_RESOURCE_ID', `A single ${label} is required.`);
  return assessmentResourceIdSchema.parse(value);
}

export function createAssessmentRouter(): Router {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  router.post('/assignments', requireAuth, requireRole('instructor'), async (request, response) => {
    const auth = getAuth(request);
    const input = assignmentCreateSchema.parse(request.body);
    const result = await createAssignment(auth.tenantId, auth.id, input);
    response.status(201).json(result);
  });

  router.get('/assignments/me', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const query = assignmentListQuerySchema.parse(request.query);
    response.status(200).json(await listMyAssignments(auth.tenantId, auth.id, query));
  });

  router.get('/courses/:courseId/assignments', requireAuth, requireRole('student', 'instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    response.status(200).json(await listAssignmentsForCourse(auth.tenantId, courseId, auth.id, auth.roles));
  });

  router.get('/assignments/:id/submissions', requireAuth, requireRole('instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const assignmentId = getId(request.params.id, 'assignment ID');
    response.status(200).json(await listAssignmentSubmissions(auth.tenantId, assignmentId, auth.id, auth.roles.includes('admin')));
  });

  router.get('/assignments/:id', requireAuth, requireRole('student', 'instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const assignmentId = getId(request.params.id, 'assignment ID');
    response.status(200).json(await getAssignment(auth.tenantId, assignmentId, auth.id, auth.roles));
  });

  router.post('/assignments/:id/submit', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const assignmentId = getId(request.params.id, 'assignment ID');
    response.status(201).json(await submitAssignment(auth.tenantId, assignmentId, auth.id));
  });

  router.put('/submissions/:id/grade', requireAuth, requireRole('instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const submissionId = getId(request.params.id, 'submission ID');
    const input = assignmentGradeSchema.parse(request.body);
    response.status(200).json(await gradeAssignmentSubmission(
      auth.tenantId,
      submissionId,
      auth.id,
      auth.roles.includes('admin'),
      input,
    ));
  });

  router.post('/quizzes', requireAuth, requireRole('instructor'), async (request, response) => {
    const auth = getAuth(request);
    const input = quizCreateSchema.parse(request.body);
    response.status(201).json(await createQuiz(auth.tenantId, auth.id, input));
  });

  router.get('/quizzes/me/attempts', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    response.status(200).json(await listMyQuizAttempts(auth.tenantId, auth.id));
  });

  router.get('/courses/:courseId/quizzes', requireAuth, requireRole('student', 'instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const courseId = getId(request.params.courseId, 'course ID');
    response.status(200).json(await listQuizzesForCourse(auth.tenantId, courseId, auth.id, auth.roles));
  });

  router.get('/quizzes/:id/reviews', requireAuth, requireRole('instructor'), async (request, response) => {
    const auth = getAuth(request);
    const quizId = getId(request.params.id, 'quiz ID');
    response.status(200).json(await listPendingQuizReviews(auth.tenantId, quizId, auth.id));
  });

  router.get('/quizzes/:id', requireAuth, requireRole('student', 'instructor', 'admin'), async (request, response) => {
    const auth = getAuth(request);
    const quizId = getId(request.params.id, 'quiz ID');
    response.status(200).json(await getQuiz(auth.tenantId, quizId, auth.id, auth.roles));
  });

  router.post('/quizzes/:id/attempt', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const quizId = getId(request.params.id, 'quiz ID');
    response.status(201).json(await startQuizAttempt(auth.tenantId, quizId, auth.id));
  });

  router.get('/attempts/:id', requireAuth, requireRole('student', 'instructor'), async (request, response) => {
    const auth = getAuth(request);
    const attemptId = getId(request.params.id, 'attempt ID');
    response.status(200).json(await getQuizAttempt(auth.tenantId, attemptId, auth.id, auth.roles));
  });

  router.post('/attempts/:id/submit', requireAuth, requireRole('student'), async (request, response) => {
    const auth = getAuth(request);
    const attemptId = getId(request.params.id, 'attempt ID');
    const input = quizAttemptSubmitSchema.parse(request.body);
    response.status(200).json(await submitQuizAttempt(auth.tenantId, attemptId, auth.id, input));
  });

  router.put('/quiz-answers/:id/review', requireAuth, requireRole('instructor'), async (request, response) => {
    const auth = getAuth(request);
    const answerId = getId(request.params.id, 'quiz answer ID');
    const input = quizReviewSchema.parse(request.body);
    response.status(200).json(await reviewQuizAnswer(auth.tenantId, answerId, auth.id, input));
  });

  return router;
}
