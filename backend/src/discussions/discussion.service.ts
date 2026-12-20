import { and, asc, count, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  auditLogs,
  courses,
  discussionPosts,
  discussionThreads,
  enrollments,
  users,
} from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import { HIDDEN_POST_MESSAGE } from '../moderation/constants.js';
import type {
  DiscussionListQuery,
  DiscussionReplyCreateInput,
  DiscussionThreadCreateInput,
} from './validation.js';

function notFound(message = 'The requested discussion resource was not found.'): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', message);
}

function forbidden(message = 'You do not have permission to access this resource.'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

async function getReadableCourse(
  tenantId: string,
  courseId: string,
  userId: string,
  roles: string[],
) {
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
  if (roles.includes('admin')) return course;
  if (roles.includes('instructor') && course.instructorId === userId) return course;

  if (roles.includes('student') && course.status === 'approved') {
    const [enrollment] = await db.select({ id: enrollments.id }).from(enrollments).where(and(
      eq(enrollments.tenantId, tenantId),
      eq(enrollments.courseId, courseId),
      eq(enrollments.userId, userId),
    )).limit(1);
    if (enrollment) return course;
  }

  if (roles.includes('instructor') && course.instructorId !== userId) {
    throw forbidden('This course belongs to another instructor.');
  }
  throw notFound('The course is not available to this account.');
}

async function getCourseForPosting(
  tenantId: string,
  courseId: string,
  userId: string,
  roles: string[],
) {
  const course = await getReadableCourse(tenantId, courseId, userId, roles);
  if (roles.includes('admin')) {
    throw forbidden('Admins have read-only discussion access; moderation is handled separately.');
  }
  if (roles.includes('instructor') && course.instructorId === userId) return course;
  if (roles.includes('student')) return course;
  throw forbidden('Only an enrolled Student or the course Instructor can post in this discussion.');
}

function pagination(input: DiscussionListQuery, total: number) {
  return {
    page: input.page,
    limit: input.limit,
    total,
    total_pages: Math.ceil(total / input.limit),
  };
}

export async function createDiscussionThread(
  tenantId: string,
  courseId: string,
  actorId: string,
  roles: string[],
  input: DiscussionThreadCreateInput,
) {
  await getCourseForPosting(tenantId, courseId, actorId, roles);

  return db.transaction(async (tx) => {
    const [thread] = await tx.insert(discussionThreads).values({
      tenantId,
      courseId,
      createdBy: actorId,
      title: input.title,
    }).returning({
      id: discussionThreads.id,
      title: discussionThreads.title,
      createdAt: discussionThreads.createdAt,
    });
    if (!thread) throw new AppError(500, 'DISCUSSION_CREATE_FAILED', 'The discussion could not be created.');

    const [post] = await tx.insert(discussionPosts).values({
      tenantId,
      threadId: thread.id,
      userId: actorId,
      content: input.content,
    }).returning({
      id: discussionPosts.id,
      parentPostId: discussionPosts.parentPostId,
      content: discussionPosts.content,
      createdAt: discussionPosts.createdAt,
    });
    if (!post) throw new AppError(500, 'DISCUSSION_POST_CREATE_FAILED', 'The initial discussion post could not be created.');

    const [author] = await tx.select({ id: users.id, fullName: users.fullName }).from(users).where(and(
      eq(users.tenantId, tenantId),
      eq(users.id, actorId),
    )).limit(1);
    if (!author) throw notFound('The discussion author was not found.');

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'discussion.thread.created',
      entity: 'discussion_thread',
      entityId: thread.id,
      metadata: { courseId, initialPostId: post.id },
    });

    return {
      thread: {
        id: thread.id,
        course_id: courseId,
        title: thread.title,
        created_by: { id: author.id, full_name: author.fullName },
        post_count: 1,
        created_at: thread.createdAt.toISOString(),
      },
      initial_post: {
        id: post.id,
        parent_post_id: post.parentPostId,
        content: post.content,
        is_hidden: false,
        author: { id: author.id, full_name: author.fullName },
        created_at: post.createdAt.toISOString(),
      },
    };
  });
}

export async function listCourseDiscussionThreads(
  tenantId: string,
  courseId: string,
  userId: string,
  roles: string[],
  input: DiscussionListQuery,
) {
  await getReadableCourse(tenantId, courseId, userId, roles);
  const where = and(
    eq(discussionThreads.tenantId, tenantId),
    eq(discussionThreads.courseId, courseId),
  );
  const total = (await db.select({ total: count() }).from(discussionThreads).where(where))[0]?.total ?? 0;
  const rows = await db.select({
    id: discussionThreads.id,
    title: discussionThreads.title,
    createdAt: discussionThreads.createdAt,
    creatorId: users.id,
    creatorName: users.fullName,
    postCount: count(discussionPosts.id),
  }).from(discussionThreads)
    .innerJoin(users, and(
      eq(users.id, discussionThreads.createdBy),
      eq(users.tenantId, discussionThreads.tenantId),
    ))
    .leftJoin(discussionPosts, and(
      eq(discussionPosts.tenantId, discussionThreads.tenantId),
      eq(discussionPosts.threadId, discussionThreads.id),
    ))
    .where(where)
    .groupBy(
      discussionThreads.id,
      discussionThreads.tenantId,
      discussionThreads.courseId,
      discussionThreads.createdBy,
      discussionThreads.title,
      discussionThreads.createdAt,
      users.id,
      users.fullName,
    )
    .orderBy(desc(discussionThreads.createdAt), desc(discussionThreads.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  return {
    threads: rows.map((row) => ({
      id: row.id,
      course_id: courseId,
      title: row.title,
      created_by: { id: row.creatorId, full_name: row.creatorName },
      post_count: row.postCount,
      created_at: row.createdAt.toISOString(),
    })),
    pagination: pagination(input, total),
  };
}

export async function getCourseDiscussionThread(
  tenantId: string,
  courseId: string,
  threadId: string,
  userId: string,
  roles: string[],
  input: DiscussionListQuery,
) {
  await getReadableCourse(tenantId, courseId, userId, roles);
  const [thread] = await db.select({
    id: discussionThreads.id,
    title: discussionThreads.title,
    createdAt: discussionThreads.createdAt,
    creatorId: users.id,
    creatorName: users.fullName,
  }).from(discussionThreads)
    .innerJoin(users, and(
      eq(users.id, discussionThreads.createdBy),
      eq(users.tenantId, discussionThreads.tenantId),
    ))
    .where(and(
      eq(discussionThreads.tenantId, tenantId),
      eq(discussionThreads.courseId, courseId),
      eq(discussionThreads.id, threadId),
    )).limit(1);

  if (!thread) throw notFound('The discussion thread was not found.');

  const postWhere = and(
    eq(discussionPosts.tenantId, tenantId),
    eq(discussionPosts.threadId, threadId),
  );
  const total = (await db.select({ total: count() }).from(discussionPosts).where(postWhere))[0]?.total ?? 0;
  const posts = await db.select({
    id: discussionPosts.id,
    parentPostId: discussionPosts.parentPostId,
    content: discussionPosts.content,
    isHidden: discussionPosts.isHidden,
    createdAt: discussionPosts.createdAt,
    authorId: users.id,
    authorName: users.fullName,
  }).from(discussionPosts)
    .innerJoin(users, and(
      eq(users.id, discussionPosts.userId),
      eq(users.tenantId, discussionPosts.tenantId),
    ))
    .where(postWhere)
    .orderBy(asc(discussionPosts.createdAt), asc(discussionPosts.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  return {
    thread: {
      id: thread.id,
      course_id: courseId,
      title: thread.title,
      created_by: { id: thread.creatorId, full_name: thread.creatorName },
      post_count: total,
      created_at: thread.createdAt.toISOString(),
    },
    posts: posts.map((post) => ({
      id: post.id,
      parent_post_id: post.parentPostId,
      content: post.isHidden ? HIDDEN_POST_MESSAGE : post.content,
      is_hidden: post.isHidden,
      author: { id: post.authorId, full_name: post.authorName },
      created_at: post.createdAt.toISOString(),
    })),
    pagination: pagination(input, total),
  };
}

export async function createDiscussionReply(
  tenantId: string,
  courseId: string,
  threadId: string,
  actorId: string,
  roles: string[],
  input: DiscussionReplyCreateInput,
) {
  await getCourseForPosting(tenantId, courseId, actorId, roles);
  const [thread] = await db.select({ id: discussionThreads.id }).from(discussionThreads).where(and(
    eq(discussionThreads.tenantId, tenantId),
    eq(discussionThreads.courseId, courseId),
    eq(discussionThreads.id, threadId),
  )).limit(1);
  if (!thread) throw notFound('The discussion thread was not found.');

  return db.transaction(async (tx) => {
    // Lock the parent while checking visibility and inserting the reply. This
    // prevents a reply from racing with a moderator's soft-hide operation.
    const [parent] = await tx.select({ id: discussionPosts.id, isHidden: discussionPosts.isHidden })
      .from(discussionPosts)
      .where(and(
        eq(discussionPosts.tenantId, tenantId),
        eq(discussionPosts.threadId, threadId),
        eq(discussionPosts.id, input.parent_post_id),
      ))
      .for('update')
      .limit(1);
    if (!parent) throw notFound('The parent post was not found in this discussion thread.');
    if (parent.isHidden) throw new AppError(409, 'PARENT_POST_HIDDEN', 'A reply cannot be added to a post hidden by a moderator.');

    const [post] = await tx.insert(discussionPosts).values({
      tenantId,
      threadId,
      userId: actorId,
      parentPostId: parent.id,
      content: input.content,
    }).returning({
      id: discussionPosts.id,
      parentPostId: discussionPosts.parentPostId,
      content: discussionPosts.content,
      createdAt: discussionPosts.createdAt,
    });
    if (!post) throw new AppError(500, 'DISCUSSION_REPLY_CREATE_FAILED', 'The discussion reply could not be created.');

    const [author] = await tx.select({ id: users.id, fullName: users.fullName }).from(users).where(and(
      eq(users.tenantId, tenantId),
      eq(users.id, actorId),
    )).limit(1);
    if (!author) throw notFound('The reply author was not found.');

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'discussion.post.created',
      entity: 'discussion_post',
      entityId: post.id,
      metadata: { courseId, threadId, parentPostId: post.parentPostId },
    });

    return {
      post: {
        id: post.id,
        parent_post_id: post.parentPostId,
        content: post.content,
        is_hidden: false,
        author: { id: author.id, full_name: author.fullName },
        created_at: post.createdAt.toISOString(),
      },
    };
  });
}
