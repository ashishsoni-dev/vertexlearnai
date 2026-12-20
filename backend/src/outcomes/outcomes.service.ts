import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { db } from '../db/client.js';
import {
  badges,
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
  streaks,
  userBadges,
  users,
} from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';

const BADGE_NAMES = {
  firstCourse: 'First Course Completed',
  sevenDayStreak: '7-Day Learning Streak',
  perfectQuiz: 'Perfect Quiz Score',
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function shiftUtcDate(dateKey: string, offset: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  return utcDateKey(new Date(date.getTime() + offset * DAY_MS));
}

async function awardBadge(tenantId: string, userId: string, badgeName: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [badge] = await tx.select({ id: badges.id }).from(badges).where(and(
      eq(badges.tenantId, tenantId),
      eq(badges.name, badgeName),
    )).limit(1);

    if (!badge) {
      throw new AppError(500, 'BADGE_CATALOG_NOT_SEEDED', 'The default achievement badges have not been seeded.');
    }

    const [created] = await tx.insert(userBadges).values({
      tenantId,
      userId,
      badgeId: badge.id,
    }).onConflictDoNothing().returning({ badgeId: userBadges.badgeId });

    return Boolean(created);
  });
}

export async function recordLearningActivity(
  tenantId: string,
  userId: string,
  activityAt = new Date(),
) {
  const activityDate = utcDateKey(activityAt);
  const nextStreak = sql<number>`CASE
    WHEN ${streaks.lastActiveDate} > ${activityDate}::date THEN ${streaks.currentStreak}
    WHEN ${streaks.lastActiveDate} = ${activityDate}::date THEN ${streaks.currentStreak}
    WHEN ${streaks.lastActiveDate} = (${activityDate}::date - 1) THEN ${streaks.currentStreak} + 1
    ELSE 1
  END`;

  const [record] = await db.insert(streaks).values({
    tenantId,
    userId,
    currentStreak: 1,
    longestStreak: 1,
    lastActiveDate: activityDate,
    updatedAt: activityAt,
  }).onConflictDoUpdate({
    target: [streaks.tenantId, streaks.userId],
    set: {
      currentStreak: nextStreak,
      longestStreak: sql`GREATEST(${streaks.longestStreak}, ${nextStreak})`,
      lastActiveDate: sql`GREATEST(COALESCE(${streaks.lastActiveDate}, ${activityDate}::date), ${activityDate}::date)`,
      updatedAt: sql`GREATEST(${streaks.updatedAt}, ${activityAt})`,
    },
  }).returning({
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    lastActiveDate: streaks.lastActiveDate,
  });

  if (!record) throw new AppError(500, 'STREAK_UPDATE_FAILED', 'Learning activity could not be recorded.');
  if (record.currentStreak >= 7) await awardBadge(tenantId, userId, BADGE_NAMES.sevenDayStreak);

  return {
    current_streak: record.currentStreak,
    longest_streak: record.longestStreak,
    last_active_date: record.lastActiveDate,
    timezone: 'UTC',
  };
}

export async function getMyStreak(tenantId: string, userId: string) {
  const [record] = await db.select({
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    lastActiveDate: streaks.lastActiveDate,
  }).from(streaks).where(and(
    eq(streaks.tenantId, tenantId),
    eq(streaks.userId, userId),
  )).limit(1);

  if (!record) {
    return { streak: { current_streak: 0, longest_streak: 0, last_active_date: null, timezone: 'UTC' } };
  }

  const today = utcDateKey(new Date());
  const yesterday = shiftUtcDate(today, -1);
  const isActiveStreak = record.lastActiveDate === today || record.lastActiveDate === yesterday;
  const currentStreak = isActiveStreak ? record.currentStreak : 0;

  if (currentStreak >= 7) await awardBadge(tenantId, userId, BADGE_NAMES.sevenDayStreak);

  return {
    streak: {
      current_streak: currentStreak,
      longest_streak: record.longestStreak,
      last_active_date: record.lastActiveDate,
      timezone: 'UTC',
    },
  };
}

export async function awardPerfectQuizAchievement(tenantId: string, userId: string): Promise<void> {
  const [perfectAttempt] = await db.select({ id: quizAttempts.id })
    .from(quizAttempts)
    .innerJoin(quizQuestions, and(
      eq(quizQuestions.quizId, quizAttempts.quizId),
      eq(quizQuestions.tenantId, quizAttempts.tenantId),
    ))
    .where(and(
      eq(quizAttempts.tenantId, tenantId),
      eq(quizAttempts.userId, userId),
      eq(quizAttempts.status, 'reviewed'),
    ))
    .groupBy(quizAttempts.id, quizAttempts.score)
    .having(sql`${quizAttempts.score} = sum(${quizQuestions.points})`)
    .limit(1);

  if (perfectAttempt) await awardBadge(tenantId, userId, BADGE_NAMES.perfectQuiz);
}

export async function listMyBadges(tenantId: string, userId: string) {
  await awardPerfectQuizAchievement(tenantId, userId);
  const [streak] = await db.select({ currentStreak: streaks.currentStreak, lastActiveDate: streaks.lastActiveDate })
    .from(streaks)
    .where(and(eq(streaks.tenantId, tenantId), eq(streaks.userId, userId)))
    .limit(1);
  if (streak) {
    const today = utcDateKey(new Date());
    const yesterday = shiftUtcDate(today, -1);
    if ((streak.lastActiveDate === today || streak.lastActiveDate === yesterday) && streak.currentStreak >= 7) {
      await awardBadge(tenantId, userId, BADGE_NAMES.sevenDayStreak);
    }
  }

  const rows = await db.select({
    id: badges.id,
    name: badges.name,
    description: badges.description,
    iconObjectKey: badges.iconObjectKey,
    earnedAt: userBadges.earnedAt,
  }).from(userBadges)
    .innerJoin(badges, and(
      eq(badges.id, userBadges.badgeId),
      eq(badges.tenantId, userBadges.tenantId),
    ))
    .where(and(eq(userBadges.tenantId, tenantId), eq(userBadges.userId, userId)))
    .orderBy(desc(userBadges.earnedAt), asc(badges.name));

  return { badges: rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    icon_object_key: row.iconObjectKey,
    earned_at: row.earnedAt.toISOString(),
  })) };
}

export async function maybeIssueCourseCertificate(
  tenantId: string,
  userId: string,
  courseId: string,
) {
  return db.transaction(async (tx) => {
    const [completion] = await tx.select({
      totalModules: sql<number>`count(distinct ${modules.id})::int`,
      totalLectures: sql<number>`count(${lectures.id})::int`,
      completedLectures: sql<number>`count(${lectures.id}) FILTER (WHERE ${lectureProgress.completed} = true)::int`,
    }).from(modules)
      .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
      .innerJoin(enrollments, and(
        eq(enrollments.courseId, courses.id),
        eq(enrollments.tenantId, courses.tenantId),
        eq(enrollments.userId, userId),
      ))
      .leftJoin(lectures, and(eq(lectures.moduleId, modules.id), eq(lectures.tenantId, modules.tenantId)))
      .leftJoin(lectureProgress, and(
        eq(lectureProgress.tenantId, enrollments.tenantId),
        eq(lectureProgress.enrollmentId, enrollments.id),
        eq(lectureProgress.lectureId, lectures.id),
      ))
      .where(and(eq(courses.tenantId, tenantId), eq(courses.id, courseId), eq(courses.status, 'approved')));

    const totalModules = Number(completion?.totalModules ?? 0);
    const total = Number(completion?.totalLectures ?? 0);
    const completed = Number(completion?.completedLectures ?? 0);
    // The PRD progress model is lecture-based. Empty modules contain no learning
    // items and therefore do not reduce the learner's course-completion percentage.
    if (totalModules === 0 || total === 0 || completed !== total) return null;

    const [created] = await tx.insert(certificates).values({
      tenantId,
      userId,
      courseId,
    }).onConflictDoNothing({
      target: [certificates.tenantId, certificates.userId, certificates.courseId],
    }).returning({ id: certificates.id, issuedAt: certificates.issuedAt });

    const [certificate] = created ? [created] : await tx.select({
      id: certificates.id,
      issuedAt: certificates.issuedAt,
    }).from(certificates).where(and(
      eq(certificates.tenantId, tenantId),
      eq(certificates.userId, userId),
      eq(certificates.courseId, courseId),
    )).limit(1);

    if (!certificate) throw new AppError(500, 'CERTIFICATE_ISSUE_FAILED', 'The certificate could not be issued.');

    if (created) {
      const [countRow] = await tx.select({ total: sql<number>`count(*)::int` }).from(certificates).where(and(
        eq(certificates.tenantId, tenantId),
        eq(certificates.userId, userId),
      ));

      if (Number(countRow?.total ?? 0) === 1) {
        const [badge] = await tx.select({ id: badges.id }).from(badges).where(and(
          eq(badges.tenantId, tenantId),
          eq(badges.name, BADGE_NAMES.firstCourse),
        )).limit(1);
        if (!badge) throw new AppError(500, 'BADGE_CATALOG_NOT_SEEDED', 'The default achievement badges have not been seeded.');
        await tx.insert(userBadges).values({ tenantId, userId, badgeId: badge.id }).onConflictDoNothing();
      }
    }

    return {
      id: certificate.id,
      verification_id: certificate.id,
      issued_at: certificate.issuedAt.toISOString(),
    };
  });
}

export async function listMyCertificates(tenantId: string, userId: string) {
  const rows = await db.select({
    id: certificates.id,
    courseId: courses.id,
    courseTitle: courses.title,
    issuedAt: certificates.issuedAt,
  }).from(certificates)
    .innerJoin(courses, and(
      eq(courses.id, certificates.courseId),
      eq(courses.tenantId, certificates.tenantId),
    ))
    .where(and(eq(certificates.tenantId, tenantId), eq(certificates.userId, userId)))
    .orderBy(desc(certificates.issuedAt), asc(courses.title));

  return { certificates: rows.map((row) => ({
    id: row.id,
    verification_id: row.id,
    course_id: row.courseId,
    course_title: row.courseTitle,
    issued_at: row.issuedAt.toISOString(),
    download_url: `/api/v1/certificates/${row.id}/download`,
  })) };
}

function pdfSafeText(value: string): string {
  return value.normalize('NFKD').replace(/[^\x20-\x7E]/g, ' ');
}

export async function getCertificatePdf(tenantId: string, userId: string, certificateId: string) {
  const [record] = await db.select({
    id: certificates.id,
    issuedAt: certificates.issuedAt,
    fullName: users.fullName,
    courseTitle: courses.title,
  }).from(certificates)
    .innerJoin(users, and(eq(users.id, certificates.userId), eq(users.tenantId, certificates.tenantId)))
    .innerJoin(courses, and(eq(courses.id, certificates.courseId), eq(courses.tenantId, certificates.tenantId)))
    .where(and(
      eq(certificates.tenantId, tenantId),
      eq(certificates.userId, userId),
      eq(certificates.id, certificateId),
    )).limit(1);

  if (!record) throw new AppError(404, 'CERTIFICATE_NOT_FOUND', 'The certificate was not found.');

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Certificate of Completion - ${record.courseTitle}`);
  pdf.setAuthor('VertexLearn AI');
  pdf.setSubject('Course completion certificate');
  pdf.setCreator('VertexLearn AI Core LMS');

  const page = pdf.addPage([842, 595]);
  const titleFont = await pdf.embedFont(StandardFonts.HelveticaBold);
  const nameFont = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const bodyFont = await pdf.embedFont(StandardFonts.Helvetica);
  const ink = rgb(0.12, 0.19, 0.30);
  const accent = rgb(0.16, 0.39, 0.63);
  const muted = rgb(0.36, 0.41, 0.48);
  const drawCentered = (text: string, y: number, size: number, font: typeof bodyFont, color = ink) => {
    const safe = pdfSafeText(text);
    let fontSize = size;
    let width = font.widthOfTextAtSize(safe, fontSize);
    while (width > 720 && fontSize > 10) {
      fontSize -= 1;
      width = font.widthOfTextAtSize(safe, fontSize);
    }
    page.drawText(safe, { x: (842 - width) / 2, y, size: fontSize, font, color });
  };

  page.drawRectangle({ x: 28, y: 28, width: 786, height: 539, borderColor: accent, borderWidth: 3 });
  page.drawRectangle({ x: 40, y: 40, width: 762, height: 515, borderColor: rgb(0.78, 0.82, 0.87), borderWidth: 1 });
  drawCentered('VERTEXLEARN AI', 495, 14, titleFont, accent);
  drawCentered('CERTIFICATE OF COMPLETION', 425, 29, titleFont);
  drawCentered('This certificate is proudly presented to', 365, 16, bodyFont, muted);
  drawCentered(record.fullName, 310, 34, nameFont, accent);
  page.drawLine({ start: { x: 190, y: 292 }, end: { x: 652, y: 292 }, thickness: 1, color: rgb(0.78, 0.82, 0.87) });
  drawCentered('for successfully completing the course', 250, 16, bodyFont, muted);
  drawCentered(record.courseTitle, 205, 23, titleFont);
  drawCentered(`Issued on ${record.issuedAt.toISOString().slice(0, 10)}`, 130, 13, bodyFont, muted);
  drawCentered(`Certificate ID: ${record.id}`, 92, 10, bodyFont, muted);

  return {
    fileName: `vertexlearn-certificate-${record.id}.pdf`,
    bytes: Buffer.from(await pdf.save()),
  };
}

export async function getMyRecommendations(tenantId: string, userId: string) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${userId}))`);

    const attempts = await tx.select({
      attemptId: quizAttempts.id,
      sourceCourseId: courses.id,
      sourceCourseTitle: courses.title,
      category: courses.category,
      score: quizAttempts.score,
      totalPoints: sql<string>`sum(${quizQuestions.points})::numeric`,
    }).from(quizAttempts)
      .innerJoin(quizzes, and(eq(quizzes.id, quizAttempts.quizId), eq(quizzes.tenantId, quizAttempts.tenantId)))
      .innerJoin(modules, and(eq(modules.id, quizzes.moduleId), eq(modules.tenantId, quizzes.tenantId)))
      .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
      .innerJoin(quizQuestions, and(eq(quizQuestions.quizId, quizzes.id), eq(quizQuestions.tenantId, quizzes.tenantId)))
      .where(and(
        eq(quizAttempts.tenantId, tenantId),
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.status, 'reviewed'),
      ))
      .groupBy(quizAttempts.id, courses.id, courses.title, courses.category);

    const performanceByCourse = new Map<string, {
      courseId: string;
      courseTitle: string;
      category: string | null;
      earnedPoints: number;
      possiblePoints: number;
    }>();

    for (const attempt of attempts) {
      const possiblePoints = Number(attempt.totalPoints);
      const earnedPoints = Number(attempt.score ?? 0);
      if (!Number.isFinite(possiblePoints) || possiblePoints <= 0 || !Number.isFinite(earnedPoints)) continue;
      const current = performanceByCourse.get(attempt.sourceCourseId) ?? {
        courseId: attempt.sourceCourseId,
        courseTitle: attempt.sourceCourseTitle,
        category: attempt.category,
        earnedPoints: 0,
        possiblePoints: 0,
      };
      current.earnedPoints += earnedPoints;
      current.possiblePoints += possiblePoints;
      performanceByCourse.set(attempt.sourceCourseId, current);
    }

    const weakestCourse = [...performanceByCourse.values()]
      .map((item) => ({ ...item, averagePercent: (item.earnedPoints / item.possiblePoints) * 100 }))
      .sort((left, right) => left.averagePercent - right.averagePercent
        || left.courseTitle.localeCompare(right.courseTitle)
        || left.courseId.localeCompare(right.courseId))[0];

    let recommendationItems: Array<{
      courseId: string;
      reason: string;
      score: number;
    }> = [];

    if (weakestCourse?.category) {
      const candidates = await tx.select({ id: courses.id })
        .from(courses)
        .leftJoin(enrollments, and(
          eq(enrollments.tenantId, courses.tenantId),
          eq(enrollments.courseId, courses.id),
          eq(enrollments.userId, userId),
        ))
        .where(and(
          eq(courses.tenantId, tenantId),
          eq(courses.status, 'approved'),
          eq(courses.category, weakestCourse.category),
          sql`${courses.price} = 0`,
          isNull(enrollments.id),
          ne(courses.id, weakestCourse.courseId),
        ))
        .orderBy(asc(courses.title), asc(courses.id))
        .limit(3);

      const gapScore = Math.max(0, Math.min(100, Number((100 - weakestCourse.averagePercent).toFixed(2))));
      recommendationItems = candidates.map((course) => ({
        courseId: course.id,
        reason: `Quiz average: ${weakestCourse.averagePercent.toFixed(2)}% in "${weakestCourse.courseTitle.slice(0, 160)}". Related free courses can help strengthen this subject area.`,
        score: gapScore,
      }));
    }

    await tx.delete(recommendations).where(and(
      eq(recommendations.tenantId, tenantId),
      eq(recommendations.userId, userId),
    ));

    if (recommendationItems.length > 0) {
      await tx.insert(recommendations).values(recommendationItems.map((item) => ({
        tenantId,
        userId,
        recommendedCourseId: item.courseId,
        reason: item.reason,
        score: item.score.toFixed(2),
      })));
    }

    const rows = await tx.select({
      id: recommendations.id,
      courseId: courses.id,
      courseTitle: courses.title,
      reason: recommendations.reason,
      score: recommendations.score,
      createdAt: recommendations.createdAt,
    }).from(recommendations)
      .innerJoin(courses, and(
        eq(courses.id, recommendations.recommendedCourseId),
        eq(courses.tenantId, recommendations.tenantId),
      ))
      .where(and(eq(recommendations.tenantId, tenantId), eq(recommendations.userId, userId)))
      .orderBy(desc(recommendations.score), asc(courses.title), asc(courses.id));

    return {
      source_course: weakestCourse ? {
        id: weakestCourse.courseId,
        title: weakestCourse.courseTitle,
        average_quiz_percent: Number(weakestCourse.averagePercent.toFixed(2)),
      } : null,
      recommendations: rows.map((row) => ({
        id: row.id,
        course_id: row.courseId,
        course_title: row.courseTitle,
        reason: row.reason,
        score: row.score === null ? null : Number(row.score),
        created_at: row.createdAt.toISOString(),
      })),
    };
  });
}
