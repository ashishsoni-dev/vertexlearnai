import { and, eq, gt, isNull } from 'drizzle-orm';
import type { RequestHandler } from 'express';
import { db } from '../db/client.js';
import { courses, enrollments, lectures, modules, refreshSessions, roles, tenants, userRoles, users } from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import { applyAuthenticatedRateLimit } from './rate-limit.js';
import { verifyAccessToken } from '../auth/tokens.js';
import type { RoleName } from '../auth/types.js';

const unauthenticated = () => new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');

export const requireAuth: RequestHandler = async (request, response, next) => {
  const authorization = request.get('authorization');
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    next(unauthenticated());
    return;
  }

  const token = await verifyAccessToken(match[1]);
  if (!token) {
    next(unauthenticated());
    return;
  }

  const rows = await db
    .select({
      id: users.id,
      tenantId: users.tenantId,
      fullName: users.fullName,
      email: users.email,
      avatarUrl: users.avatarUrl,
      roleName: roles.name,
    })
    .from(users)
    .innerJoin(tenants, and(eq(tenants.id, users.tenantId), eq(tenants.isActive, true)))
    .innerJoin(
      refreshSessions,
      and(
        eq(refreshSessions.id, token.sessionId),
        eq(refreshSessions.userId, users.id),
        eq(refreshSessions.tenantId, users.tenantId),
        isNull(refreshSessions.revokedAt),
        gt(refreshSessions.expiresAt, new Date()),
      ),
    )
    .leftJoin(userRoles, and(eq(userRoles.tenantId, users.tenantId), eq(userRoles.userId, users.id)))
    .leftJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(users.id, token.userId), eq(users.tenantId, token.tenantId), eq(users.isActive, true)));

  if (rows.length === 0) {
    next(unauthenticated());
    return;
  }

  const first = rows[0];
  if (!first) {
    next(unauthenticated());
    return;
  }

  const roleSet = new Set(rows.map((row) => row.roleName).filter((name): name is string => name !== null));
  const rolePriority: RoleName[] = ['admin', 'instructor', 'student'];
  const roleNames = rolePriority.filter((role) => roleSet.has(role));
  if (roleNames.length === 0) {
    next(new AppError(403, 'ROLE_NOT_ASSIGNED', 'This account does not have an active role.'));
    return;
  }

  request.auth = {
    id: first.id,
    tenantId: first.tenantId,
    sessionId: token.sessionId,
    full_name: first.fullName,
    email: first.email,
    avatar_url: first.avatarUrl,
    role: roleNames[0] ?? 'student',
    roles: roleNames,
  };

  try {
    await applyAuthenticatedRateLimit(response, first.tenantId, first.id);
    next();
  } catch (error) {
    next(error);
  }
};

export function requireRole(...allowedRoles: RoleName[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.auth) {
      next(unauthenticated());
      return;
    }

    if (!request.auth.roles.some((role) => allowedRoles.includes(role))) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
      return;
    }

    next();
  };
}

export function requireSelfOrAdmin(parameterName = 'userId'): RequestHandler {
  return async (request, _response, next) => {
    if (!request.auth) {
      next(unauthenticated());
      return;
    }

    const targetUserId = request.params[parameterName];
    if (typeof targetUserId !== 'string' || targetUserId.length === 0) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested user was not found.'));
      return;
    }

    if (targetUserId === request.auth.id) {
      next();
      return;
    }

    if (!request.auth.roles.includes('admin')) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to access this user.'));
      return;
    }

    const [targetUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, targetUserId), eq(users.tenantId, request.auth.tenantId)))
      .limit(1);

    if (!targetUser) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested user was not found.'));
      return;
    }

    next();
  };
}

export function requireCourseOwnerOrAdmin(parameterName = 'courseId'): RequestHandler {
  return async (request, _response, next) => {
    if (!request.auth) {
      next(unauthenticated());
      return;
    }

    const isAdmin = request.auth.roles.includes('admin');
    const isInstructor = request.auth.roles.includes('instructor');
    if (!isAdmin && !isInstructor) {
      next(new AppError(403, 'FORBIDDEN', 'Instructor or Admin access is required.'));
      return;
    }

    const courseId = request.params[parameterName];
    if (typeof courseId !== 'string' || courseId.length === 0) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested course was not found.'));
      return;
    }

    const [course] = await db
      .select({ instructorId: courses.instructorId })
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.tenantId, request.auth.tenantId)))
      .limit(1);

    if (!course) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested course was not found.'));
      return;
    }

    if (course.instructorId !== request.auth.id && !isAdmin) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to manage this course.'));
      return;
    }

    next();
  };
}


export function requireEnrollmentOwnerOrInstructorOrAdmin(parameterName = 'enrollmentId'): RequestHandler {
  return async (request, _response, next) => {
    if (!request.auth) {
      next(unauthenticated());
      return;
    }

    const enrollmentId = request.params[parameterName];
    if (typeof enrollmentId !== 'string' || enrollmentId.length === 0) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested enrollment was not found.'));
      return;
    }

    const [enrollment] = await db
      .select({ userId: enrollments.userId, instructorId: courses.instructorId })
      .from(enrollments)
      .innerJoin(
        courses,
        and(eq(courses.id, enrollments.courseId), eq(courses.tenantId, enrollments.tenantId)),
      )
      .where(and(
        eq(enrollments.id, enrollmentId),
        eq(enrollments.tenantId, request.auth.tenantId),
      ))
      .limit(1);

    if (!enrollment) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested enrollment was not found.'));
      return;
    }

    const isAdmin = request.auth.roles.includes('admin');
    const isStudentOwner = request.auth.roles.includes('student') && enrollment.userId === request.auth.id;
    const isCourseInstructor = request.auth.roles.includes('instructor') && enrollment.instructorId === request.auth.id;

    if (!isAdmin && !isStudentOwner && !isCourseInstructor) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to access this enrollment.'));
      return;
    }

    next();
  };
}

export function requireModuleOwnerOrAdmin(parameterName = 'moduleId'): RequestHandler {
  return async (request, _response, next) => {
    if (!request.auth) {
      next(unauthenticated());
      return;
    }

    const moduleId = request.params[parameterName];
    if (typeof moduleId !== 'string' || moduleId.length === 0) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested module was not found.'));
      return;
    }

    const [module] = await db
      .select({ instructorId: courses.instructorId })
      .from(modules)
      .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
      .where(and(eq(modules.id, moduleId), eq(modules.tenantId, request.auth.tenantId)))
      .limit(1);

    if (!module) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested module was not found.'));
      return;
    }

    const isAdmin = request.auth.roles.includes('admin');
    if (module.instructorId !== request.auth.id && !isAdmin) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to manage this module.'));
      return;
    }

    next();
  };
}

export function requireLectureOwnerOrAdmin(parameterName = 'lectureId'): RequestHandler {
  return async (request, _response, next) => {
    if (!request.auth) {
      next(unauthenticated());
      return;
    }

    const lectureId = request.params[parameterName];
    if (typeof lectureId !== 'string' || lectureId.length === 0) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested lecture was not found.'));
      return;
    }

    const [lecture] = await db
      .select({ instructorId: courses.instructorId })
      .from(lectures)
      .innerJoin(modules, and(eq(modules.id, lectures.moduleId), eq(modules.tenantId, lectures.tenantId)))
      .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
      .where(and(eq(lectures.id, lectureId), eq(lectures.tenantId, request.auth.tenantId)))
      .limit(1);

    if (!lecture) {
      next(new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested lecture was not found.'));
      return;
    }

    const isAdmin = request.auth.roles.includes('admin');
    if (lecture.instructorId !== request.auth.id && !isAdmin) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to manage this lecture.'));
      return;
    }

    next();
  };
}
