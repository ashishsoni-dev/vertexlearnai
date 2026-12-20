import { and, count, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  auditLogs,
  contentReports,
  courses,
  discussionPosts,
  discussionThreads,
  enrollments,
  users,
} from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import type {
  DiscussionPostReportCreateInput,
  ModerationReportListQuery,
  ModerationReportReviewInput,
} from './validation.js';

function notFound(message: string): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', message);
}

function forbidden(message = 'You do not have permission to moderate this course.'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

async function getReportTarget(tenantId: string, courseId: string, threadId: string, postId: string) {
  const [target] = await db.select({
    postId: discussionPosts.id,
    postIsHidden: discussionPosts.isHidden,
    threadId: discussionThreads.id,
    courseId: courses.id,
    courseStatus: courses.status,
    instructorId: courses.instructorId,
  }).from(discussionPosts)
    .innerJoin(discussionThreads, and(
      eq(discussionThreads.tenantId, discussionPosts.tenantId),
      eq(discussionThreads.id, discussionPosts.threadId),
    ))
    .innerJoin(courses, and(
      eq(courses.tenantId, discussionThreads.tenantId),
      eq(courses.id, discussionThreads.courseId),
    ))
    .where(and(
      eq(discussionPosts.tenantId, tenantId),
      eq(discussionThreads.courseId, courseId),
      eq(discussionThreads.id, threadId),
      eq(discussionPosts.id, postId),
    )).limit(1);

  if (!target) throw notFound('The discussion post was not found in this course.');
  return target;
}

async function assertCanAccessDiscussion(
  tenantId: string,
  actorId: string,
  roles: string[],
  target: Awaited<ReturnType<typeof getReportTarget>>,
) {
  if (roles.includes('instructor')) {
    if (target.instructorId === actorId) return;
    if (!roles.includes('student')) throw forbidden('Instructors may report content only in their own courses.');
  }

  if (roles.includes('student') && target.courseStatus === 'approved') {
    const [enrollment] = await db.select({ id: enrollments.id }).from(enrollments).where(and(
      eq(enrollments.tenantId, tenantId),
      eq(enrollments.courseId, target.courseId),
      eq(enrollments.userId, actorId),
    )).limit(1);
    if (enrollment) return;
  }

  if (roles.includes('instructor')) {
    throw forbidden('Instructors may report content only in their own courses.');
  }
  throw notFound('The course is not available to this account.');
}

export async function createDiscussionPostReport(
  tenantId: string,
  courseId: string,
  threadId: string,
  postId: string,
  reporterId: string,
  roles: string[],
  input: DiscussionPostReportCreateInput,
) {
  const target = await getReportTarget(tenantId, courseId, threadId, postId);
  await assertCanAccessDiscussion(tenantId, reporterId, roles, target);
  return db.transaction(async (tx) => {
    // Lock the post so a concurrent moderation action cannot hide it between
    // the visibility check and creation of this report.
    const [lockedPost] = await tx.select({ isHidden: discussionPosts.isHidden })
      .from(discussionPosts)
      .where(and(
        eq(discussionPosts.tenantId, tenantId),
        eq(discussionPosts.threadId, threadId),
        eq(discussionPosts.id, postId),
      ))
      .for('update')
      .limit(1);
    if (!lockedPost) throw notFound('The discussion post no longer exists.');
    if (lockedPost.isHidden || target.postIsHidden) {
      throw conflict('POST_ALREADY_HIDDEN', 'This discussion post has already been hidden by a moderator.');
    }

    const [report] = await tx.insert(contentReports).values({
      tenantId,
      threadId,
      postId,
      reporterId,
      reason: input.reason,
    }).returning({
      id: contentReports.id,
      status: contentReports.status,
      createdAt: contentReports.createdAt,
    });
    if (!report) throw new AppError(500, 'CONTENT_REPORT_CREATE_FAILED', 'The content report could not be created.');

    await tx.insert(auditLogs).values({
      tenantId,
      actorId: reporterId,
      action: 'content_report.created',
      entity: 'content_report',
      entityId: report.id,
      metadata: { courseId, threadId, postId },
    });

    return {
      report: {
        id: report.id,
        course_id: courseId,
        thread_id: threadId,
        post_id: postId,
        status: report.status,
        created_at: report.createdAt.toISOString(),
      },
    };
  });
}

export async function listModerationReports(
  tenantId: string,
  actorId: string,
  roles: string[],
  input: ModerationReportListQuery,
) {
  if (!roles.includes('admin') && !roles.includes('instructor')) throw forbidden();

  const where = and(
    eq(contentReports.tenantId, tenantId),
    input.status ? eq(contentReports.status, input.status) : undefined,
    roles.includes('admin') ? undefined : eq(courses.instructorId, actorId),
  );

  const baseQuery = db.select({ total: count() }).from(contentReports)
    .innerJoin(discussionThreads, and(
      eq(discussionThreads.tenantId, contentReports.tenantId),
      eq(discussionThreads.id, contentReports.threadId),
    ))
    .innerJoin(courses, and(
      eq(courses.tenantId, discussionThreads.tenantId),
      eq(courses.id, discussionThreads.courseId),
    ));
  const total = (await baseQuery.where(where))[0]?.total ?? 0;

  const rows = await db.select({
    id: contentReports.id,
    courseId: courses.id,
    courseTitle: courses.title,
    threadId: discussionThreads.id,
    threadTitle: discussionThreads.title,
    postId: discussionPosts.id,
    postContent: discussionPosts.content,
    postIsHidden: discussionPosts.isHidden,
    reporterId: users.id,
    reporterName: users.fullName,
    reason: contentReports.reason,
    status: contentReports.status,
    reviewerId: contentReports.reviewerId,
    reviewedAt: contentReports.reviewedAt,
    resolutionNote: contentReports.resolutionNote,
    createdAt: contentReports.createdAt,
  }).from(contentReports)
    .innerJoin(discussionPosts, and(
      eq(discussionPosts.tenantId, contentReports.tenantId),
      eq(discussionPosts.threadId, contentReports.threadId),
      eq(discussionPosts.id, contentReports.postId),
    ))
    .innerJoin(discussionThreads, and(
      eq(discussionThreads.tenantId, contentReports.tenantId),
      eq(discussionThreads.id, contentReports.threadId),
    ))
    .innerJoin(courses, and(
      eq(courses.tenantId, discussionThreads.tenantId),
      eq(courses.id, discussionThreads.courseId),
    ))
    .innerJoin(users, and(
      eq(users.tenantId, contentReports.tenantId),
      eq(users.id, contentReports.reporterId),
    ))
    .where(where)
    .orderBy(desc(contentReports.createdAt), desc(contentReports.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  return {
    reports: rows.map((row) => ({
      id: row.id,
      course: { id: row.courseId, title: row.courseTitle },
      thread: { id: row.threadId, title: row.threadTitle },
      post: {
        id: row.postId,
        content: row.postContent,
        is_hidden: row.postIsHidden,
      },
      reporter: { id: row.reporterId, full_name: row.reporterName },
      reason: row.reason,
      status: row.status,
      reviewer_id: row.reviewerId,
      reviewed_at: row.reviewedAt?.toISOString() ?? null,
      resolution_note: row.resolutionNote,
      created_at: row.createdAt.toISOString(),
    })),
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      total_pages: Math.ceil(total / input.limit),
    },
  };
}

export async function reviewContentReport(
  tenantId: string,
  reportId: string,
  reviewerId: string,
  roles: string[],
  input: ModerationReportReviewInput,
) {
  if (!roles.includes('admin') && !roles.includes('instructor')) throw forbidden();

  return db.transaction(async (tx) => {
    const [report] = await tx.select({
      id: contentReports.id,
      threadId: contentReports.threadId,
      postId: contentReports.postId,
      status: contentReports.status,
      courseId: courses.id,
      instructorId: courses.instructorId,
      postIsHidden: discussionPosts.isHidden,
    }).from(contentReports)
      .innerJoin(discussionPosts, and(
        eq(discussionPosts.tenantId, contentReports.tenantId),
        eq(discussionPosts.threadId, contentReports.threadId),
        eq(discussionPosts.id, contentReports.postId),
      ))
      .innerJoin(discussionThreads, and(
        eq(discussionThreads.tenantId, contentReports.tenantId),
        eq(discussionThreads.id, contentReports.threadId),
      ))
      .innerJoin(courses, and(
        eq(courses.tenantId, discussionThreads.tenantId),
        eq(courses.id, discussionThreads.courseId),
      ))
      .where(and(
        eq(contentReports.tenantId, tenantId),
        eq(contentReports.id, reportId),
      )).for('update').limit(1);

    if (!report) throw notFound('The moderation report was not found.');
    if (!roles.includes('admin') && report.instructorId !== reviewerId) {
      throw forbidden('Instructors may moderate reported content only in their own courses.');
    }
    if (report.status !== 'pending') {
      throw conflict('REPORT_ALREADY_REVIEWED', 'This report has already been reviewed.');
    }

    const reviewedAt = new Date();
    const nextStatus = input.decision === 'resolve' ? 'resolved' : 'dismissed';

    if (input.decision === 'resolve' && !report.postIsHidden) {
      const [hiddenPost] = await tx.update(discussionPosts).set({
        isHidden: true,
        hiddenAt: reviewedAt,
        hiddenBy: reviewerId,
      }).where(and(
        eq(discussionPosts.tenantId, tenantId),
        eq(discussionPosts.threadId, report.threadId),
        eq(discussionPosts.id, report.postId),
        eq(discussionPosts.isHidden, false),
      )).returning({ id: discussionPosts.id });

      if (hiddenPost) {
        await tx.insert(auditLogs).values({
          tenantId,
          actorId: reviewerId,
          action: 'discussion.post.hidden',
          entity: 'discussion_post',
          entityId: report.postId,
          metadata: { reportId },
        });
      }
    }

    const [updated] = await tx.update(contentReports).set({
      status: nextStatus,
      reviewerId,
      reviewedAt,
      resolutionNote: input.resolution_note ?? null,
    }).where(and(
      eq(contentReports.tenantId, tenantId),
      eq(contentReports.id, reportId),
      eq(contentReports.status, 'pending'),
    )).returning({
      id: contentReports.id,
      status: contentReports.status,
      reviewedAt: contentReports.reviewedAt,
      resolutionNote: contentReports.resolutionNote,
    });
    if (!updated) throw conflict('REPORT_ALREADY_REVIEWED', 'This report has already been reviewed.');

    await tx.insert(auditLogs).values({
      tenantId,
      actorId: reviewerId,
      action: input.decision === 'resolve' ? 'content_report.resolved' : 'content_report.dismissed',
      entity: 'content_report',
      entityId: report.id,
      metadata: { postId: report.postId, courseId: report.courseId, resolutionNote: updated.resolutionNote },
    });

    return {
      report: {
        id: updated.id,
        status: updated.status,
        reviewer_id: reviewerId,
        reviewed_at: updated.reviewedAt?.toISOString() ?? null,
        resolution_note: updated.resolutionNote,
        post_hidden: input.decision === 'resolve' || report.postIsHidden,
      },
    };
  });
}
