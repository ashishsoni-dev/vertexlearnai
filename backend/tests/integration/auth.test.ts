import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Request, Response } from 'express';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { db } from '../../src/db/client.js';
import { courses, enrollments, refreshSessions, roles, tenants, userRoles, users } from '../../src/db/schema/index.js';
import { createAccessToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { requireCourseOwnerOrAdmin, requireEnrollmentOwnerOrInstructorOrAdmin, requireSelfOrAdmin } from '../../src/middleware/authentication.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import type { AuthContext } from '../../src/auth/types.js';
import { and, eq } from 'drizzle-orm';

function cookiePair(response: Response): string {
  const header = response.headers.get('set-cookie');
  assert.ok(header, 'Expected a refresh cookie.');
  const pair = header.split(';', 1)[0];
  assert.ok(pair?.startsWith('vertexlearn_refresh='));
  return pair;
}

function cookieValue(pair: string): string {
  return pair.slice('vertexlearn_refresh='.length);
}

function createIsolatedTestFetch(testIp: string) {
  return (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set('X-Forwarded-For', testIp);
    return fetch(input, { ...init, headers });
  };
}

async function checkCourseAccess(auth: AuthContext, courseId: string): Promise<unknown> {
  let nextError: unknown;
  await requireCourseOwnerOrAdmin()({ auth, params: { courseId } } as unknown as Request, {} as Response, (error) => {
    nextError = error;
  });
  return nextError;
}

async function checkEnrollmentAccess(auth: AuthContext, enrollmentId: string): Promise<unknown> {
  let nextError: unknown;
  await requireEnrollmentOwnerOrInstructorOrAdmin()(
    { auth, params: { enrollmentId } } as unknown as Request,
    {} as Response,
    (error) => { nextError = error; },
  );
  return nextError;
}

async function checkUserAccess(auth: AuthContext, userId: string): Promise<unknown> {
  let nextError: unknown;
  await requireSelfOrAdmin()(
    { auth, params: { userId } } as unknown as Request,
    {} as Response,
    (error) => { nextError = error; },
  );
  return nextError;
}

test('registration, login, refresh rotation, logout and current-user authorization work', async () => {
  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });
  // Use a per-run test IP so Redis auth counters from another integration test
  // or a recent local test run cannot consume this test's request allowance.
  const testIp = `192.0.2.${Math.floor(Math.random() * 254) + 1}`;
  const testFetch = createIsolatedTestFetch(testIp);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  const email = `auth-${randomUUID()}@example.test`;
  const password = 'Correct-Horse-Battery-7!';

  try {
    const invalidRegistration = await testFetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Auth Test', email, password, role: 'admin' }),
    });
    assert.equal(invalidRegistration.status, 400);

    const registration = await testFetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Auth Test Student', email, password }),
    });
    assert.equal(registration.status, 201);
    const registrationBody = await registration.json() as {
      access_token: string;
      user: { id: string; role: string; roles: string[] };
    };
    const userId = registrationBody.user.id;
    assert.equal(registrationBody.user.role, 'student');
    assert.deepEqual(registrationBody.user.roles, ['student']);
    assert.equal(typeof registrationBody.access_token, 'string');
    assert.equal(JSON.stringify(registrationBody).includes('refresh_token'), false);

    const registrationCookie = cookiePair(registration);
    assert.match(registration.headers.get('set-cookie') ?? '', /HttpOnly/i);
    assert.match(registration.headers.get('set-cookie') ?? '', /SameSite=Lax/i);
    assert.match(registration.headers.get('set-cookie') ?? '', /Path=\/api\/v1\/auth/i);
    assert.match(registration.headers.get('cache-control') ?? '', /no-store/i);

    const currentUser = await testFetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${registrationBody.access_token}` },
    });
    assert.equal(currentUser.status, 200);
    const currentUserBody = await currentUser.json() as { user: Record<string, unknown> };
    assert.equal(currentUserBody.user.email, email);
    assert.equal('password_hash' in currentUserBody.user, false);
    assert.equal('tenantId' in currentUserBody.user, false);

    const duplicateRegistration = await testFetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Auth Test Student', email, password }),
    });
    assert.equal(duplicateRegistration.status, 409);

    const wrongPassword = await testFetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Wrong-Password-123!' }),
    });
    const wrongPasswordBody = await wrongPassword.json();

    const unknownEmail = await testFetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `missing-${randomUUID()}@example.test`, password }),
    });
    const unknownEmailBody = await unknownEmail.json();
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    const wrongPasswordError = (wrongPasswordBody as { error: { code: string; message: string } }).error;
    const unknownEmailError = (unknownEmailBody as { error: { code: string; message: string } }).error;
    assert.deepEqual(wrongPasswordError, unknownEmailError);

    const refreshResponse = await testFetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: registrationCookie },
    });
    assert.equal(refreshResponse.status, 200);
    const refreshBody = await refreshResponse.json() as { access_token: string };
    const rotatedCookie = cookiePair(refreshResponse);
    assert.notEqual(cookieValue(rotatedCookie), cookieValue(registrationCookie));

    const reusedRefresh = await testFetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: registrationCookie },
    });
    assert.equal(reusedRefresh.status, 401);

    const revokedAccess = await testFetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${refreshBody.access_token}` },
    });
    assert.equal(revokedAccess.status, 401);

    const login = await testFetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    const loginBody = await login.json() as { access_token: string };
    const loginCookie = cookiePair(login);

    const [defaultTenant] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, env.DEFAULT_TENANT_SLUG))
      .limit(1);
    assert.ok(defaultTenant);

    const [session] = await db
      .select({ id: refreshSessions.id })
      .from(refreshSessions)
      .where(eq(refreshSessions.tokenHash, hashRefreshToken(cookieValue(loginCookie))))
      .limit(1);
    assert.ok(session);

    const wrongTenantToken = await createAccessToken({
      userId,
      tenantId: randomUUID(),
      sessionId: session.id,
    });
    const wrongTenantResponse = await testFetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${wrongTenantToken}` },
    });
    assert.equal(wrongTenantResponse.status, 401);

    const currentAuth: AuthContext = {
      id: userId,
      tenantId: defaultTenant.id,
      sessionId: session.id,
      full_name: 'Auth Test Student',
      email,
      avatar_url: null,
      role: 'student',
      roles: ['student'],
    };
    assert.equal(await checkUserAccess(currentAuth, userId), undefined);
    const [ownedCourse] = await db.insert(courses).values({
      tenantId: defaultTenant.id,
      instructorId: userId,
      title: `Owned course ${randomUUID()}`,
    }).returning({ id: courses.id });
    assert.ok(ownedCourse);
    const instructorAuth: AuthContext = { ...currentAuth, role: 'instructor', roles: ['instructor'] };
    assert.equal(await checkCourseAccess(instructorAuth, ownedCourse.id), undefined);
    const studentCourseAccess = await checkCourseAccess(currentAuth, ownedCourse.id);
    assert.equal((studentCourseAccess as { statusCode?: number }).statusCode, 403);

    const [ownEnrollment] = await db.insert(enrollments).values({
      tenantId: defaultTenant.id,
      userId,
      courseId: ownedCourse.id,
    }).returning({ id: enrollments.id });
    assert.ok(ownEnrollment);
    assert.equal(await checkEnrollmentAccess(currentAuth, ownEnrollment.id), undefined);
    assert.equal(await checkEnrollmentAccess(instructorAuth, ownEnrollment.id), undefined);
    const otherStudentAccess = await checkEnrollmentAccess({ ...currentAuth, id: randomUUID() }, ownEnrollment.id);
    assert.equal((otherStudentAccess as { statusCode?: number }).statusCode, 403);

    const secondUserId = randomUUID();
    await db.insert(users).values({
      id: secondUserId,
      tenantId: defaultTenant.id,
      fullName: 'Another Instructor',
      email: `${secondUserId}@example.test`,
      passwordHash: 'integration-test-only',
    });
    const otherUserAccess = await checkUserAccess(currentAuth, secondUserId);
    assert.equal((otherUserAccess as { statusCode?: number }).statusCode, 403);
    const [otherOwnedCourse] = await db.insert(courses).values({
      tenantId: defaultTenant.id,
      instructorId: secondUserId,
      title: `Other instructor course ${randomUUID()}`,
    }).returning({ id: courses.id });
    assert.ok(otherOwnedCourse);
    const otherOwnerResult = await checkCourseAccess(instructorAuth, otherOwnedCourse.id);
    assert.equal((otherOwnerResult as { statusCode?: number }).statusCode, 403);
    const [otherOwnerEnrollment] = await db.insert(enrollments).values({
      tenantId: defaultTenant.id,
      userId: secondUserId,
      courseId: otherOwnedCourse.id,
    }).returning({ id: enrollments.id });
    assert.ok(otherOwnerEnrollment);
    const otherInstructorEnrollment = await checkEnrollmentAccess(instructorAuth, otherOwnerEnrollment.id);
    assert.equal((otherInstructorEnrollment as { statusCode?: number }).statusCode, 403);

    const otherTenantId = randomUUID();
    await db.insert(tenants).values({ id: otherTenantId, name: 'Auth Test Other Tenant', slug: `auth-test-${otherTenantId}` });
    const thirdUserId = randomUUID();
    await db.insert(users).values({
      id: thirdUserId,
      tenantId: otherTenantId,
      fullName: 'Other Tenant Instructor',
      email: `${thirdUserId}@example.test`,
      passwordHash: 'integration-test-only',
    });
    const [otherTenantCourse] = await db.insert(courses).values({
      tenantId: otherTenantId,
      instructorId: thirdUserId,
      title: `Other tenant course ${randomUUID()}`,
    }).returning({ id: courses.id });
    assert.ok(otherTenantCourse);
    const crossTenantResult = await checkCourseAccess(instructorAuth, otherTenantCourse.id);
    assert.equal((crossTenantResult as { statusCode?: number }).statusCode, 404);
    const [otherTenantEnrollment] = await db.insert(enrollments).values({
      tenantId: otherTenantId,
      userId: thirdUserId,
      courseId: otherTenantCourse.id,
    }).returning({ id: enrollments.id });
    assert.ok(otherTenantEnrollment);
    const crossTenantEnrollment = await checkEnrollmentAccess(instructorAuth, otherTenantEnrollment.id);
    assert.equal((crossTenantEnrollment as { statusCode?: number }).statusCode, 404);

    const adminAuth: AuthContext = { ...currentAuth, role: 'admin', roles: ['admin'] };
    assert.equal(await checkCourseAccess(adminAuth, otherOwnedCourse.id), undefined);
    assert.equal(await checkEnrollmentAccess(adminAuth, ownEnrollment.id), undefined);
    assert.equal(await checkUserAccess(adminAuth, secondUserId), undefined);
    const crossTenantAdminUser = await checkUserAccess(adminAuth, thirdUserId);
    assert.equal((crossTenantAdminUser as { statusCode?: number }).statusCode, 404);
    const crossTenantAdminCourse = await checkCourseAccess(adminAuth, otherTenantCourse.id);
    assert.equal((crossTenantAdminCourse as { statusCode?: number }).statusCode, 404);
    const crossTenantAdminEnrollment = await checkEnrollmentAccess(adminAuth, otherTenantEnrollment.id);
    assert.equal((crossTenantAdminEnrollment as { statusCode?: number }).statusCode, 404);

    const [instructorRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, 'instructor')).limit(1);
    assert.ok(instructorRole);
    await db.insert(userRoles).values({ tenantId: defaultTenant.id, userId, roleId: instructorRole.id }).onConflictDoNothing();

    const roleChanged = await testFetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.access_token}` },
    });
    const roleChangedBody = await roleChanged.json() as { user: { roles: string[] } };
    assert.deepEqual(roleChangedBody.user.roles, ['instructor', 'student']);

    await db.delete(userRoles).where(and(
      eq(userRoles.tenantId, defaultTenant.id),
      eq(userRoles.userId, userId),
      eq(userRoles.roleId, instructorRole.id),
    ));

    await db.update(users).set({ isActive: false }).where(eq(users.id, userId));
    const suspendedAccess = await testFetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.access_token}` },
    });
    assert.equal(suspendedAccess.status, 401);
    await db.update(users).set({ isActive: true }).where(eq(users.id, userId));

    const blockedLogout = await testFetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Cookie: loginCookie, Origin: 'https://untrusted.example.test' },
    });
    assert.equal(blockedLogout.status, 403);

    const logout = await testFetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Cookie: loginCookie },
    });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.get('set-cookie') ?? '', /Expires=Thu, 01 Jan 1970/i);

    const afterLogout = await testFetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.access_token}` },
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test.after(async () => {
  await closeRateLimitRedisClient();
});
