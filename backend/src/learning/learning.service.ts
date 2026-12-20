import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  bookmarks,
  courses,
  enrollments,
  lectureProgress,
  lectures,
  modules,
  notes,
} from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import { maybeIssueCourseCertificate, recordLearningActivity } from '../outcomes/outcomes.service.js';
import type { LectureBookmarkInput, LectureNoteInput, LectureProgressInput } from './validation.js';

function notFound(message = 'The requested learning resource was not found.'): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', message);
}

function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

async function findEnrolledLecture(tenantId: string, userId: string, lectureId: string) {
  const [record] = await db
    .select({
      lectureId: lectures.id,
      durationSeconds: lectures.durationSeconds,
      courseId: courses.id,
    })
    .from(lectures)
    .innerJoin(modules, and(eq(modules.id, lectures.moduleId), eq(modules.tenantId, lectures.tenantId)))
    .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
    .innerJoin(
      enrollments,
      and(
        eq(enrollments.courseId, courses.id),
        eq(enrollments.tenantId, courses.tenantId),
        eq(enrollments.userId, userId),
      ),
    )
    .where(and(eq(lectures.id, lectureId), eq(lectures.tenantId, tenantId)))
    .limit(1);

  if (!record) throw notFound();
  return record;
}

function validateTimestamp(timestampSeconds: number, durationSeconds: number | null) {
  if (durationSeconds !== null && timestampSeconds > durationSeconds) {
    throw new AppError(400, 'TIMESTAMP_EXCEEDS_DURATION', 'The timestamp cannot exceed the lecture duration.');
  }
}

export async function enrollInCourse(tenantId: string, userId: string, courseId: string) {
  const [course] = await db
    .select({ id: courses.id, title: courses.title, price: courses.price, status: courses.status })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.tenantId, tenantId)))
    .limit(1);

  if (!course || course.status !== 'approved') throw notFound('The approved course was not found.');
  if (Number(course.price) > 0) {
    throw conflict('PAYMENT_REQUIRED', 'This course requires payment. Paid-course enrollment is not available yet.');
  }

  const [created] = await db
    .insert(enrollments)
    .values({ tenantId, userId, courseId })
    .onConflictDoNothing({ target: [enrollments.tenantId, enrollments.userId, enrollments.courseId] })
    .returning({ id: enrollments.id, enrolledAt: enrollments.enrolledAt });

  const enrollment = created ?? (await db
    .select({ id: enrollments.id, enrolledAt: enrollments.enrolledAt })
    .from(enrollments)
    .where(and(
      eq(enrollments.tenantId, tenantId),
      eq(enrollments.userId, userId),
      eq(enrollments.courseId, courseId),
    ))
    .limit(1))[0];

  if (!enrollment) throw new AppError(500, 'ENROLLMENT_FAILED', 'The enrollment could not be created.');

  return {
    enrollment: {
      id: enrollment.id,
      course_id: course.id,
      course_title: course.title,
      enrolled_at: enrollment.enrolledAt.toISOString(),
    },
    created: Boolean(created),
  };
}

export async function listMyEnrollments(tenantId: string, userId: string) {
  const rows = await db
    .select({
      enrollmentId: enrollments.id,
      enrolledAt: enrollments.enrolledAt,
      courseId: courses.id,
      courseTitle: courses.title,
      courseDescription: courses.description,
      category: courses.category,
      difficulty: courses.difficulty,
      price: courses.price,
      totalLectures: sql<number>`count(distinct ${lectures.id})::int`,
      completedLectures: sql<number>`count(distinct ${lectureProgress.lectureId}) filter (where ${lectureProgress.completed} = true)::int`,
    })
    .from(enrollments)
    .innerJoin(courses, and(eq(courses.id, enrollments.courseId), eq(courses.tenantId, enrollments.tenantId)))
    .leftJoin(modules, and(eq(modules.courseId, courses.id), eq(modules.tenantId, courses.tenantId)))
    .leftJoin(lectures, and(eq(lectures.moduleId, modules.id), eq(lectures.tenantId, modules.tenantId)))
    .leftJoin(
      lectureProgress,
      and(
        eq(lectureProgress.enrollmentId, enrollments.id),
        eq(lectureProgress.lectureId, lectures.id),
        eq(lectureProgress.tenantId, enrollments.tenantId),
      ),
    )
    .where(and(eq(enrollments.tenantId, tenantId), eq(enrollments.userId, userId)))
    .groupBy(enrollments.id, courses.id)
    .orderBy(desc(enrollments.enrolledAt));

  if (rows.length === 0) return { enrollments: [] };

  const enrollmentIds = rows.map((row) => row.enrollmentId);
  const progressRows = await db
    .select({
      enrollmentId: lectureProgress.enrollmentId,
      lectureId: lectureProgress.lectureId,
      watchedSeconds: lectureProgress.watchedSeconds,
      completed: lectureProgress.completed,
      lastWatchedAt: lectureProgress.lastWatchedAt,
    })
    .from(lectureProgress)
    .where(and(
      eq(lectureProgress.tenantId, tenantId),
      inArray(lectureProgress.enrollmentId, enrollmentIds),
    ));

  const progressByEnrollment = new Map<string, typeof progressRows>();
  for (const row of progressRows) {
    const existing = progressByEnrollment.get(row.enrollmentId) ?? [];
    existing.push(row);
    progressByEnrollment.set(row.enrollmentId, existing);
  }

  return {
    enrollments: rows.map((row) => {
      const totalLectures = Number(row.totalLectures);
      const completedLectures = Number(row.completedLectures);
      const progress = totalLectures === 0 ? 0 : Math.round((completedLectures / totalLectures) * 10_000) / 100;
      const lectureRows = progressByEnrollment.get(row.enrollmentId) ?? [];

      return {
        id: row.enrollmentId,
        enrolled_at: row.enrolledAt.toISOString(),
        course: {
          id: row.courseId,
          title: row.courseTitle,
          description: row.courseDescription,
          category: row.category,
          difficulty: row.difficulty,
          price: Number(row.price),
        },
        progress: {
          completed_lectures: completedLectures,
          total_lectures: totalLectures,
          percent: progress,
        },
        lecture_progress: lectureRows.map((item) => ({
          lecture_id: item.lectureId,
          watched_seconds: item.watchedSeconds,
          completed: item.completed,
          last_watched_at: item.lastWatchedAt?.toISOString() ?? null,
        })),
      };
    }),
  };
}

export async function updateLectureProgress(
  tenantId: string,
  userId: string,
  lectureId: string,
  input: LectureProgressInput,
) {
  const lecture = await findEnrolledLecture(tenantId, userId, lectureId);

  if (input.watched_seconds !== undefined && lecture.durationSeconds !== null && input.watched_seconds > lecture.durationSeconds) {
    throw new AppError(400, 'PROGRESS_EXCEEDS_DURATION', 'Watched seconds cannot exceed the lecture duration.');
  }

  const enrollment = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(and(
      eq(enrollments.tenantId, tenantId),
      eq(enrollments.userId, userId),
      eq(enrollments.courseId, lecture.courseId),
    ))
    .limit(1);
  const enrollmentId = enrollment[0]?.id;
  if (!enrollmentId) throw notFound();

  const now = new Date();
  const [result] = await db
    .insert(lectureProgress)
    .values({
      tenantId,
      enrollmentId,
      lectureId,
      watchedSeconds: input.watched_seconds ?? 0,
      completed: input.completed ?? false,
      lastWatchedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [lectureProgress.tenantId, lectureProgress.enrollmentId, lectureProgress.lectureId],
      set: {
        watchedSeconds: input.watched_seconds ?? sql`${lectureProgress.watchedSeconds}`,
        completed: input.completed ?? sql`${lectureProgress.completed}`,
        lastWatchedAt: now,
        updatedAt: now,
      },
    })
    .returning({
      lectureId: lectureProgress.lectureId,
      watchedSeconds: lectureProgress.watchedSeconds,
      completed: lectureProgress.completed,
      lastWatchedAt: lectureProgress.lastWatchedAt,
    });

  if (!result) throw new AppError(500, 'PROGRESS_SAVE_FAILED', 'Lecture progress could not be saved.');
  if ((input.watched_seconds ?? 0) > 0 || input.completed === true) {
    await recordLearningActivity(tenantId, userId, now);
  }
  if (input.completed === true) {
    await maybeIssueCourseCertificate(tenantId, userId, lecture.courseId);
  }
  return {
    lecture_id: result.lectureId,
    watched_seconds: result.watchedSeconds,
    completed: result.completed,
    last_watched_at: result.lastWatchedAt?.toISOString() ?? null,
  };
}

export async function createLectureNote(tenantId: string, userId: string, lectureId: string, input: LectureNoteInput) {
  const lecture = await findEnrolledLecture(tenantId, userId, lectureId);
  validateTimestamp(input.timestamp_seconds, lecture.durationSeconds);

  const [note] = await db.insert(notes).values({
    tenantId,
    userId,
    lectureId,
    timestampSeconds: input.timestamp_seconds,
    content: input.content,
  }).returning({
    id: notes.id,
    lectureId: notes.lectureId,
    timestampSeconds: notes.timestampSeconds,
    content: notes.content,
    createdAt: notes.createdAt,
  });

  if (!note) throw new AppError(500, 'NOTE_CREATE_FAILED', 'The note could not be saved.');
  await recordLearningActivity(tenantId, userId, note.createdAt);
  return {
    id: note.id,
    lecture_id: note.lectureId,
    timestamp_seconds: note.timestampSeconds,
    content: note.content,
    created_at: note.createdAt.toISOString(),
  };
}

export async function listNotesForLecture(tenantId: string, userId: string, lectureId: string) {
  await findEnrolledLecture(tenantId, userId, lectureId);
  const rows = await db.select({
    id: notes.id,
    timestampSeconds: notes.timestampSeconds,
    content: notes.content,
    createdAt: notes.createdAt,
  }).from(notes).where(and(
    eq(notes.tenantId, tenantId),
    eq(notes.userId, userId),
    eq(notes.lectureId, lectureId),
  )).orderBy(asc(notes.timestampSeconds), asc(notes.createdAt));

  return { notes: rows.map((note) => ({
    id: note.id,
    timestamp_seconds: note.timestampSeconds,
    content: note.content,
    created_at: note.createdAt.toISOString(),
  })) };
}

export async function listMyNotes(tenantId: string, userId: string) {
  const rows = await db.select({
    id: notes.id,
    lectureId: notes.lectureId,
    lectureTitle: lectures.title,
    moduleTitle: modules.title,
    courseId: courses.id,
    courseTitle: courses.title,
    timestampSeconds: notes.timestampSeconds,
    content: notes.content,
    createdAt: notes.createdAt,
  }).from(notes)
    .innerJoin(lectures, and(eq(lectures.id, notes.lectureId), eq(lectures.tenantId, notes.tenantId)))
    .innerJoin(modules, and(eq(modules.id, lectures.moduleId), eq(modules.tenantId, lectures.tenantId)))
    .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
    .where(and(eq(notes.tenantId, tenantId), eq(notes.userId, userId)))
    .orderBy(desc(notes.createdAt));

  return { notes: rows.map((note) => ({
    id: note.id,
    lecture_id: note.lectureId,
    lecture_title: note.lectureTitle,
    module_title: note.moduleTitle,
    course_id: note.courseId,
    course_title: note.courseTitle,
    timestamp_seconds: note.timestampSeconds,
    content: note.content,
    created_at: note.createdAt.toISOString(),
  })) };
}

export async function createLectureBookmark(
  tenantId: string,
  userId: string,
  lectureId: string,
  input: LectureBookmarkInput,
) {
  const lecture = await findEnrolledLecture(tenantId, userId, lectureId);
  validateTimestamp(input.timestamp_seconds, lecture.durationSeconds);

  const [created] = await db.insert(bookmarks).values({
    tenantId,
    userId,
    lectureId,
    timestampSeconds: input.timestamp_seconds,
  }).onConflictDoNothing({
    target: [bookmarks.tenantId, bookmarks.userId, bookmarks.lectureId, bookmarks.timestampSeconds],
  }).returning({
    id: bookmarks.id,
    lectureId: bookmarks.lectureId,
    timestampSeconds: bookmarks.timestampSeconds,
    createdAt: bookmarks.createdAt,
  });

  const bookmark = created ?? (await db.select({
    id: bookmarks.id,
    lectureId: bookmarks.lectureId,
    timestampSeconds: bookmarks.timestampSeconds,
    createdAt: bookmarks.createdAt,
  }).from(bookmarks).where(and(
    eq(bookmarks.tenantId, tenantId),
    eq(bookmarks.userId, userId),
    eq(bookmarks.lectureId, lectureId),
    eq(bookmarks.timestampSeconds, input.timestamp_seconds),
  )).limit(1))[0];

  if (!bookmark) throw new AppError(500, 'BOOKMARK_CREATE_FAILED', 'The bookmark could not be saved.');
  if (created) await recordLearningActivity(tenantId, userId, bookmark.createdAt);
  return {
    bookmark: {
      id: bookmark.id,
      lecture_id: bookmark.lectureId,
      timestamp_seconds: bookmark.timestampSeconds,
      created_at: bookmark.createdAt.toISOString(),
    },
    created: Boolean(created),
  };
}

export async function listBookmarksForLecture(tenantId: string, userId: string, lectureId: string) {
  await findEnrolledLecture(tenantId, userId, lectureId);
  const rows = await db.select({
    id: bookmarks.id,
    timestampSeconds: bookmarks.timestampSeconds,
    createdAt: bookmarks.createdAt,
  }).from(bookmarks).where(and(
    eq(bookmarks.tenantId, tenantId),
    eq(bookmarks.userId, userId),
    eq(bookmarks.lectureId, lectureId),
  )).orderBy(bookmarks.timestampSeconds);

  return { bookmarks: rows.map((bookmark) => ({
    id: bookmark.id,
    timestamp_seconds: bookmark.timestampSeconds,
    created_at: bookmark.createdAt.toISOString(),
  })) };
}

export async function listMyBookmarks(tenantId: string, userId: string) {
  const rows = await db.select({
    id: bookmarks.id,
    lectureId: bookmarks.lectureId,
    lectureTitle: lectures.title,
    moduleTitle: modules.title,
    courseId: courses.id,
    courseTitle: courses.title,
    timestampSeconds: bookmarks.timestampSeconds,
    createdAt: bookmarks.createdAt,
  }).from(bookmarks)
    .innerJoin(lectures, and(eq(lectures.id, bookmarks.lectureId), eq(lectures.tenantId, bookmarks.tenantId)))
    .innerJoin(modules, and(eq(modules.id, lectures.moduleId), eq(modules.tenantId, lectures.tenantId)))
    .innerJoin(courses, and(eq(courses.id, modules.courseId), eq(courses.tenantId, modules.tenantId)))
    .where(and(eq(bookmarks.tenantId, tenantId), eq(bookmarks.userId, userId)))
    .orderBy(desc(bookmarks.createdAt));

  return { bookmarks: rows.map((bookmark) => ({
    id: bookmark.id,
    lecture_id: bookmark.lectureId,
    lecture_title: bookmark.lectureTitle,
    module_title: bookmark.moduleTitle,
    course_id: bookmark.courseId,
    course_title: bookmark.courseTitle,
    timestamp_seconds: bookmark.timestampSeconds,
    created_at: bookmark.createdAt.toISOString(),
  })) };
}
