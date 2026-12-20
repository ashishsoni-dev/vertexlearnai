import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { eq, inArray } from 'drizzle-orm';
import { createAccessToken, createRefreshToken, hashRefreshToken } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import { courses, enrollments, lectures, modules, refreshSessions, roles, tenants, userRoles, users } from '../../src/db/schema/index.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { verifyPlaybackToken } from '../../src/media/playback-token.js';
import { createApp } from '../../src/app.js';

const playbackSecret = 'integration-playback-secret-with-at-least-32-bytes';
const createdTenantIds: string[] = [];
const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
const createdModuleIds: string[] = [];
const createdLectureIds: string[] = [];

interface Identity {
  id: string;
  tenantId: string;
  token: string;
}

async function createTenant(): Promise<string> {
  const id = randomUUID();
  await db.insert(tenants).values({ id, name: `Playback tenant ${id}`, slug: `playback-${id}` });
  createdTenantIds.push(id);
  return id;
}

async function createIdentity(tenantId: string, roleName: 'student' | 'instructor'): Promise<Identity> {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);
  await db.insert(users).values({
    id,
    tenantId,
    fullName: `Playback ${roleName}`,
    email: `${id}@example.test`,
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
  return { id, tenantId, token: await createAccessToken({ userId: id, tenantId, sessionId }) };
}

async function createMediaCourse(tenantId: string, instructorId: string) {
  const [course] = await db.insert(courses).values({
    tenantId,
    instructorId,
    title: `Playback course ${randomUUID()}`,
    price: '0',
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(course);
  createdCourseIds.push(course.id);
  return course.id;
}

async function createLecture(tenantId: string, courseId: string, hasMedia: boolean) {
  const [module] = await db.insert(modules).values({
    tenantId,
    courseId,
    title: `Playback module ${randomUUID()}`,
    orderIndex: createdModuleIds.length,
  }).returning({ id: modules.id });
  assert.ok(module);
  createdModuleIds.push(module.id);
  const [lecture] = await db.insert(lectures).values({
    tenantId,
    moduleId: module.id,
    title: `Playback lecture ${randomUUID()}`,
    orderIndex: 0,
    videoObjectKey: hasMedia ? `synthetic-fixtures/${tenantId}/${courseId}/master.m3u8` : null,
  }).returning({ id: lectures.id });
  assert.ok(lecture);
  createdLectureIds.push(lecture.id);
  return lecture.id;
}

async function startServer(playbackTokenSecret?: string) {
  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
    ...(playbackTokenSecret ? { mediaPlaybackTokenSecret: playbackTokenSecret } : {}),
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}/api/v1` };
}

test('playback token issuance verifies enrolled Student scope and never exposes object keys', async () => {
  const tenantId = await createTenant();
  const otherTenantId = await createTenant();
  const instructor = await createIdentity(tenantId, 'instructor');
  const student = await createIdentity(tenantId, 'student');
  const otherStudent = await createIdentity(tenantId, 'student');
  const crossTenantStudent = await createIdentity(otherTenantId, 'student');
  const courseId = await createMediaCourse(tenantId, instructor.id);
  const lectureId = await createLecture(tenantId, courseId, true);
  const lectureWithoutMediaId = await createLecture(tenantId, courseId, false);
  await db.insert(enrollments).values({ tenantId, userId: student.id, courseId });

  const { server, baseUrl } = await startServer(playbackSecret);
  const { server: disabledServer, baseUrl: disabledBaseUrl } = await startServer();

  async function request(base: string, lecture: string, identity: Identity) {
    return fetch(`${base}/lectures/${lecture}/playback-token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${identity.token}` },
    });
  }

  try {
    const success = await request(baseUrl, lectureId, student);
    assert.equal(success.status, 200);
    const result = await success.json() as {
      playback_token: string;
      token_type: string;
      expires_at: string;
      expires_in_seconds: number;
      gateway_path: string;
    };
    assert.equal(result.token_type, 'Bearer');
    assert.equal(result.expires_in_seconds, 180);
    assert.equal(result.gateway_path, `/hls/${tenantId}/${courseId}/${lectureId}/master.m3u8`);
    assert.equal(result.playback_token.length > 40, true);
    assert.equal(JSON.stringify(result).includes('synthetic-fixtures'), false);
    const claims = verifyPlaybackToken(result.playback_token, playbackSecret);
    assert.equal(claims?.sub, student.id);
    assert.equal(claims?.tenant_id, tenantId);
    assert.equal(claims?.course_id, courseId);
    assert.equal(claims?.lecture_id, lectureId);
    assert.equal(Date.parse(result.expires_at), (claims?.exp ?? 0) * 1000);

    const noEnrollment = await request(baseUrl, lectureId, otherStudent);
    assert.equal(noEnrollment.status, 404);
    const crossTenant = await request(baseUrl, lectureId, crossTenantStudent);
    assert.equal(crossTenant.status, 404);
    const instructorDenied = await request(baseUrl, lectureId, instructor);
    assert.equal(instructorDenied.status, 403);

    const noMedia = await request(baseUrl, lectureWithoutMediaId, student);
    assert.equal(noMedia.status, 409);
    assert.equal((await noMedia.json() as { error: { code: string } }).error.code, 'MEDIA_NOT_AVAILABLE');

    const disabled = await request(disabledBaseUrl, lectureId, student);
    assert.equal(disabled.status, 503);
    assert.equal((await disabled.json() as { error: { code: string } }).error.code, 'PLAYBACK_NOT_CONFIGURED');
  } finally {
    await Promise.all([
      new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
      new Promise<void>((resolve, reject) => disabledServer.close((error) => error ? reject(error) : resolve())),
    ]);
  }
});

test.after(async () => {
  try {
    if (createdCourseIds.length > 0) {
      await db.delete(enrollments).where(inArray(enrollments.courseId, createdCourseIds));
    }
    if (createdLectureIds.length > 0) {
      await db.delete(lectures).where(inArray(lectures.id, createdLectureIds));
    }
    if (createdModuleIds.length > 0) {
      await db.delete(modules).where(inArray(modules.id, createdModuleIds));
    }
    if (createdCourseIds.length > 0) {
      await db.delete(courses).where(inArray(courses.id, createdCourseIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(refreshSessions).where(inArray(refreshSessions.userId, createdUserIds));
      await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    if (createdTenantIds.length > 0) await db.delete(tenants).where(inArray(tenants.id, createdTenantIds));
  } finally {
    await closeRateLimitRedisClient();
    await databasePool.end();
  }
});
