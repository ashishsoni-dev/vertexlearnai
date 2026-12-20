import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';
import { and, eq, inArray } from 'drizzle-orm';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import {
  certificates,
  courses,
  enrollments,
  lectureProgress,
  lectures,
  modules,
  quizAttempts,
  quizQuestions,
  quizzes,
  recommendations,
  roles,
  streaks,
  userBadges,
  userRoles,
  users,
} from '../../src/db/schema/index.js';
import {
  awardPerfectQuizAchievement,
  getCertificatePdf,
  getMyRecommendations,
  getMyStreak,
  listMyBadges,
  listMyCertificates,
  maybeIssueCourseCertificate,
  recordLearningActivity,
} from '../../src/outcomes/outcomes.service.js';
import { seedReferenceData } from '../../src/db/seed.js';

const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
const createdModuleIds: string[] = [];
const createdLectureIds: string[] = [];
const createdQuizIds: string[] = [];
const createdAttemptIds: string[] = [];
const createdEnrollmentIds: string[] = [];

async function createUser(tenantId: string, roleName: 'student' | 'instructor') {
  const id = randomUUID();
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
  assert.ok(role);

  await db.insert(users).values({
    id,
    tenantId,
    fullName: `P2-7 ${roleName} ${id.slice(0, 6)}`,
    email: `p27-${roleName}-${id}@example.test`,
    passwordHash: 'integration-test-only',
  });
  await db.insert(userRoles).values({ tenantId, userId: id, roleId: role.id });
  createdUserIds.push(id);
  return id;
}

test('P2-7 certificates, milestone badges, UTC streaks and recommendations are private and repeatable', async () => {
  const tenantId = await seedReferenceData();
  const studentId = await createUser(tenantId, 'student');
  const otherStudentId = await createUser(tenantId, 'student');
  const instructorId = await createUser(tenantId, 'instructor');

  const [sourceCourse] = await db.insert(courses).values({
    tenantId,
    instructorId,
    title: `P2-7 Source Course ${randomUUID()}`,
    category: 'Programming',
    difficulty: 'intermediate',
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(sourceCourse);
  createdCourseIds.push(sourceCourse.id);

  const candidateCourses = await db.insert(courses).values([
    { tenantId, instructorId, title: 'P2-7 Programming Candidate A', category: 'Programming', difficulty: 'beginner', status: 'approved' },
    { tenantId, instructorId, title: 'P2-7 Programming Candidate B', category: 'Programming', difficulty: 'intermediate', status: 'approved' },
    { tenantId, instructorId, title: 'P2-7 Paid Candidate', category: 'Programming', difficulty: 'beginner', price: '25.00', status: 'approved' },
    { tenantId, instructorId, title: 'P2-7 Different Category', category: 'Design', difficulty: 'beginner', status: 'approved' },
  ]).returning({ id: courses.id });
  createdCourseIds.push(...candidateCourses.map((course) => course.id));

  const [module] = await db.insert(modules).values({
    tenantId,
    courseId: sourceCourse.id,
    title: 'Completed learning module',
    orderIndex: 0,
  }).returning({ id: modules.id });
  assert.ok(module);
  createdModuleIds.push(module.id);

  const [emptyModule] = await db.insert(modules).values({
    tenantId,
    courseId: sourceCourse.id,
    title: 'Module awaiting its first lecture',
    orderIndex: 1,
  }).returning({ id: modules.id });
  assert.ok(emptyModule);
  createdModuleIds.push(emptyModule.id);

  const [lecture] = await db.insert(lectures).values({
    tenantId,
    moduleId: module.id,
    title: 'Completed lecture',
    durationSeconds: 90,
    orderIndex: 0,
  }).returning({ id: lectures.id });
  assert.ok(lecture);
  createdLectureIds.push(lecture.id);

  const [incompleteLecture] = await db.insert(lectures).values({
    tenantId,
    moduleId: module.id,
    title: 'Incomplete lecture',
    durationSeconds: 120,
    orderIndex: 1,
  }).returning({ id: lectures.id });
  assert.ok(incompleteLecture);
  createdLectureIds.push(incompleteLecture.id);

  const [enrollment] = await db.insert(enrollments).values({
    tenantId,
    userId: studentId,
    courseId: sourceCourse.id,
  }).returning({ id: enrollments.id });
  assert.ok(enrollment);
  createdEnrollmentIds.push(enrollment.id);

  await db.insert(lectureProgress).values({
    tenantId,
    enrollmentId: enrollment.id,
    lectureId: lecture.id,
    watchedSeconds: 90,
    completed: true,
    lastWatchedAt: new Date(),
  });

  const [quiz] = await db.insert(quizzes).values({
    tenantId,
    moduleId: module.id,
    title: 'Reviewed quiz performance',
    isPublished: true,
  }).returning({ id: quizzes.id });
  assert.ok(quiz);
  createdQuizIds.push(quiz.id);

  const [question] = await db.insert(quizQuestions).values({
    tenantId,
    quizId: quiz.id,
    questionText: 'A ten-point test question',
    questionType: 'mcq',
    orderIndex: 0,
    points: '10.00',
  }).returning({ id: quizQuestions.id });
  assert.ok(question);

  const attempts = await db.insert(quizAttempts).values([
    { tenantId, quizId: quiz.id, userId: studentId, status: 'reviewed', score: '4.00', submittedAt: new Date() },
    { tenantId, quizId: quiz.id, userId: studentId, status: 'reviewed', score: '10.00', submittedAt: new Date() },
  ]).returning({ id: quizAttempts.id });
  createdAttemptIds.push(...attempts.map((attempt) => attempt.id));

  assert.equal(
    await maybeIssueCourseCertificate(tenantId, studentId, sourceCourse.id),
    null,
    'a certificate must not issue until every lecture in the course is complete',
  );

  await db.insert(lectureProgress).values({
    tenantId,
    enrollmentId: enrollment.id,
    lectureId: incompleteLecture.id,
    watchedSeconds: 120,
    completed: true,
    lastWatchedAt: new Date(),
  });

  const issued = await maybeIssueCourseCertificate(tenantId, studentId, sourceCourse.id);
  assert.ok(issued, 'an empty module does not add a learning unit or block 100% lecture completion');
  const secondIssue = await maybeIssueCourseCertificate(tenantId, studentId, sourceCourse.id);
  assert.equal(secondIssue?.id, issued.id, 'retries must return the same certificate');

  const certificateList = await listMyCertificates(tenantId, studentId);
  assert.equal(certificateList.certificates.length, 1);
  assert.equal(certificateList.certificates[0]?.verification_id, issued.id);

  const pdf = await getCertificatePdf(tenantId, studentId, issued.id);
  assert.equal(pdf.bytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.match(pdf.fileName, new RegExp(issued.id));
  await assert.rejects(
    () => getCertificatePdf(tenantId, otherStudentId, issued.id),
    (error: unknown) => error instanceof Error && 'statusCode' in error && error.statusCode === 404,
  );

  const today = new Date().toISOString().slice(0, 10);
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(`${new Date(Date.parse(`${today}T00:00:00.000Z`) - offset * 86_400_000).toISOString().slice(0, 10)}T12:00:00.000Z`);
    await recordLearningActivity(tenantId, studentId, date);
  }
  const afterRepeat = await recordLearningActivity(tenantId, studentId, new Date());
  assert.equal(afterRepeat.current_streak, 7, 'multiple actions on one UTC day must not increase the streak');
  assert.equal(afterRepeat.longest_streak, 7);

  const lateEvent = await recordLearningActivity(tenantId, studentId, new Date(Date.now() - 3 * 86_400_000));
  assert.equal(lateEvent.current_streak, 7, 'an out-of-order older event must not reset a newer streak');
  assert.equal(lateEvent.last_active_date, today, 'an older event must not move the activity date backwards');

  await awardPerfectQuizAchievement(tenantId, studentId);
  await awardPerfectQuizAchievement(tenantId, studentId);
  const badges = await listMyBadges(tenantId, studentId);
  const badgeNames = badges.badges.map((badge) => badge.name).sort();
  assert.deepEqual(badgeNames, [
    '7-Day Learning Streak',
    'First Course Completed',
    'Perfect Quiz Score',
  ].sort());

  const streak = await getMyStreak(tenantId, studentId);
  assert.equal(streak.streak.current_streak, 7);
  assert.equal(streak.streak.longest_streak, 7);
  assert.equal(streak.streak.timezone, 'UTC');

  const suggestions = await getMyRecommendations(tenantId, studentId);
  assert.equal(suggestions.source_course?.id, sourceCourse.id);
  assert.equal(suggestions.source_course?.average_quiz_percent, 70);
  assert.deepEqual(
    suggestions.recommendations.map((item) => item.course_title),
    ['P2-7 Programming Candidate A', 'P2-7 Programming Candidate B'],
  );
  assert.ok(suggestions.recommendations.every((item) => item.score === 30));

  const persisted = await db.select({ id: recommendations.id }).from(recommendations).where(and(
    eq(recommendations.tenantId, tenantId),
    eq(recommendations.userId, studentId),
  ));
  assert.equal(persisted.length, 2);

  const [certificateRow] = await db.select({ id: certificates.id }).from(certificates).where(and(
    eq(certificates.tenantId, tenantId),
    eq(certificates.userId, studentId),
    eq(certificates.courseId, sourceCourse.id),
  )).limit(1);
  assert.equal(certificateRow?.id, issued.id);
});

test.after(async () => {
  if (createdUserIds.length > 0) {
    await db.delete(userBadges).where(inArray(userBadges.userId, createdUserIds));
    await db.delete(certificates).where(inArray(certificates.userId, createdUserIds));
    await db.delete(recommendations).where(inArray(recommendations.userId, createdUserIds));
    await db.delete(streaks).where(inArray(streaks.userId, createdUserIds));
    await db.delete(quizAttempts).where(inArray(quizAttempts.id, createdAttemptIds));
    await db.delete(lectureProgress).where(inArray(lectureProgress.lectureId, createdLectureIds));
    await db.delete(enrollments).where(inArray(enrollments.id, createdEnrollmentIds));
    await db.delete(lectures).where(inArray(lectures.id, createdLectureIds));
    await db.delete(quizzes).where(inArray(quizzes.id, createdQuizIds));
    await db.delete(modules).where(inArray(modules.id, createdModuleIds));
    await db.delete(courses).where(inArray(courses.id, createdCourseIds));
    await db.delete(userRoles).where(inArray(userRoles.userId, createdUserIds));
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closeRateLimitRedisClient();
  await databasePool.end();
});
