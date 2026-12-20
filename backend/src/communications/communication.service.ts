import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { announcements, auditLogs, courses, enrollments, notifications, users } from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import { enqueueNotificationEmails } from '../jobs/queue.js';
import type {
  AnnouncementCreateInput,
  CommunicationListQuery,
  NotificationListQuery,
} from './validation.js';

function notFound(message = 'The requested communication resource was not found.'): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', message);
}

function forbidden(message = 'You do not have permission to access this resource.'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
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

export async function createCourseAnnouncement(
  tenantId: string,
  courseId: string,
  actorId: string,
  input: AnnouncementCreateInput,
) {
  const result = await db.transaction(async (tx) => {
    const [course] = await tx.select({
      id: courses.id,
      title: courses.title,
      instructorId: courses.instructorId,
      status: courses.status,
    }).from(courses).where(and(
      eq(courses.tenantId, tenantId),
      eq(courses.id, courseId),
    )).for('update').limit(1);

    if (!course) throw notFound('The requested course was not found.');
    if (course.instructorId !== actorId) {
      throw forbidden('Only the course instructor can publish an announcement.');
    }
    if (course.status !== 'approved') {
      throw conflict('COURSE_NOT_PUBLISHED', 'Announcements can only be published for approved courses.');
    }

    const [announcement] = await tx.insert(announcements).values({
      tenantId,
      courseId,
      postedBy: actorId,
      title: input.title,
      content: input.content,
    }).returning({
      id: announcements.id,
      title: announcements.title,
      content: announcements.content,
      createdAt: announcements.createdAt,
    });

    if (!announcement) throw new AppError(500, 'ANNOUNCEMENT_CREATE_FAILED', 'The announcement could not be published.');
    const [author] = await tx.select({ fullName: users.fullName }).from(users).where(and(
      eq(users.tenantId, tenantId),
      eq(users.id, actorId),
    )).limit(1);
    if (!author) throw notFound('The announcement author was not found.');

    const recipients = await tx.select({ userId: enrollments.userId }).from(enrollments)
      .innerJoin(users, and(
        eq(users.id, enrollments.userId),
        eq(users.tenantId, enrollments.tenantId),
      ))
      .where(and(
        eq(enrollments.tenantId, tenantId),
        eq(enrollments.courseId, courseId),
        eq(users.isActive, true),
      ));
    const uniqueRecipients = [...new Set(recipients.map((row) => row.userId))];

    const notificationRows = uniqueRecipients.length > 0
      ? await tx.insert(notifications).values(uniqueRecipients.map((userId) => ({
        tenantId,
        userId,
        title: `New announcement: ${announcement.title}`.slice(0, 150),
        body: `Your course "${course.title}" has a new announcement.`,
      }))).returning({ id: notifications.id })
      : [];

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'communication.announcement.published',
      entity: 'announcement',
      entityId: announcement.id,
      metadata: { courseId, notifiedStudentCount: uniqueRecipients.length },
    });

    return {
      announcement: {
        id: announcement.id,
        course_id: courseId,
        title: announcement.title,
        content: announcement.content,
        posted_by: { id: actorId, full_name: author.fullName },
        created_at: announcement.createdAt.toISOString(),
      },
      notified_students: uniqueRecipients.length,
      notificationIds: notificationRows.map((row) => row.id),
    };
  });

  await enqueueNotificationEmails(tenantId, result.notificationIds);
  return { announcement: result.announcement, notified_students: result.notified_students };
}

export async function listCourseAnnouncements(
  tenantId: string,
  courseId: string,
  userId: string,
  roles: string[],
  input: CommunicationListQuery,
) {
  await getReadableCourse(tenantId, courseId, userId, roles);

  const where = and(
    eq(announcements.tenantId, tenantId),
    eq(announcements.courseId, courseId),
  );
  const total = (await db.select({ total: count() }).from(announcements).where(where))[0]?.total ?? 0;
  const rows = await db.select({
    id: announcements.id,
    title: announcements.title,
    content: announcements.content,
    createdAt: announcements.createdAt,
    authorId: users.id,
    authorName: users.fullName,
  }).from(announcements)
    .innerJoin(users, and(
      eq(users.id, announcements.postedBy),
      eq(users.tenantId, announcements.tenantId),
    ))
    .where(where)
    .orderBy(desc(announcements.createdAt), desc(announcements.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  return {
    announcements: rows.map((row) => ({
      id: row.id,
      course_id: courseId,
      title: row.title,
      content: row.content,
      posted_by: { id: row.authorId, full_name: row.authorName },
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

export async function listMyNotifications(
  tenantId: string,
  userId: string,
  input: NotificationListQuery,
) {
  const conditions = [
    eq(notifications.tenantId, tenantId),
    eq(notifications.userId, userId),
    isNull(notifications.dismissedAt),
  ];
  if (input.status === 'read') conditions.push(eq(notifications.isRead, true));
  if (input.status === 'unread') conditions.push(eq(notifications.isRead, false));
  const where = and(...conditions);

  const total = (await db.select({ total: count() }).from(notifications).where(where))[0]?.total ?? 0;
  const unreadCount = (await db.select({ total: count() }).from(notifications).where(and(
    eq(notifications.tenantId, tenantId),
    eq(notifications.userId, userId),
    eq(notifications.isRead, false),
    isNull(notifications.dismissedAt),
  )))[0]?.total ?? 0;
  const rows = await db.select({
    id: notifications.id,
    title: notifications.title,
    body: notifications.body,
    isRead: notifications.isRead,
    readAt: notifications.readAt,
    createdAt: notifications.createdAt,
  }).from(notifications)
    .where(where)
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  return {
    notifications: rows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      is_read: row.isRead,
      read_at: row.readAt?.toISOString() ?? null,
      created_at: row.createdAt.toISOString(),
    })),
    unread_count: unreadCount,
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      total_pages: Math.ceil(total / input.limit),
    },
  };
}

export async function markNotificationRead(tenantId: string, userId: string, notificationId: string) {
  const [existing] = await db.select({
    id: notifications.id,
    isRead: notifications.isRead,
    readAt: notifications.readAt,
  }).from(notifications).where(and(
    eq(notifications.tenantId, tenantId),
    eq(notifications.userId, userId),
    eq(notifications.id, notificationId),
    isNull(notifications.dismissedAt),
  )).limit(1);

  if (!existing) throw notFound('The notification was not found.');
  if (existing.isRead) {
    return { id: existing.id, is_read: true, read_at: existing.readAt?.toISOString() ?? null };
  }

  const now = new Date();
  const [updated] = await db.update(notifications).set({ isRead: true, readAt: now }).where(and(
    eq(notifications.tenantId, tenantId),
    eq(notifications.userId, userId),
    eq(notifications.id, notificationId),
    eq(notifications.isRead, false),
    isNull(notifications.dismissedAt),
  )).returning({ id: notifications.id, readAt: notifications.readAt });

  if (!updated) {
    const [current] = await db.select({ id: notifications.id, isRead: notifications.isRead, readAt: notifications.readAt })
      .from(notifications).where(and(
        eq(notifications.tenantId, tenantId),
        eq(notifications.userId, userId),
        eq(notifications.id, notificationId),
        isNull(notifications.dismissedAt),
      )).limit(1);
    if (!current || !current.isRead) throw notFound('The notification was not found.');
    return { id: current.id, is_read: true, read_at: current.readAt?.toISOString() ?? null };
  }
  return { id: updated.id, is_read: true, read_at: updated.readAt?.toISOString() ?? now.toISOString() };
}

export async function markAllNotificationsRead(tenantId: string, userId: string) {
  const now = new Date();
  const updated = await db.update(notifications).set({ isRead: true, readAt: now }).where(and(
    eq(notifications.tenantId, tenantId),
    eq(notifications.userId, userId),
    eq(notifications.isRead, false),
    isNull(notifications.dismissedAt),
  )).returning({ id: notifications.id });

  return { updated_count: updated.length, read_at: now.toISOString() };
}

export async function dismissNotification(tenantId: string, userId: string, notificationId: string) {
  const [existing] = await db.select({
    id: notifications.id,
    dismissedAt: notifications.dismissedAt,
  }).from(notifications).where(and(
    eq(notifications.tenantId, tenantId),
    eq(notifications.userId, userId),
    eq(notifications.id, notificationId),
  )).limit(1);

  if (!existing) throw notFound('The notification was not found.');
  if (existing.dismissedAt) return { id: existing.id, dismissed: true };

  const now = new Date();
  const [updated] = await db.update(notifications).set({ dismissedAt: now }).where(and(
    eq(notifications.tenantId, tenantId),
    eq(notifications.userId, userId),
    eq(notifications.id, notificationId),
    isNull(notifications.dismissedAt),
  )).returning({ id: notifications.id });

  if (!updated) {
    const [current] = await db.select({ id: notifications.id, dismissedAt: notifications.dismissedAt })
      .from(notifications).where(and(
        eq(notifications.tenantId, tenantId),
        eq(notifications.userId, userId),
        eq(notifications.id, notificationId),
      )).limit(1);
    if (!current?.dismissedAt) throw notFound('The notification was not found.');
    return { id: current.id, dismissed: true };
  }
  return { id: updated.id, dismissed: true };
}
