import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { courses, enrollments, lectures, modules } from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import { createPlaybackToken, isValidPlaybackTokenSecret, PLAYBACK_TOKEN_TTL_SECONDS } from './playback-token.js';

function notFound(): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested lecture was not found.');
}

export async function issueLecturePlaybackToken(
  tenantId: string,
  userId: string,
  lectureId: string,
  secret: string,
) {
  if (!isValidPlaybackTokenSecret(secret)) {
    throw new AppError(503, 'PLAYBACK_NOT_CONFIGURED', 'Lecture playback is not configured.');
  }

  const [record] = await db
    .select({
      lectureId: lectures.id,
      courseId: courses.id,
      videoObjectKey: lectures.videoObjectKey,
    })
    .from(lectures)
    .innerJoin(modules, and(eq(modules.id, lectures.moduleId), eq(modules.tenantId, lectures.tenantId)))
    .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
    .innerJoin(
      enrollments,
      and(
        eq(enrollments.tenantId, courses.tenantId),
        eq(enrollments.courseId, courses.id),
        eq(enrollments.userId, userId),
      ),
    )
    .where(and(
      eq(lectures.id, lectureId),
      eq(lectures.tenantId, tenantId),
      eq(courses.status, 'approved'),
    ))
    .limit(1);

  if (!record) throw notFound();
  if (!record.videoObjectKey) {
    throw new AppError(409, 'MEDIA_NOT_AVAILABLE', 'This lecture does not have an approved media asset.');
  }

  const issued = createPlaybackToken({
    sub: userId,
    tenant_id: tenantId,
    course_id: record.courseId,
    lecture_id: record.lectureId,
  }, secret);

  return {
    playback_token: issued.token,
    token_type: 'Bearer' as const,
    expires_at: new Date(issued.claims.exp * 1000).toISOString(),
    expires_in_seconds: PLAYBACK_TOKEN_TTL_SECONDS,
    gateway_path: `/hls/${tenantId}/${record.courseId}/${record.lectureId}/master.m3u8`,
  };
}
