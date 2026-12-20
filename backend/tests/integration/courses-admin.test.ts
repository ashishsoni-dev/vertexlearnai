import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { closePlatformQueue } from '../../src/jobs/queue.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import { roles, tenants, users, userRoles, refreshSessions, courses, modules, lectures, courseApprovals, auditLogs, notifications } from '../../src/db/schema/index.js';
import { createApp } from '../../src/app.js';
import { seedReferenceData } from '../../src/db/seed.js';
import { closeCourseCache } from '../../src/config/course-cache.js';
import { eq, and, inArray } from 'drizzle-orm';

interface TestIdentity {
  id: string;
  tenantId: string;
  token: string;
  email: string;
}

const createdTenantIds: string[] = [];
const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
const createdModuleIds: string[] = [];
const createdLectureIds: string[] = [];

async function createTenant(name: string): Promise<string> {
  const id = randomUUID();
  await db.insert(tenants).values({ id, name, slug: `p24-${id}` });
  createdTenantIds.push(id);
  return id;
}

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor' | 'admin', label: string): Promise<TestIdentity> {
  const id = randomUUID();
  const email = `${label}-${id}@example.test`;
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);

  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-4 ${label}`,
    email,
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
  const token = await createAccessToken({ userId: id, tenantId, sessionId });
  return { id, tenantId, token, email };
}

test('course authoring, public catalogue, approval and Admin user controls work with ownership checks', async () => {
  const defaultTenantId = await seedReferenceData();
  const instructor = await createIdentity(defaultTenantId, 'instructor', 'instructor');
  const otherInstructor = await createIdentity(defaultTenantId, 'instructor', 'other-instructor');
  const student = await createIdentity(defaultTenantId, 'student', 'student');
  const admin = await createIdentity(defaultTenantId, 'admin', 'admin');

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
    const studentCreate = await request('/courses', 'POST', { title: 'Student cannot create' }, student.token);
    assert.equal(studentCreate.status, 403);

    const invalidCategory = await request('/courses', 'POST', {
      title: 'Invalid category length', category: 'x'.repeat(81),
    }, instructor.token);
    assert.equal(invalidCategory.status, 400);

    const uniqueTitle = `P2-4 Course ${randomUUID()}`;
    const createResponse = await request('/courses', 'POST', {
      title: uniqueTitle,
      description: 'A course created by an authenticated instructor.',
      category: 'Backend Development',
      difficulty: 'beginner',
      price: 0,
    }, instructor.token);
    assert.equal(createResponse.status, 201);
    const createBody = await createResponse.json() as { course: { id: string; status: string } };
    const courseId = createBody.course.id;
    createdCourseIds.push(courseId);
    assert.equal(createBody.course.status, 'pending');

    const hiddenCourse = await request(`/courses/${courseId}`);
    assert.equal(hiddenCourse.status, 404);

    const managedCourse = await request(`/instructor/courses/${courseId}`, 'GET', undefined, instructor.token);
    assert.equal(managedCourse.status, 200);

    const otherInstructorUpdate = await request(`/courses/${courseId}`, 'PUT', { title: 'Unauthorized edit' }, otherInstructor.token);
    assert.equal(otherInstructorUpdate.status, 403);

    const firstModuleResponse = await request(`/courses/${courseId}/modules`, 'POST', {
      title: 'Introduction', order_index: 0,
    }, instructor.token);
    assert.equal(firstModuleResponse.status, 201);
    const firstModule = (await firstModuleResponse.json() as { module: { id: string } }).module;
    createdModuleIds.push(firstModule.id);

    const duplicateModuleOrder = await request(`/courses/${courseId}/modules`, 'POST', {
      title: 'Duplicate order', order_index: 0,
    }, instructor.token);
    assert.equal(duplicateModuleOrder.status, 409);

    const secondModuleResponse = await request(`/courses/${courseId}/modules`, 'POST', {
      title: 'Advanced concepts', order_index: 1,
    }, instructor.token);
    assert.equal(secondModuleResponse.status, 201);
    const secondModule = (await secondModuleResponse.json() as { module: { id: string } }).module;
    createdModuleIds.push(secondModule.id);

    const wrongModuleOwner = await request(`/modules/${firstModule.id}`, 'PATCH', { title: 'Blocked' }, otherInstructor.token);
    assert.equal(wrongModuleOwner.status, 403);

    const reorderModulesResponse = await request(`/courses/${courseId}/modules/order`, 'PUT', {
      ordered_ids: [secondModule.id, firstModule.id],
    }, instructor.token);
    assert.equal(reorderModulesResponse.status, 204);

    const lectureResponse = await request(`/modules/${firstModule.id}/lectures`, 'POST', {
      title: 'First lecture', description: 'Metadata only', duration_seconds: 300, order_index: 0,
    }, instructor.token);
    assert.equal(lectureResponse.status, 201);
    const lecture = (await lectureResponse.json() as { lecture: { id: string } }).lecture;
    createdLectureIds.push(lecture.id);

    const duplicateLectureOrder = await request(`/modules/${firstModule.id}/lectures`, 'POST', {
      title: 'Duplicate lecture order', order_index: 0,
    }, instructor.token);
    assert.equal(duplicateLectureOrder.status, 409);

    const updateLectureResponse = await request(`/lectures/${lecture.id}`, 'PATCH', {
      title: 'Updated first lecture', transcript: 'A sample transcript for local testing.',
    }, instructor.token);
    assert.equal(updateLectureResponse.status, 200);

    const updateCourseResponse = await request(`/courses/${courseId}`, 'PUT', {
      title: `${uniqueTitle} Updated`,
    }, instructor.token);
    assert.equal(updateCourseResponse.status, 200);

    const pendingCourses: Array<{ id: string }> = [];
    let pendingPage = 1;
    let totalPendingPages = 1;
    do {
      const pendingQueue = await request(`/admin/courses/pending?page=${pendingPage}&limit=50`, 'GET', undefined, admin.token);
      assert.equal(pendingQueue.status, 200);
      const pendingBody = await pendingQueue.json() as {
        courses: Array<{ id: string }>;
        pagination: { total_pages: number };
      };
      pendingCourses.push(...pendingBody.courses);
      totalPendingPages = pendingBody.pagination.total_pages;
      pendingPage += 1;
    } while (!pendingCourses.some((course) => course.id === courseId) && pendingPage <= totalPendingPages);
    assert.ok(pendingCourses.some((course) => course.id === courseId));

    const warmCatalog = await request(`/courses?q=${encodeURIComponent(uniqueTitle)}%20Updated`);
    assert.equal(warmCatalog.status, 200);
    const warmCatalogBody = await warmCatalog.json() as { courses: Array<{ id: string }> };
    assert.equal(warmCatalogBody.courses.length, 0);

    const approvalResponse = await request(`/courses/${courseId}/approve`, 'POST', {
      decision: 'approved', comment: 'Reviewed the course outline.',
    }, admin.token);
    assert.equal(approvalResponse.status, 200);
    const approvalNotice = await db.select({ id: notifications.id, title: notifications.title })
      .from(notifications).where(and(
        eq(notifications.tenantId, defaultTenantId),
        eq(notifications.userId, instructor.id),
      ));
    assert.ok(approvalNotice.some((item) => item.title === 'Course approved'));

    const refreshedCatalog = await request(`/courses?q=${encodeURIComponent(uniqueTitle)}%20Updated`);
    assert.equal(refreshedCatalog.status, 200);
    const refreshedCatalogBody = await refreshedCatalog.json() as { courses: Array<{ id: string; status?: string }> };
    assert.ok(refreshedCatalogBody.courses.some((course) => course.id === courseId));

    const publicDetails = await request(`/courses/${courseId}`);
    assert.equal(publicDetails.status, 200);
    const detailsBody = await publicDetails.json() as { modules: Array<{ id: string; lectures: Array<{ id: string; has_video: boolean }> }> };
    assert.equal(detailsBody.modules[0]?.id, secondModule.id);
    assert.equal(detailsBody.modules[1]?.id, firstModule.id);
    assert.equal(detailsBody.modules[1]?.lectures[0]?.has_video, false);

    const adminList = await request(`/admin/users?q=${encodeURIComponent(instructor.email)}`, 'GET', undefined, admin.token);
    assert.equal(adminList.status, 200);
    const adminListBody = await adminList.json() as { users: Array<{ id: string; roles: string[] }> };
    assert.equal(adminListBody.users[0]?.id, instructor.id);
    assert.ok(adminListBody.users[0]?.roles.includes('instructor'));

    const assignRole = await request(`/admin/users/${student.id}/role`, 'PUT', {
      role: 'instructor', action: 'assign',
    }, admin.token);
    assert.equal(assignRole.status, 200);
    const updatedRoles = (await assignRole.json() as { user: { roles: string[] } }).user.roles;
    assert.deepEqual(updatedRoles, ['instructor', 'student']);

    const revokeRole = await request(`/admin/users/${student.id}/role`, 'PUT', {
      role: 'instructor', action: 'revoke',
    }, admin.token);
    assert.equal(revokeRole.status, 200);

    const suspendResponse = await request(`/admin/users/${student.id}/suspend`, 'PUT', { suspended: true }, admin.token);
    assert.equal(suspendResponse.status, 200);
    const suspendedMe = await request('/auth/me', 'GET', undefined, student.token);
    assert.equal(suspendedMe.status, 401);

    const activateResponse = await request(`/admin/users/${student.id}/suspend`, 'PUT', { suspended: false }, admin.token);
    assert.equal(activateResponse.status, 200);

    const approvalRows = await db.select({ id: courseApprovals.id })
      .from(courseApprovals)
      .where(and(eq(courseApprovals.tenantId, defaultTenantId), eq(courseApprovals.courseId, courseId)));
    assert.equal(approvalRows.length, 1);

    const auditRows = await db.select({ id: auditLogs.id }).from(auditLogs)
      .where(and(eq(auditLogs.tenantId, defaultTenantId), eq(auditLogs.entityId, courseId)));
    assert.ok(auditRows.length >= 3);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('Admin role and suspension controls protect the final active Admin and tenant boundary', async () => {
  const tenantId = await createTenant('P2-4 final Admin test tenant');
  const finalAdmin = await createIdentity(tenantId, 'admin', 'final-admin');
  const otherTenantId = await createTenant('P2-4 separate tenant');
  const otherTenantUser = await createIdentity(otherTenantId, 'student', 'other-tenant');

  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  try {
    const revokeFinalAdmin = await fetch(`${baseUrl}/admin/users/${finalAdmin.id}/role`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${finalAdmin.token}` },
      body: JSON.stringify({ role: 'admin', action: 'revoke' }),
    });
    assert.equal(revokeFinalAdmin.status, 409);

    const suspendFinalAdmin = await fetch(`${baseUrl}/admin/users/${finalAdmin.id}/suspend`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${finalAdmin.token}` },
      body: JSON.stringify({ suspended: true }),
    });
    assert.equal(suspendFinalAdmin.status, 409);

    const crossTenantUser = await fetch(`${baseUrl}/admin/users/${otherTenantUser.id}/role`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${finalAdmin.token}` },
      body: JSON.stringify({ role: 'instructor', action: 'assign' }),
    });
    assert.equal(crossTenantUser.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test.after(async () => {
  const defaultTenantId = (await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, env.DEFAULT_TENANT_SLUG)).limit(1))[0]?.id;
  const tenantIds = [...createdTenantIds, ...(defaultTenantId ? [defaultTenantId] : [])];

  if (createdCourseIds.length > 0) {
    for (const tenantId of tenantIds) {
      await db.delete(courseApprovals).where(and(eq(courseApprovals.tenantId, tenantId), inArray(courseApprovals.courseId, createdCourseIds)));
      await db.delete(auditLogs).where(and(eq(auditLogs.tenantId, tenantId), inArray(auditLogs.entityId, createdCourseIds)));
    }
  }
  if (createdModuleIds.length > 0) {
    for (const tenantId of tenantIds) {
      await db.delete(auditLogs).where(and(eq(auditLogs.tenantId, tenantId), inArray(auditLogs.entityId, createdModuleIds)));
    }
  }
  if (createdLectureIds.length > 0) {
    for (const tenantId of tenantIds) {
      await db.delete(auditLogs).where(and(eq(auditLogs.tenantId, tenantId), inArray(auditLogs.entityId, createdLectureIds)));
    }
  }
  if (createdUserIds.length > 0) {
    for (const tenantId of tenantIds) {
      await db.delete(notifications).where(and(eq(notifications.tenantId, tenantId), inArray(notifications.userId, createdUserIds)));
      await db.delete(auditLogs).where(and(eq(auditLogs.tenantId, tenantId), inArray(auditLogs.actorId, createdUserIds)));
      await db.delete(refreshSessions).where(and(eq(refreshSessions.tenantId, tenantId), inArray(refreshSessions.userId, createdUserIds)));
      await db.delete(userRoles).where(and(eq(userRoles.tenantId, tenantId), inArray(userRoles.userId, createdUserIds)));
    }
  }
  if (createdLectureIds.length > 0) {
    for (const tenantId of tenantIds) await db.delete(lectures).where(and(eq(lectures.tenantId, tenantId), inArray(lectures.id, createdLectureIds)));
  }
  if (createdModuleIds.length > 0) {
    for (const tenantId of tenantIds) await db.delete(modules).where(and(eq(modules.tenantId, tenantId), inArray(modules.id, createdModuleIds)));
  }
  if (createdCourseIds.length > 0) {
    for (const tenantId of tenantIds) await db.delete(courses).where(and(eq(courses.tenantId, tenantId), inArray(courses.id, createdCourseIds)));
  }
  if (createdUserIds.length > 0) {
    for (const tenantId of tenantIds) await db.delete(users).where(and(eq(users.tenantId, tenantId), inArray(users.id, createdUserIds)));
  }
  for (const tenantId of createdTenantIds) await db.delete(tenants).where(eq(tenants.id, tenantId));
  await closeCourseCache();
  await closePlatformQueue();
  await closeRateLimitRedisClient();
  await databasePool.end();
});
