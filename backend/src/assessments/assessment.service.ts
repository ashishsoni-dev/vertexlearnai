import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  assignmentSubmissions,
  assignments,
  auditLogs,
  courses,
  enrollments,
  modules,
  notifications,
  quizAnswerOptions,
  quizAnswers,
  quizAttempts,
  quizOptions,
  quizQuestions,
  quizzes,
  users,
} from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import { awardPerfectQuizAchievement, recordLearningActivity } from '../outcomes/outcomes.service.js';
import { enqueueNotificationEmail, enqueueRecommendationRefresh } from '../jobs/queue.js';
import type {
  AssignmentCreateInput,
  AssignmentGradeInput,
  AssignmentListQuery,
  QuizAttemptSubmitInput,
  QuizCreateInput,
  QuizReviewInput,
} from './validation.js';

type ActorRoles = string[];

function notFound(message = 'The requested assessment resource was not found.'): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', message);
}

function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

function forbidden(message = 'You do not have permission to access this assessment.'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

async function getCourse(tenantId: string, courseId: string) {
  const [course] = await db.select({
    id: courses.id,
    title: courses.title,
    instructorId: courses.instructorId,
    status: courses.status,
  }).from(courses).where(and(
    eq(courses.tenantId, tenantId),
    eq(courses.id, courseId),
  )).limit(1);

  if (!course) throw notFound('The requested course was not found.');
  return course;
}

async function assertCourseReadAccess(
  tenantId: string,
  courseId: string,
  userId: string,
  roles: ActorRoles,
) {
  const course = await getCourse(tenantId, courseId);
  if (roles.includes('admin')) return course;
  if (roles.includes('instructor') && course.instructorId === userId) return course;

  if (roles.includes('student')) {
    const [enrollment] = await db.select({ id: enrollments.id }).from(enrollments).where(and(
      eq(enrollments.tenantId, tenantId),
      eq(enrollments.courseId, courseId),
      eq(enrollments.userId, userId),
    )).limit(1);
    if (enrollment) return course;
  }

  if (roles.includes('instructor') && course.instructorId !== userId) throw forbidden('This course belongs to another instructor.');
  throw notFound('The course is not available to this account.');
}

async function assertCourseManageAccess(
  tenantId: string,
  courseId: string,
  userId: string,
  isAdmin: boolean,
) {
  const course = await getCourse(tenantId, courseId);
  if (!isAdmin && course.instructorId !== userId) {
    throw forbidden('Only the course instructor or an Admin can manage this assignment.');
  }
  return course;
}

async function assertCourseInstructorAccess(tenantId: string, courseId: string, userId: string) {
  const course = await getCourse(tenantId, courseId);
  if (course.instructorId !== userId) {
    throw forbidden('Only the course instructor can manage this assessment.');
  }
  return course;
}

async function getAssignmentContext(tenantId: string, assignmentId: string) {
  const [assignment] = await db.select({
    id: assignments.id,
    courseId: assignments.courseId,
    title: assignments.title,
    instructions: assignments.instructions,
    rubric: assignments.rubric,
    dueDate: assignments.dueDate,
    createdAt: assignments.createdAt,
    updatedAt: assignments.updatedAt,
  }).from(assignments).where(and(
    eq(assignments.tenantId, tenantId),
    eq(assignments.id, assignmentId),
  )).limit(1);

  if (!assignment) throw notFound('The assignment was not found.');
  return assignment;
}

function assignmentResponse(assignment: Awaited<ReturnType<typeof getAssignmentContext>>) {
  return {
    id: assignment.id,
    course_id: assignment.courseId,
    title: assignment.title,
    instructions: assignment.instructions,
    rubric: assignment.rubric,
    due_date: assignment.dueDate?.toISOString() ?? null,
    created_at: assignment.createdAt.toISOString(),
    updated_at: assignment.updatedAt.toISOString(),
  };
}

export async function createAssignment(
  tenantId: string,
  actorId: string,
  input: AssignmentCreateInput,
) {
  await assertCourseInstructorAccess(tenantId, input.course_id, actorId);
  const [created] = await db.insert(assignments).values({
    tenantId,
    courseId: input.course_id,
    createdBy: actorId,
    title: input.title,
    instructions: input.instructions,
    rubric: input.rubric,
    dueDate: input.due_date ? new Date(input.due_date) : null,
  }).returning({ id: assignments.id });

  if (!created) throw new AppError(500, 'ASSIGNMENT_CREATE_FAILED', 'The assignment could not be created.');
  return { assignment: assignmentResponse(await getAssignmentContext(tenantId, created.id)) };
}

export async function listMyAssignments(tenantId: string, userId: string, input: AssignmentListQuery) {
  const where = and(eq(enrollments.tenantId, tenantId), eq(enrollments.userId, userId));
  const [totalRow] = await db.select({ total: count() }).from(assignments)
    .innerJoin(courses, and(eq(courses.id, assignments.courseId), eq(courses.tenantId, assignments.tenantId)))
    .innerJoin(enrollments, and(eq(enrollments.courseId, courses.id), eq(enrollments.tenantId, courses.tenantId)))
    .where(where);
  const rows = await db.select({
    id: assignments.id,
    courseId: assignments.courseId,
    courseTitle: courses.title,
    title: assignments.title,
    instructions: assignments.instructions,
    rubric: assignments.rubric,
    dueDate: assignments.dueDate,
    createdAt: assignments.createdAt,
  }).from(assignments)
    .innerJoin(courses, and(eq(courses.id, assignments.courseId), eq(courses.tenantId, assignments.tenantId)))
    .innerJoin(enrollments, and(eq(enrollments.courseId, courses.id), eq(enrollments.tenantId, courses.tenantId)))
    .where(where)
    .orderBy(desc(assignments.createdAt), desc(assignments.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  return {
    assignments: rows.map((row) => ({
      id: row.id,
      course_id: row.courseId,
      course_title: row.courseTitle,
      title: row.title,
      instructions: row.instructions,
      rubric: row.rubric,
      due_date: row.dueDate?.toISOString() ?? null,
      created_at: row.createdAt.toISOString(),
    })),
    pagination: {
      page: input.page,
      limit: input.limit,
      total: totalRow?.total ?? 0,
      total_pages: Math.ceil((totalRow?.total ?? 0) / input.limit),
    },
  };
}

export async function listAssignmentsForCourse(
  tenantId: string,
  courseId: string,
  actorId: string,
  roles: ActorRoles,
) {
  await assertCourseReadAccess(tenantId, courseId, actorId, roles);
  const rows = await db.select({
    id: assignments.id,
    courseId: assignments.courseId,
    title: assignments.title,
    instructions: assignments.instructions,
    rubric: assignments.rubric,
    dueDate: assignments.dueDate,
    createdAt: assignments.createdAt,
  }).from(assignments).where(and(
    eq(assignments.tenantId, tenantId),
    eq(assignments.courseId, courseId),
  )).orderBy(desc(assignments.createdAt), desc(assignments.id));

  return { assignments: rows.map((row) => ({
    id: row.id,
    course_id: row.courseId,
    title: row.title,
    instructions: row.instructions,
    rubric: row.rubric,
    due_date: row.dueDate?.toISOString() ?? null,
    created_at: row.createdAt.toISOString(),
  })) };
}

export async function getAssignment(
  tenantId: string,
  assignmentId: string,
  actorId: string,
  roles: ActorRoles,
) {
  const assignment = await getAssignmentContext(tenantId, assignmentId);
  await assertCourseReadAccess(tenantId, assignment.courseId, actorId, roles);
  let mySubmission: Record<string, unknown> | null = null;

  if (roles.includes('student') && !roles.includes('admin')) {
    const [submission] = await db.select({
      id: assignmentSubmissions.id,
      status: assignmentSubmissions.status,
      submittedAt: assignmentSubmissions.submittedAt,
      originalFileName: assignmentSubmissions.originalFileName,
      grade: assignmentSubmissions.grade,
      feedback: assignmentSubmissions.feedback,
      gradedAt: assignmentSubmissions.gradedAt,
    }).from(assignmentSubmissions).where(and(
      eq(assignmentSubmissions.tenantId, tenantId),
      eq(assignmentSubmissions.assignmentId, assignmentId),
      eq(assignmentSubmissions.userId, actorId),
    )).orderBy(desc(assignmentSubmissions.submittedAt)).limit(1);

    mySubmission = submission ? {
      id: submission.id,
      status: submission.status,
      submitted_at: submission.submittedAt.toISOString(),
      original_file_name: submission.originalFileName,
      grade: submission.grade === null ? null : Number(submission.grade),
      feedback: submission.feedback,
      graded_at: submission.gradedAt?.toISOString() ?? null,
    } : null;
  }

  return { assignment: assignmentResponse(assignment), my_submission: mySubmission };
}

export async function submitAssignment(tenantId: string, assignmentId: string, userId: string) {
  const assignment = await getAssignmentContext(tenantId, assignmentId);
  await assertCourseReadAccess(tenantId, assignment.courseId, userId, ['student']);
  throw conflict(
    'UPLOAD_POLICY_NOT_APPROVED',
    'Assignment uploads are temporarily disabled until file type, size, storage and retention rules are approved.',
  );
}

export async function listAssignmentSubmissions(
  tenantId: string,
  assignmentId: string,
  actorId: string,
  isAdmin: boolean,
) {
  const assignment = await getAssignmentContext(tenantId, assignmentId);
  await assertCourseManageAccess(tenantId, assignment.courseId, actorId, isAdmin);
  const rows = await db.select({
    id: assignmentSubmissions.id,
    userId: assignmentSubmissions.userId,
    studentName: users.fullName,
    studentEmail: users.email,
    status: assignmentSubmissions.status,
    submittedAt: assignmentSubmissions.submittedAt,
    originalFileName: assignmentSubmissions.originalFileName,
    mimeType: assignmentSubmissions.mimeType,
    sizeBytes: assignmentSubmissions.sizeBytes,
    grade: assignmentSubmissions.grade,
    feedback: assignmentSubmissions.feedback,
    gradedAt: assignmentSubmissions.gradedAt,
  }).from(assignmentSubmissions)
    .innerJoin(users, and(eq(users.id, assignmentSubmissions.userId), eq(users.tenantId, assignmentSubmissions.tenantId)))
    .where(and(
      eq(assignmentSubmissions.tenantId, tenantId),
      eq(assignmentSubmissions.assignmentId, assignmentId),
    ))
    .orderBy(desc(assignmentSubmissions.submittedAt), desc(assignmentSubmissions.id));

  return { submissions: rows.map((row) => ({
    id: row.id,
    student: { id: row.userId, full_name: row.studentName, email: row.studentEmail },
    status: row.status,
    submitted_at: row.submittedAt.toISOString(),
    original_file_name: row.originalFileName,
    mime_type: row.mimeType,
    size_bytes: row.sizeBytes,
    grade: row.grade === null ? null : Number(row.grade),
    feedback: row.feedback,
    graded_at: row.gradedAt?.toISOString() ?? null,
  })) };
}

export async function gradeAssignmentSubmission(
  tenantId: string,
  submissionId: string,
  actorId: string,
  isAdmin: boolean,
  input: AssignmentGradeInput,
) {
  const [context] = await db.select({
    id: assignmentSubmissions.id,
    courseId: assignments.courseId,
  }).from(assignmentSubmissions)
    .innerJoin(assignments, and(
      eq(assignments.id, assignmentSubmissions.assignmentId),
      eq(assignments.tenantId, assignmentSubmissions.tenantId),
    ))
    .where(and(
      eq(assignmentSubmissions.tenantId, tenantId),
      eq(assignmentSubmissions.id, submissionId),
    )).limit(1);

  if (!context) throw notFound('The assignment submission was not found.');
  if (isAdmin) {
    await getCourse(tenantId, context.courseId);
  } else {
    await assertCourseInstructorAccess(tenantId, context.courseId, actorId);
  }

  const result = await db.transaction(async (tx) => {
    const [submission] = await tx.select({
      id: assignmentSubmissions.id,
      userId: assignmentSubmissions.userId,
      status: assignmentSubmissions.status,
      assignmentTitle: assignments.title,
    }).from(assignmentSubmissions)
      .innerJoin(assignments, and(
        eq(assignments.id, assignmentSubmissions.assignmentId),
        eq(assignments.tenantId, assignmentSubmissions.tenantId),
      ))
      .where(and(
        eq(assignmentSubmissions.tenantId, tenantId),
        eq(assignmentSubmissions.id, submissionId),
      )).for('update').limit(1);

    if (!submission) throw notFound('The assignment submission was not found.');

    const now = new Date();
    const [updated] = await tx.update(assignmentSubmissions).set({
      grade: input.grade.toFixed(2),
      feedback: input.feedback ?? null,
      status: 'graded',
      gradedBy: actorId,
      gradedAt: now,
    }).where(and(
      eq(assignmentSubmissions.tenantId, tenantId),
      eq(assignmentSubmissions.id, submissionId),
    )).returning({ id: assignmentSubmissions.id, grade: assignmentSubmissions.grade, feedback: assignmentSubmissions.feedback, gradedAt: assignmentSubmissions.gradedAt });

    if (!updated) throw notFound('The assignment submission was not found.');

    let notificationId: string | null = null;
    if (submission.status === 'submitted') {
      const [notification] = await tx.insert(notifications).values({
        tenantId,
        userId: submission.userId,
        title: 'Assignment graded',
        body: `Your assignment "${submission.assignmentTitle}" has been graded.`,
      }).returning({ id: notifications.id });
      notificationId = notification?.id ?? null;
    }

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'assessment.assignment.graded',
      entity: 'assignment_submission',
      entityId: submissionId,
      metadata: { courseId: context.courseId, firstGrade: submission.status === 'submitted' },
    });

    return { ...updated, notificationId };
  });

  if (result.notificationId) await enqueueNotificationEmail(tenantId, result.notificationId);

  return {
    submission: {
      id: result.id,
      grade: result.grade === null ? null : Number(result.grade),
      feedback: result.feedback,
      status: 'graded',
      graded_at: result.gradedAt?.toISOString() ?? new Date().toISOString(),
    },
  };
}

async function getQuizContext(tenantId: string, quizId: string) {
  const [quiz] = await db.select({
    id: quizzes.id,
    moduleId: quizzes.moduleId,
    moduleTitle: modules.title,
    courseId: courses.id,
    courseTitle: courses.title,
    title: quizzes.title,
    description: quizzes.description,
    isPublished: quizzes.isPublished,
    createdAt: quizzes.createdAt,
    updatedAt: quizzes.updatedAt,
  }).from(quizzes)
    .innerJoin(modules, and(eq(modules.id, quizzes.moduleId), eq(modules.tenantId, quizzes.tenantId)))
    .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
    .where(and(eq(quizzes.tenantId, tenantId), eq(quizzes.id, quizId)))
    .limit(1);

  if (!quiz) throw notFound('The quiz was not found.');
  return quiz;
}

export async function createQuiz(
  tenantId: string,
  actorId: string,
  input: QuizCreateInput,
) {
  const [module] = await db.select({ id: modules.id, courseId: modules.courseId }).from(modules).where(and(
    eq(modules.tenantId, tenantId),
    eq(modules.id, input.module_id),
  )).limit(1);
  if (!module) throw notFound('The requested module was not found.');
  await assertCourseInstructorAccess(tenantId, module.courseId, actorId);

  const created = await db.transaction(async (tx) => {
    const [quiz] = await tx.insert(quizzes).values({
      tenantId,
      moduleId: input.module_id,
      title: input.title,
      description: input.description ?? null,
      isPublished: input.is_published,
    }).returning({ id: quizzes.id });
    if (!quiz) throw new AppError(500, 'QUIZ_CREATE_FAILED', 'The quiz could not be created.');

    for (const [questionIndex, questionInput] of input.questions.entries()) {
      const [question] = await tx.insert(quizQuestions).values({
        tenantId,
        quizId: quiz.id,
        questionText: questionInput.question_text,
        questionType: questionInput.question_type,
        orderIndex: questionIndex,
        points: questionInput.points.toFixed(2),
      }).returning({ id: quizQuestions.id });
      if (!question) throw new AppError(500, 'QUIZ_QUESTION_CREATE_FAILED', 'A quiz question could not be created.');

      if (questionInput.options.length > 0) {
        await tx.insert(quizOptions).values(questionInput.options.map((option, optionIndex) => ({
          tenantId,
          questionId: question.id,
          optionText: option.option_text,
          isCorrect: option.is_correct,
          orderIndex: optionIndex,
        })));
      }
    }
    return quiz.id;
  });

  return getQuiz(tenantId, created, actorId, ['instructor']);
}

export async function listQuizzesForCourse(
  tenantId: string,
  courseId: string,
  actorId: string,
  roles: ActorRoles,
) {
  const course = await assertCourseReadAccess(tenantId, courseId, actorId, roles);
  const canManage = roles.includes('instructor') && course.instructorId === actorId;
  const isStudentView = !canManage;
  const rows = await db.select({
    id: quizzes.id,
    moduleId: quizzes.moduleId,
    moduleTitle: modules.title,
    title: quizzes.title,
    description: quizzes.description,
    isPublished: quizzes.isPublished,
    createdAt: quizzes.createdAt,
  }).from(quizzes)
    .innerJoin(modules, and(eq(modules.id, quizzes.moduleId), eq(modules.tenantId, quizzes.tenantId)))
    .where(and(
      eq(quizzes.tenantId, tenantId),
      eq(modules.courseId, courseId),
      ...(isStudentView ? [eq(quizzes.isPublished, true)] : []),
    ))
    .orderBy(asc(modules.orderIndex), asc(quizzes.createdAt), asc(quizzes.id));

  return { quizzes: rows.map((row) => ({
    id: row.id,
    module_id: row.moduleId,
    module_title: row.moduleTitle,
    title: row.title,
    description: row.description,
    is_published: row.isPublished,
    created_at: row.createdAt.toISOString(),
  })) };
}

export async function getQuiz(tenantId: string, quizId: string, actorId: string, roles: ActorRoles) {
  const quiz = await getQuizContext(tenantId, quizId);
  const course = await assertCourseReadAccess(tenantId, quiz.courseId, actorId, roles);
  const isCourseInstructor = roles.includes('instructor') && course.instructorId === actorId;
  const isStudentView = !isCourseInstructor;
  if (isStudentView && !quiz.isPublished) throw notFound('The published quiz was not found.');

  const questionRows = await db.select({
    id: quizQuestions.id,
    questionText: quizQuestions.questionText,
    questionType: quizQuestions.questionType,
    orderIndex: quizQuestions.orderIndex,
    points: quizQuestions.points,
  }).from(quizQuestions).where(and(
    eq(quizQuestions.tenantId, tenantId),
    eq(quizQuestions.quizId, quizId),
  )).orderBy(asc(quizQuestions.orderIndex));

  const options = questionRows.length === 0 ? [] : await db.select({
    id: quizOptions.id,
    questionId: quizOptions.questionId,
    optionText: quizOptions.optionText,
    isCorrect: quizOptions.isCorrect,
    orderIndex: quizOptions.orderIndex,
  }).from(quizOptions).where(and(
    eq(quizOptions.tenantId, tenantId),
    inArray(quizOptions.questionId, questionRows.map((question) => question.id)),
  )).orderBy(asc(quizOptions.orderIndex));

  const optionsByQuestion = new Map<string, typeof options>();
  for (const option of options) {
    const current = optionsByQuestion.get(option.questionId) ?? [];
    current.push(option);
    optionsByQuestion.set(option.questionId, current);
  }

  return {
    quiz: {
      id: quiz.id,
      module_id: quiz.moduleId,
      module_title: quiz.moduleTitle,
      course_id: quiz.courseId,
      course_title: quiz.courseTitle,
      title: quiz.title,
      description: quiz.description,
      is_published: quiz.isPublished,
      created_at: quiz.createdAt.toISOString(),
      questions: questionRows.map((question) => ({
        id: question.id,
        question_text: question.questionText,
        question_type: question.questionType,
        order_index: question.orderIndex,
        points: Number(question.points),
        options: (optionsByQuestion.get(question.id) ?? []).map((option) => ({
          id: option.id,
          option_text: option.optionText,
          order_index: option.orderIndex,
          ...(isCourseInstructor ? { is_correct: option.isCorrect } : {}),
        })),
      })),
    },
    access: {
      course_status: course.status,
      role: roles.includes('admin') ? 'admin' : isCourseInstructor ? 'instructor' : 'student',
    },
  };
}

export async function startQuizAttempt(tenantId: string, quizId: string, userId: string) {
  const quiz = await getQuizContext(tenantId, quizId);
  if (!quiz.isPublished) throw notFound('The published quiz was not found.');
  await assertCourseReadAccess(tenantId, quiz.courseId, userId, ['student']);

  const [attempt] = await db.insert(quizAttempts).values({
    tenantId,
    quizId,
    userId,
    status: 'in_progress',
  }).returning({ id: quizAttempts.id, startedAt: quizAttempts.startedAt });

  if (!attempt) throw new AppError(500, 'QUIZ_ATTEMPT_CREATE_FAILED', 'The quiz attempt could not be started.');
  return {
    attempt: {
      id: attempt.id,
      quiz_id: quizId,
      status: 'in_progress',
      started_at: attempt.startedAt.toISOString(),
    },
  };
}

export async function listMyQuizAttempts(tenantId: string, userId: string) {
  const rows = await db.select({
    id: quizAttempts.id,
    quizId: quizzes.id,
    quizTitle: quizzes.title,
    courseId: courses.id,
    courseTitle: courses.title,
    status: quizAttempts.status,
    score: quizAttempts.score,
    startedAt: quizAttempts.startedAt,
    submittedAt: quizAttempts.submittedAt,
  }).from(quizAttempts)
    .innerJoin(quizzes, and(eq(quizzes.id, quizAttempts.quizId), eq(quizzes.tenantId, quizAttempts.tenantId)))
    .innerJoin(modules, and(eq(modules.id, quizzes.moduleId), eq(modules.tenantId, quizzes.tenantId)))
    .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
    .where(and(eq(quizAttempts.tenantId, tenantId), eq(quizAttempts.userId, userId)))
    .orderBy(desc(quizAttempts.startedAt), desc(quizAttempts.id))
    .limit(50);

  return { attempts: rows.map((row) => ({
    id: row.id,
    quiz_id: row.quizId,
    quiz_title: row.quizTitle,
    course_id: row.courseId,
    course_title: row.courseTitle,
    status: row.status,
    score_points: row.score === null ? null : Number(row.score),
    started_at: row.startedAt.toISOString(),
    submitted_at: row.submittedAt?.toISOString() ?? null,
  })) };
}

export async function getQuizAttempt(tenantId: string, attemptId: string, actorId: string, roles: ActorRoles) {
  const [attempt] = await db.select({
    id: quizAttempts.id,
    userId: quizAttempts.userId,
    quizId: quizzes.id,
    quizTitle: quizzes.title,
    courseId: courses.id,
    status: quizAttempts.status,
    score: quizAttempts.score,
    startedAt: quizAttempts.startedAt,
    submittedAt: quizAttempts.submittedAt,
  }).from(quizAttempts)
    .innerJoin(quizzes, and(eq(quizzes.id, quizAttempts.quizId), eq(quizzes.tenantId, quizAttempts.tenantId)))
    .innerJoin(modules, and(eq(modules.id, quizzes.moduleId), eq(modules.tenantId, quizzes.tenantId)))
    .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
    .where(and(eq(quizAttempts.tenantId, tenantId), eq(quizAttempts.id, attemptId)))
    .limit(1);

  if (!attempt) throw notFound('The quiz attempt was not found.');
  const course = await getCourse(tenantId, attempt.courseId);
  const canManage = roles.includes('instructor') && course.instructorId === actorId;
  const isAttemptOwner = roles.includes('student') && attempt.userId === actorId;
  if (!canManage && !isAttemptOwner) {
    if (roles.includes('instructor')) throw forbidden('This quiz belongs to another instructor.');
    throw notFound('The quiz attempt was not found.');
  }

  const answerRows = await db.select({
    id: quizAnswers.id,
    questionId: quizAnswers.questionId,
    questionText: quizQuestions.questionText,
    questionType: quizQuestions.questionType,
    isCorrect: quizAnswers.isCorrect,
    pointsAwarded: quizAnswers.pointsAwarded,
    textAnswer: quizAnswers.textAnswer,
    reviewedAt: quizAnswers.reviewedAt,
  }).from(quizAnswers)
    .innerJoin(quizQuestions, and(
      eq(quizQuestions.id, quizAnswers.questionId),
      eq(quizQuestions.tenantId, quizAnswers.tenantId),
    ))
    .where(and(eq(quizAnswers.tenantId, tenantId), eq(quizAnswers.attemptId, attemptId)))
    .orderBy(asc(quizQuestions.orderIndex));

  const optionRows = answerRows.length === 0 ? [] : await db.select({
    answerId: quizAnswerOptions.answerId,
    optionId: quizAnswerOptions.optionId,
    optionText: quizOptions.optionText,
  }).from(quizAnswerOptions)
    .innerJoin(quizOptions, and(
      eq(quizOptions.id, quizAnswerOptions.optionId),
      eq(quizOptions.questionId, quizAnswerOptions.questionId),
      eq(quizOptions.tenantId, quizAnswerOptions.tenantId),
    ))
    .where(and(
      eq(quizAnswerOptions.tenantId, tenantId),
      inArray(quizAnswerOptions.answerId, answerRows.map((answer) => answer.id)),
    ));

  const selectedByAnswer = new Map<string, typeof optionRows>();
  for (const option of optionRows) {
    const current = selectedByAnswer.get(option.answerId) ?? [];
    current.push(option);
    selectedByAnswer.set(option.answerId, current);
  }

  return {
    attempt: {
      id: attempt.id,
      quiz_id: attempt.quizId,
      quiz_title: attempt.quizTitle,
      status: attempt.status,
      score_points: attempt.score === null ? null : Number(attempt.score),
      started_at: attempt.startedAt.toISOString(),
      submitted_at: attempt.submittedAt?.toISOString() ?? null,
      answers: answerRows.map((answer) => ({
        id: answer.id,
        question_id: answer.questionId,
        question_text: answer.questionText,
        question_type: answer.questionType,
        selected_options: (selectedByAnswer.get(answer.id) ?? []).map((option) => ({ id: option.optionId, option_text: option.optionText })),
        text_answer: answer.textAnswer,
        is_correct: answer.isCorrect,
        points_awarded: answer.pointsAwarded === null ? null : Number(answer.pointsAwarded),
        reviewed_at: answer.reviewedAt?.toISOString() ?? null,
      })),
    },
  };
}

export async function submitQuizAttempt(
  tenantId: string,
  attemptId: string,
  userId: string,
  input: QuizAttemptSubmitInput,
) {
  const result = await db.transaction(async (tx) => {
    const [attempt] = await tx.select({
      id: quizAttempts.id,
      quizId: quizAttempts.quizId,
      status: quizAttempts.status,
    }).from(quizAttempts).where(and(
      eq(quizAttempts.tenantId, tenantId),
      eq(quizAttempts.id, attemptId),
      eq(quizAttempts.userId, userId),
    )).for('update').limit(1);

    if (!attempt) throw notFound('The quiz attempt was not found.');
    if (attempt.status !== 'in_progress') throw conflict('ATTEMPT_ALREADY_SUBMITTED', 'This quiz attempt has already been submitted.');

    const questions = await tx.select({
      id: quizQuestions.id,
      type: quizQuestions.questionType,
      points: quizQuestions.points,
    }).from(quizQuestions).where(and(
      eq(quizQuestions.tenantId, tenantId),
      eq(quizQuestions.quizId, attempt.quizId),
    ));
    if (questions.length === 0) throw conflict('QUIZ_HAS_NO_QUESTIONS', 'This quiz has no questions to submit.');

    const questionIds = new Set(questions.map((question) => question.id));
    const answersByQuestion = new Map(input.answers.map((answer) => [answer.question_id, answer]));
    for (const answer of input.answers) {
      if (!questionIds.has(answer.question_id)) {
        throw new AppError(400, 'INVALID_QUESTION', 'An answer refers to a question outside this quiz.');
      }
    }

    const optionRows = await tx.select({
      id: quizOptions.id,
      questionId: quizOptions.questionId,
      isCorrect: quizOptions.isCorrect,
    }).from(quizOptions).where(and(
      eq(quizOptions.tenantId, tenantId),
      inArray(quizOptions.questionId, questions.map((question) => question.id)),
    ));
    const optionsByQuestion = new Map<string, typeof optionRows>();
    for (const option of optionRows) {
      const current = optionsByQuestion.get(option.questionId) ?? [];
      current.push(option);
      optionsByQuestion.set(option.questionId, current);
    }

    const now = new Date();
    const answerValues: Array<typeof quizAnswers.$inferInsert> = [];
    const optionValues: Array<typeof quizAnswerOptions.$inferInsert> = [];
    let score = 0;
    let totalPoints = 0;
    let pendingShortAnswers = 0;
    const answerResults: Array<{ question_id: string; is_correct: boolean | null; points_awarded: number | null }> = [];

    for (const question of questions) {
      const response = answersByQuestion.get(question.id);
      const selectedIds = response?.selected_option_ids ?? [];
      const textAnswer = response?.text_answer?.trim() || null;
      const questionPoints = Number(question.points);
      const questionOptions = optionsByQuestion.get(question.id) ?? [];
      const correctIds = questionOptions.filter((option) => option.isCorrect).map((option) => option.id).sort();
      const actualOptionIds = selectedIds.slice().sort();

      for (const optionId of selectedIds) {
        if (!questionOptions.some((option) => option.id === optionId)) {
          throw new AppError(400, 'INVALID_ANSWER_OPTION', 'An answer contains an option that does not belong to its question.');
        }
      }

      let isCorrect: boolean | null = false;
      let pointsAwarded: string | null = '0.00';
      let reviewedAt: Date | null = now;

      if (question.type === 'short_answer') {
        if (selectedIds.length > 0) throw new AppError(400, 'INVALID_SHORT_ANSWER', 'Short-answer questions cannot use selected options.');
        if (textAnswer) {
          isCorrect = null;
          pointsAwarded = null;
          reviewedAt = null;
          pendingShortAnswers += 1;
        }
      } else {
        if (textAnswer) throw new AppError(400, 'INVALID_OBJECTIVE_ANSWER', 'Objective questions must be answered using their options.');
        isCorrect = correctIds.length > 0
          && actualOptionIds.length === correctIds.length
          && actualOptionIds.every((id, index) => id === correctIds[index]);
        pointsAwarded = (isCorrect ? questionPoints : 0).toFixed(2);
        score += isCorrect ? questionPoints : 0;
      }

      totalPoints += questionPoints;
      answerValues.push({
        tenantId,
        attemptId,
        quizId: attempt.quizId,
        questionId: question.id,
        textAnswer,
        isCorrect,
        pointsAwarded,
        reviewedAt,
      });
      answerResults.push({
        question_id: question.id,
        is_correct: isCorrect,
        points_awarded: pointsAwarded === null ? null : Number(pointsAwarded),
      });
    }

    const insertedAnswers = await tx.insert(quizAnswers).values(answerValues).returning({ id: quizAnswers.id, questionId: quizAnswers.questionId });
    const answerIdByQuestion = new Map(insertedAnswers.map((answer) => [answer.questionId, answer.id]));
    for (const [questionId, response] of answersByQuestion) {
      for (const optionId of response.selected_option_ids) {
        const answerId = answerIdByQuestion.get(questionId);
        if (!answerId) throw new AppError(500, 'ANSWER_SAVE_FAILED', 'The quiz answer could not be saved.');
        optionValues.push({ tenantId, answerId, questionId, optionId });
      }
    }
    if (optionValues.length > 0) await tx.insert(quizAnswerOptions).values(optionValues);

    const status = pendingShortAnswers > 0 ? 'submitted' : 'reviewed';
    const [updatedAttempt] = await tx.update(quizAttempts).set({
      status,
      score: score.toFixed(2),
      submittedAt: now,
    }).where(and(
      eq(quizAttempts.tenantId, tenantId),
      eq(quizAttempts.id, attemptId),
      eq(quizAttempts.status, 'in_progress'),
    )).returning({ id: quizAttempts.id });

    if (!updatedAttempt) throw conflict('ATTEMPT_ALREADY_SUBMITTED', 'This quiz attempt has already been submitted.');

    await tx.insert(auditLogs).values({
      tenantId,
      actorId: userId,
      action: 'assessment.quiz_attempt.submitted',
      entity: 'quiz_attempt',
      entityId: attemptId,
      metadata: { quizId: attempt.quizId, questionCount: questions.length, pendingShortAnswers },
    });

    return {
      attempt: {
        id: attemptId,
        status,
        score_points: Number(score.toFixed(2)),
        total_points: Number(totalPoints.toFixed(2)),
        pending_short_answers: pendingShortAnswers,
        answers: answerResults,
      },
    };
  });

  await recordLearningActivity(tenantId, userId);
  if (result.attempt.status === 'reviewed') {
    await awardPerfectQuizAchievement(tenantId, userId);
    await enqueueRecommendationRefresh(tenantId, userId, attemptId);
  }
  return result;
}

export async function listPendingQuizReviews(
  tenantId: string,
  quizId: string,
  actorId: string,
) {
  const quiz = await getQuizContext(tenantId, quizId);
  await assertCourseInstructorAccess(tenantId, quiz.courseId, actorId);

  const rows = await db.select({
    answerId: quizAnswers.id,
    attemptId: quizAttempts.id,
    studentId: quizAttempts.userId,
    studentName: users.fullName,
    studentEmail: users.email,
    questionId: quizQuestions.id,
    questionText: quizQuestions.questionText,
    maxPoints: quizQuestions.points,
    textAnswer: quizAnswers.textAnswer,
    submittedAt: quizAttempts.submittedAt,
  }).from(quizAnswers)
    .innerJoin(quizAttempts, and(
      eq(quizAttempts.id, quizAnswers.attemptId),
      eq(quizAttempts.tenantId, quizAnswers.tenantId),
    ))
    .innerJoin(quizQuestions, and(
      eq(quizQuestions.id, quizAnswers.questionId),
      eq(quizQuestions.tenantId, quizAnswers.tenantId),
    ))
    .innerJoin(users, and(
      eq(users.id, quizAttempts.userId),
      eq(users.tenantId, quizAttempts.tenantId),
    ))
    .where(and(
      eq(quizAnswers.tenantId, tenantId),
      eq(quizAttempts.quizId, quizId),
      eq(quizQuestions.questionType, 'short_answer'),
      eq(quizAttempts.status, 'submitted'),
      isNull(quizAnswers.reviewedAt),
    ))
    .orderBy(asc(quizAttempts.submittedAt), asc(quizQuestions.orderIndex));

  return { reviews: rows.map((row) => ({
    answer_id: row.answerId,
    attempt_id: row.attemptId,
    student: { id: row.studentId, full_name: row.studentName, email: row.studentEmail },
    question: { id: row.questionId, text: row.questionText, max_points: Number(row.maxPoints) },
    text_answer: row.textAnswer,
    submitted_at: row.submittedAt?.toISOString() ?? null,
  })) };
}

export async function reviewQuizAnswer(
  tenantId: string,
  answerId: string,
  actorId: string,
  input: QuizReviewInput,
) {
  const [context] = await db.select({
    attemptId: quizAnswers.attemptId,
    quizId: quizAnswers.quizId,
    questionType: quizQuestions.questionType,
    maxPoints: quizQuestions.points,
    courseId: courses.id,
    quizTitle: quizzes.title,
  }).from(quizAnswers)
    .innerJoin(quizQuestions, and(
      eq(quizQuestions.id, quizAnswers.questionId),
      eq(quizQuestions.tenantId, quizAnswers.tenantId),
    ))
    .innerJoin(quizzes, and(
      eq(quizzes.id, quizAnswers.quizId),
      eq(quizzes.tenantId, quizAnswers.tenantId),
    ))
    .innerJoin(modules, and(
      eq(modules.id, quizzes.moduleId),
      eq(modules.tenantId, quizzes.tenantId),
    ))
    .innerJoin(courses, and(
      eq(courses.id, modules.courseId),
      eq(courses.tenantId, modules.tenantId),
    ))
    .where(and(eq(quizAnswers.tenantId, tenantId), eq(quizAnswers.id, answerId)))
    .limit(1);

  if (!context) throw notFound('The quiz answer was not found.');
  if (context.questionType !== 'short_answer') throw conflict('ANSWER_NOT_REVIEWABLE', 'Only short-answer questions require manual review.');
  if (input.points_awarded > Number(context.maxPoints)) {
    throw new AppError(400, 'GRADE_EXCEEDS_MAX_POINTS', 'The awarded points cannot exceed the question total.');
  }
  await assertCourseInstructorAccess(tenantId, context.courseId, actorId);

  const result = await db.transaction(async (tx) => {
    const [attempt] = await tx.select({ id: quizAttempts.id, status: quizAttempts.status, userId: quizAttempts.userId })
      .from(quizAttempts)
      .where(and(eq(quizAttempts.tenantId, tenantId), eq(quizAttempts.id, context.attemptId)))
      .for('update')
      .limit(1);
    if (!attempt || attempt.status === 'in_progress') throw conflict('ATTEMPT_NOT_SUBMITTED', 'The quiz attempt must be submitted before review.');

    const [answer] = await tx.select({ reviewedAt: quizAnswers.reviewedAt })
      .from(quizAnswers)
      .where(and(eq(quizAnswers.tenantId, tenantId), eq(quizAnswers.id, answerId)))
      .for('update')
      .limit(1);
    if (!answer) throw notFound('The quiz answer was not found.');
    if (answer.reviewedAt) throw conflict('ANSWER_ALREADY_REVIEWED', 'This short answer has already been reviewed.');

    const now = new Date();
    const maxPoints = Number(context.maxPoints);
    await tx.update(quizAnswers).set({
      pointsAwarded: input.points_awarded.toFixed(2),
      isCorrect: input.points_awarded >= maxPoints,
      reviewedAt: now,
    }).where(and(eq(quizAnswers.tenantId, tenantId), eq(quizAnswers.id, answerId)));

    const [notification] = await tx.insert(notifications).values({
      tenantId,
      userId: attempt.userId,
      title: 'Quiz answer reviewed',
      body: `Your short answer for "${context.quizTitle}" has been reviewed.`,
    }).returning({ id: notifications.id });

    const [scoreRow] = await tx.select({ score: sql<string>`coalesce(sum(${quizAnswers.pointsAwarded}), 0)::numeric` })
      .from(quizAnswers)
      .where(and(eq(quizAnswers.tenantId, tenantId), eq(quizAnswers.attemptId, context.attemptId)));
    const [pendingRow] = await tx.select({ total: count() })
      .from(quizAnswers)
      .innerJoin(quizQuestions, and(
        eq(quizQuestions.id, quizAnswers.questionId),
        eq(quizQuestions.tenantId, quizAnswers.tenantId),
      ))
      .where(and(
        eq(quizAnswers.tenantId, tenantId),
        eq(quizAnswers.attemptId, context.attemptId),
        eq(quizQuestions.questionType, 'short_answer'),
        isNull(quizAnswers.reviewedAt),
      ));

    const pending = pendingRow?.total ?? 0;
    const score = Number(scoreRow?.score ?? '0');
    await tx.update(quizAttempts).set({
      score: score.toFixed(2),
      status: pending === 0 ? 'reviewed' : 'submitted',
    }).where(and(eq(quizAttempts.tenantId, tenantId), eq(quizAttempts.id, context.attemptId)));

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'assessment.quiz_answer.reviewed',
      entity: 'quiz_answer',
      entityId: answerId,
      metadata: { attemptId: context.attemptId, quizId: context.quizId },
    });

    return {
      notificationId: notification?.id ?? null,
      answer: {
        id: answerId,
        points_awarded: input.points_awarded,
        max_points: maxPoints,
        is_correct: input.points_awarded >= maxPoints,
        reviewed_at: now.toISOString(),
      },
      attempt: {
        id: context.attemptId,
        status: pending === 0 ? 'reviewed' : 'submitted',
        score_points: Number(score.toFixed(2)),
        pending_short_answers: pending,
      },
    };
  });

  if (result.notificationId) await enqueueNotificationEmail(tenantId, result.notificationId);

  if (result.attempt.status === 'reviewed') {
    const [attemptOwner] = await db.select({ userId: quizAttempts.userId }).from(quizAttempts)
      .where(and(eq(quizAttempts.tenantId, tenantId), eq(quizAttempts.id, context.attemptId))).limit(1);
    if (attemptOwner) {
      await awardPerfectQuizAchievement(tenantId, attemptOwner.userId);
      await enqueueRecommendationRefresh(tenantId, attemptOwner.userId, answerId);
    }
  }
  return { answer: result.answer, attempt: result.attempt };
}
