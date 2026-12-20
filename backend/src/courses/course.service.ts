import { and, asc, count, desc, eq, ilike, inArray, notExists, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { env } from '../config/env.js';
import { getCourseCache, invalidateCourseCache, setCourseCache } from '../config/course-cache.js';
import { db } from '../db/client.js';
import { enqueueNotificationEmail } from '../jobs/queue.js';
import {
  auditLogs,
  courseApprovals,
  courses,
  courseRatings,
  enrollments,
  lectures,
  modules,
  notifications,
  tenants,
  users,
} from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import type {
  CourseCreateInput,
  CourseListQuery,
  CourseUpdateInput,
  LectureCreateInput,
  LectureUpdateInput,
  ModuleCreateInput,
  ModuleUpdateInput,
  ManagedCourseListQuery,
} from './validation.js';
import { getCourseRatingSummary } from './rating.service.js';

function notFound(message = 'The requested course was not found.'): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', message);
}

function conflict(message: string): AppError {
  return new AppError(409, 'RESOURCE_CONFLICT', message);
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as { code?: string; cause?: { code?: string } };
  return value.code === '23505' || value.cause?.code === '23505';
}

async function getDefaultTenantId(): Promise<string> {
  const [tenant] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.slug, env.DEFAULT_TENANT_SLUG), eq(tenants.isActive, true)))
    .limit(1);

  if (!tenant) throw new AppError(503, 'TENANT_UNAVAILABLE', 'The learning platform is not ready.');
  return tenant.id;
}

function courseCacheKey(input: CourseListQuery): string {
  return `catalog:${JSON.stringify(input)}`;
}

export async function listPublicCourses(input: CourseListQuery) {
  const tenantId = await getDefaultTenantId();
  const cacheKey = courseCacheKey(input);
  const cached = await getCourseCache<unknown>(tenantId, cacheKey);
  if (cached) return cached;

  const conditions: SQL[] = [eq(courses.tenantId, tenantId), eq(courses.status, 'approved')];
  if (input.category) conditions.push(ilike(courses.category, input.category.replace(/[\\%_]/g, '\\$&')));
  if (input.difficulty) conditions.push(eq(courses.difficulty, input.difficulty));
  if (input.unrated) {
    conditions.push(notExists(
      db.select({ id: courseRatings.id })
        .from(courseRatings)
        .where(and(
          eq(courseRatings.tenantId, tenantId),
          eq(courseRatings.courseId, courses.id),
        )),
    ));
  } else if (input.min_rating !== undefined) {
    const ratedCourseIds = db.select({ courseId: courseRatings.courseId })
      .from(courseRatings)
      .where(eq(courseRatings.tenantId, tenantId))
      .groupBy(courseRatings.courseId)
      .having(sql`round(avg(${courseRatings.rating})::numeric, 1) >= ${input.min_rating}`);
    conditions.push(inArray(courses.id, ratedCourseIds));
  }
  if (input.q) {
    const search = `%${input.q.replace(/[\\%_]/g, '\\$&')}%`;
    const searchCondition = or(
      ilike(courses.title, search),
      ilike(courses.description, search),
      ilike(courses.category, search),
    );
    if (searchCondition) conditions.push(searchCondition);
  }

  const where = and(...conditions);
  const totalRows = await db.select({ total: count() }).from(courses).where(where);
  const total = totalRows[0]?.total ?? 0;

  const ratingSummary = db.select({
    tenantId: courseRatings.tenantId,
    courseId: courseRatings.courseId,
    averageRating: sql<number>`round(avg(${courseRatings.rating})::numeric, 1)::double precision`.as('average_rating'),
    ratingCount: count(courseRatings.id).as('rating_count'),
  })
    .from(courseRatings)
    .where(eq(courseRatings.tenantId, tenantId))
    .groupBy(courseRatings.tenantId, courseRatings.courseId)
    .as('course_rating_summary');

  const sortOrder = input.sort === 'title_asc'
    ? asc(courses.title)
    : input.sort === 'title_desc'
      ? desc(courses.title)
      : desc(courses.createdAt);

  const rows = await db
    .select({
      id: courses.id,
      title: courses.title,
      description: courses.description,
      category: courses.category,
      difficulty: courses.difficulty,
      price: courses.price,
      createdAt: courses.createdAt,
      instructorName: users.fullName,
      learnerCount: sql<number>`count(distinct ${enrollments.id})::int`,
      averageRating: ratingSummary.averageRating,
      ratingCount: ratingSummary.ratingCount,
    })
    .from(courses)
    .innerJoin(users, and(eq(users.id, courses.instructorId), eq(users.tenantId, courses.tenantId)))
    .leftJoin(enrollments, and(eq(enrollments.courseId, courses.id), eq(enrollments.tenantId, courses.tenantId)))
    .leftJoin(ratingSummary, and(
      eq(ratingSummary.tenantId, courses.tenantId),
      eq(ratingSummary.courseId, courses.id),
    ))
    .where(where)
    .groupBy(courses.id, users.fullName, ratingSummary.averageRating, ratingSummary.ratingCount)
    .orderBy(sortOrder, asc(courses.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  const result = {
    courses: rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      category: row.category,
      difficulty: row.difficulty,
      price: Number(row.price),
      pricing_tier: Number(row.price) === 0 ? 'free' : 'paid',
      instructor_name: row.instructorName,
      learner_count: row.learnerCount,
      rating: row.averageRating ?? null,
      rating_count: row.ratingCount ?? 0,
      created_at: row.createdAt.toISOString(),
    })),
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      total_pages: Math.ceil(total / input.limit),
    },
  };

  await setCourseCache(tenantId, cacheKey, result);
  return result;
}

async function getCourseRecord(tenantId: string, courseId: string) {
  const [course] = await db
    .select({
      id: courses.id,
      tenantId: courses.tenantId,
      instructorId: courses.instructorId,
      title: courses.title,
      description: courses.description,
      category: courses.category,
      difficulty: courses.difficulty,
      price: courses.price,
      status: courses.status,
      createdAt: courses.createdAt,
      updatedAt: courses.updatedAt,
      instructorName: users.fullName,
      instructorEmail: users.email,
    })
    .from(courses)
    .innerJoin(users, and(eq(users.id, courses.instructorId), eq(users.tenantId, courses.tenantId)))
    .where(and(eq(courses.id, courseId), eq(courses.tenantId, tenantId)))
    .limit(1);

  if (!course) throw notFound();
  return course;
}

async function buildCourseDetails(tenantId: string, courseId: string, includeInstructorDetails: boolean) {
  const course = await getCourseRecord(tenantId, courseId);
  const ratingSummary = await getCourseRatingSummary(tenantId, courseId);
  const moduleRows = await db
    .select({
      id: modules.id,
      title: modules.title,
      description: modules.description,
      orderIndex: modules.orderIndex,
      createdAt: modules.createdAt,
      updatedAt: modules.updatedAt,
    })
    .from(modules)
    .where(and(eq(modules.tenantId, tenantId), eq(modules.courseId, courseId)))
    .orderBy(asc(modules.orderIndex), asc(modules.id));

  const moduleIds = moduleRows.map((module) => module.id);
  const lectureRows = moduleIds.length === 0
    ? []
    : await db
      .select({
        id: lectures.id,
        moduleId: lectures.moduleId,
        title: lectures.title,
        description: lectures.description,
        durationSeconds: lectures.durationSeconds,
        transcript: lectures.transcript,
        videoObjectKey: lectures.videoObjectKey,
        resourceObjectKeys: lectures.resourceObjectKeys,
        orderIndex: lectures.orderIndex,
        createdAt: lectures.createdAt,
        updatedAt: lectures.updatedAt,
      })
      .from(lectures)
      .where(and(eq(lectures.tenantId, tenantId), inArray(lectures.moduleId, moduleIds)))
      .orderBy(asc(lectures.orderIndex), asc(lectures.id));

  const modulesWithLectures = moduleRows.map((module) => ({
    id: module.id,
    title: module.title,
    description: module.description,
    order_index: module.orderIndex,
    lectures: lectureRows.filter((lecture) => lecture.moduleId === module.id).map((lecture) => ({
      id: lecture.id,
      title: lecture.title,
      description: lecture.description,
      duration_seconds: lecture.durationSeconds,
      order_index: lecture.orderIndex,
      has_video: Boolean(lecture.videoObjectKey),
      resource_count: lecture.resourceObjectKeys.length,
      ...(includeInstructorDetails ? { transcript: lecture.transcript } : {}),
    })),
  }));

  const result = {
    course: {
      id: course.id,
      title: course.title,
      description: course.description,
      category: course.category,
      difficulty: course.difficulty,
      price: Number(course.price),
      pricing_tier: Number(course.price) === 0 ? 'free' : 'paid',
      rating: ratingSummary.rating,
      rating_count: ratingSummary.rating_count,
      status: course.status,
      instructor_name: course.instructorName,
      ...(includeInstructorDetails ? { instructor_email: course.instructorEmail } : {}),
      created_at: course.createdAt.toISOString(),
      updated_at: course.updatedAt.toISOString(),
    },
    modules: modulesWithLectures,
  };

  return result;
}

export async function getPublicCourseDetails(courseId: string) {
  const tenantId = await getDefaultTenantId();
  const cacheKey = `detail:ratings-v1:${courseId}`;
  const cached = await getCourseCache<unknown>(tenantId, cacheKey);
  if (cached) return cached;

  const course = await getCourseRecord(tenantId, courseId);
  if (course.status !== 'approved') throw notFound();
  const result = await buildCourseDetails(tenantId, courseId, false);
  await setCourseCache(tenantId, cacheKey, result);
  return result;
}

export async function getManagedCourseDetails(tenantId: string, courseId: string) {
  return buildCourseDetails(tenantId, courseId, true);
}

export async function listManagedCourses(tenantId: string, userId: string, isAdmin: boolean, input: ManagedCourseListQuery) {
  const conditions: SQL[] = [eq(courses.tenantId, tenantId)];
  if (!isAdmin) conditions.push(eq(courses.instructorId, userId));
  if (input.category) conditions.push(ilike(courses.category, input.category.replace(/[\\%_]/g, '\\$&')));
  if (input.difficulty) conditions.push(eq(courses.difficulty, input.difficulty));
  if (input.q) {
    const search = `%${input.q.replace(/[\\%_]/g, '\\$&')}%`;
    const searchCondition = or(ilike(courses.title, search), ilike(courses.description, search));
    if (searchCondition) conditions.push(searchCondition);
  }

  const where = and(...conditions);
  const total = (await db.select({ total: count() }).from(courses).where(where))[0]?.total ?? 0;
  const order = input.sort === 'title_asc'
    ? asc(courses.title)
    : input.sort === 'title_desc'
      ? desc(courses.title)
      : desc(courses.updatedAt);
  const rows = await db.select({
    id: courses.id,
    title: courses.title,
    description: courses.description,
    category: courses.category,
    difficulty: courses.difficulty,
    price: courses.price,
    status: courses.status,
    instructorId: courses.instructorId,
    createdAt: courses.createdAt,
    updatedAt: courses.updatedAt,
  })
    .from(courses)
    .where(where)
    .orderBy(order, asc(courses.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  const approvalRows = rows.length === 0
    ? []
    : await db.select({ courseId: courseApprovals.courseId, decision: courseApprovals.decision, comment: courseApprovals.comment, reviewedAt: courseApprovals.reviewedAt })
      .from(courseApprovals)
      .where(and(eq(courseApprovals.tenantId, tenantId), inArray(courseApprovals.courseId, rows.map((row) => row.id))))
      .orderBy(desc(courseApprovals.reviewedAt));
  const latestApproval = new Map<string, (typeof approvalRows)[number]>();
  for (const approval of approvalRows) {
    if (!latestApproval.has(approval.courseId)) latestApproval.set(approval.courseId, approval);
  }

  return {
    courses: rows.map((row) => {
      const review = latestApproval.get(row.id);
      return {
        id: row.id,
        title: row.title,
        description: row.description,
        category: row.category,
        difficulty: row.difficulty,
        price: Number(row.price),
        status: row.status,
        instructor_id: row.instructorId,
        review_comment: review?.comment ?? null,
        last_reviewed_at: review?.reviewedAt.toISOString() ?? null,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      };
    }),
    pagination: { page: input.page, limit: input.limit, total, total_pages: Math.ceil(total / input.limit) },
  };
}

export async function createCourse(tenantId: string, instructorId: string, input: CourseCreateInput) {
  const created = await db.transaction(async (tx) => {
    const [course] = await tx.insert(courses).values({
      tenantId,
      instructorId,
      title: input.title,
      description: input.description ?? null,
      category: input.category ?? null,
      difficulty: input.difficulty ?? null,
      price: String(input.price),
      status: 'pending',
    }).returning();

    if (!course) throw new AppError(500, 'COURSE_CREATE_FAILED', 'The course could not be created.');
    await tx.insert(auditLogs).values({
      tenantId,
      actorId: instructorId,
      action: 'course.created',
      entity: 'course',
      entityId: course.id,
      metadata: { status: 'pending' },
    });
    return course;
  });

  await invalidateCourseCache(tenantId);
  return { id: created.id, title: created.title, status: created.status, created_at: created.createdAt.toISOString() };
}

export async function updateCourse(
  tenantId: string,
  courseId: string,
  actorId: string,
  isAdmin: boolean,
  input: CourseUpdateInput,
) {
  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx.select({ status: courses.status })
      .from(courses)
      .where(and(eq(courses.tenantId, tenantId), eq(courses.id, courseId)))
      .for('update')
      .limit(1);
    if (!existing) throw notFound();

    const values: Partial<typeof courses.$inferInsert> = { updatedAt: new Date() };
    if (input.title !== undefined) values.title = input.title;
    if (input.description !== undefined) values.description = input.description;
    if (input.category !== undefined) values.category = input.category;
    if (input.difficulty !== undefined) values.difficulty = input.difficulty;
    if (input.price !== undefined) values.price = String(input.price);
    if (!isAdmin && existing.status !== 'pending') values.status = 'pending';

    const [course] = await tx.update(courses).set(values)
      .where(and(eq(courses.tenantId, tenantId), eq(courses.id, courseId)))
      .returning({ id: courses.id, title: courses.title, status: courses.status, updatedAt: courses.updatedAt });
    if (!course) throw notFound();

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'course.updated',
      entity: 'course',
      entityId: courseId,
      metadata: { returned_to_review: !isAdmin && existing.status !== 'pending' },
    });
    return course;
  });

  await invalidateCourseCache(tenantId);
  return { id: updated.id, title: updated.title, status: updated.status, updated_at: updated.updatedAt.toISOString() };
}

export async function createModule(tenantId: string, courseId: string, actorId: string, isAdmin: boolean, input: ModuleCreateInput) {
  let created: typeof modules.$inferSelect;
  try {
    created = await db.transaction(async (tx) => {
      const [module] = await tx.insert(modules).values({
        tenantId,
        courseId,
        title: input.title,
        description: input.description ?? null,
        orderIndex: input.order_index,
      }).returning();
      if (!module) throw new AppError(500, 'MODULE_CREATE_FAILED', 'The module could not be created.');

      if (!isAdmin) {
        await tx.update(courses).set({ status: 'pending', updatedAt: new Date() })
          .where(and(eq(courses.tenantId, tenantId), eq(courses.id, courseId)));
      }
      await tx.insert(auditLogs).values({
        tenantId,
        actorId,
        action: 'course.module_created',
        entity: 'module',
        entityId: module.id,
        metadata: { course_id: courseId, order_index: input.order_index },
      });
      return module;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('A module already uses that order index in this course.');
    throw error;
  }

  await invalidateCourseCache(tenantId);
  return { id: created.id, course_id: courseId, title: created.title, order_index: created.orderIndex };
}

async function findModule(tenantId: string, moduleId: string) {
  const [module] = await db.select({ id: modules.id, courseId: modules.courseId })
    .from(modules)
    .where(and(eq(modules.tenantId, tenantId), eq(modules.id, moduleId)))
    .limit(1);
  if (!module) throw notFound('The requested module was not found.');
  return module;
}

async function findLecture(tenantId: string, lectureId: string) {
  const [lecture] = await db.select({ id: lectures.id, moduleId: lectures.moduleId })
    .from(lectures)
    .where(and(eq(lectures.tenantId, tenantId), eq(lectures.id, lectureId)))
    .limit(1);
  if (!lecture) throw notFound('The requested lecture was not found.');
  const module = await findModule(tenantId, lecture.moduleId);
  return { ...lecture, courseId: module.courseId };
}

export async function updateModule(tenantId: string, moduleId: string, actorId: string, isAdmin: boolean, input: ModuleUpdateInput) {
  const moduleInfo = await findModule(tenantId, moduleId);
  const result = await db.transaction(async (tx) => {
    const values: Partial<typeof modules.$inferInsert> = { updatedAt: new Date() };
    if (input.title !== undefined) values.title = input.title;
    if (input.description !== undefined) values.description = input.description;

    const [module] = await tx.update(modules).set(values)
      .where(and(eq(modules.tenantId, tenantId), eq(modules.id, moduleId)))
      .returning({ id: modules.id, title: modules.title, updatedAt: modules.updatedAt });
    if (!module) throw notFound('The requested module was not found.');

    if (!isAdmin) {
      await tx.update(courses).set({ status: 'pending', updatedAt: new Date() })
        .where(and(eq(courses.tenantId, tenantId), eq(courses.id, moduleInfo.courseId)));
    }
    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'course.module_updated',
      entity: 'module',
      entityId: moduleId,
      metadata: { course_id: moduleInfo.courseId },
    });
    return module;
  });
  await invalidateCourseCache(tenantId);
  return { id: result.id, title: result.title, updated_at: result.updatedAt.toISOString() };
}

export async function createLecture(tenantId: string, moduleId: string, actorId: string, isAdmin: boolean, input: LectureCreateInput) {
  const moduleInfo = await findModule(tenantId, moduleId);
  let created: typeof lectures.$inferSelect;
  try {
    created = await db.transaction(async (tx) => {
      const [lecture] = await tx.insert(lectures).values({
        tenantId,
        moduleId,
        title: input.title,
        description: input.description ?? null,
        durationSeconds: input.duration_seconds ?? null,
        transcript: input.transcript ?? null,
        orderIndex: input.order_index,
      }).returning();
      if (!lecture) throw new AppError(500, 'LECTURE_CREATE_FAILED', 'The lecture could not be created.');

      if (!isAdmin) {
        await tx.update(courses).set({ status: 'pending', updatedAt: new Date() })
          .where(and(eq(courses.tenantId, tenantId), eq(courses.id, moduleInfo.courseId)));
      }
      await tx.insert(auditLogs).values({
        tenantId,
        actorId,
        action: 'course.lecture_created',
        entity: 'lecture',
        entityId: lecture.id,
        metadata: { module_id: moduleId, course_id: moduleInfo.courseId, order_index: input.order_index },
      });
      return lecture;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('A lecture already uses that order index in this module.');
    throw error;
  }
  await invalidateCourseCache(tenantId);
  return { id: created.id, module_id: moduleId, title: created.title, order_index: created.orderIndex };
}

export async function updateLecture(tenantId: string, lectureId: string, actorId: string, isAdmin: boolean, input: LectureUpdateInput) {
  const lectureInfo = await findLecture(tenantId, lectureId);
  const result = await db.transaction(async (tx) => {
    const values: Partial<typeof lectures.$inferInsert> = { updatedAt: new Date() };
    if (input.title !== undefined) values.title = input.title;
    if (input.description !== undefined) values.description = input.description;
    if (input.duration_seconds !== undefined) values.durationSeconds = input.duration_seconds;
    if (input.transcript !== undefined) values.transcript = input.transcript;

    const [lecture] = await tx.update(lectures).set(values)
      .where(and(eq(lectures.tenantId, tenantId), eq(lectures.id, lectureId)))
      .returning({ id: lectures.id, title: lectures.title, updatedAt: lectures.updatedAt });
    if (!lecture) throw notFound('The requested lecture was not found.');

    if (!isAdmin) {
      await tx.update(courses).set({ status: 'pending', updatedAt: new Date() })
        .where(and(eq(courses.tenantId, tenantId), eq(courses.id, lectureInfo.courseId)));
    }
    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'course.lecture_updated',
      entity: 'lecture',
      entityId: lectureId,
      metadata: { module_id: lectureInfo.moduleId, course_id: lectureInfo.courseId },
    });
    return lecture;
  });
  await invalidateCourseCache(tenantId);
  return { id: result.id, title: result.title, updated_at: result.updatedAt.toISOString() };
}

export async function reorderModules(tenantId: string, courseId: string, actorId: string, isAdmin: boolean, orderedIds: string[]) {
  await db.transaction(async (tx) => {
    const existing = await tx.select({ id: modules.id, orderIndex: modules.orderIndex })
      .from(modules)
      .where(and(eq(modules.tenantId, tenantId), eq(modules.courseId, courseId)))
      .orderBy(asc(modules.orderIndex))
      .for('update');
    if (existing.length !== orderedIds.length || !existing.every((row) => orderedIds.includes(row.id))) {
      throw new AppError(400, 'INVALID_MODULE_ORDER', 'ordered_ids must contain every module in this course exactly once.');
    }

    const offset = Math.max(0, ...existing.map((row) => row.orderIndex)) + orderedIds.length + 1;
    if (existing.length > 0) {
      await tx.update(modules).set({ orderIndex: sql`${modules.orderIndex} + ${offset}` })
        .where(and(eq(modules.tenantId, tenantId), eq(modules.courseId, courseId)));
    }
    for (const [index, id] of orderedIds.entries()) {
      await tx.update(modules).set({ orderIndex: index, updatedAt: new Date() })
        .where(and(eq(modules.tenantId, tenantId), eq(modules.courseId, courseId), eq(modules.id, id)));
    }
    if (!isAdmin) {
      await tx.update(courses).set({ status: 'pending', updatedAt: new Date() })
        .where(and(eq(courses.tenantId, tenantId), eq(courses.id, courseId)));
    }
    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'course.modules_reordered',
      entity: 'course',
      entityId: courseId,
      metadata: { module_count: orderedIds.length },
    });
  });
  await invalidateCourseCache(tenantId);
}

export async function reorderLectures(tenantId: string, moduleId: string, actorId: string, isAdmin: boolean, orderedIds: string[]) {
  const moduleInfo = await findModule(tenantId, moduleId);
  await db.transaction(async (tx) => {
    const existing = await tx.select({ id: lectures.id, orderIndex: lectures.orderIndex })
      .from(lectures)
      .where(and(eq(lectures.tenantId, tenantId), eq(lectures.moduleId, moduleId)))
      .orderBy(asc(lectures.orderIndex))
      .for('update');
    if (existing.length !== orderedIds.length || !existing.every((row) => orderedIds.includes(row.id))) {
      throw new AppError(400, 'INVALID_LECTURE_ORDER', 'ordered_ids must contain every lecture in this module exactly once.');
    }

    const offset = Math.max(0, ...existing.map((row) => row.orderIndex)) + orderedIds.length + 1;
    if (existing.length > 0) {
      await tx.update(lectures).set({ orderIndex: sql`${lectures.orderIndex} + ${offset}` })
        .where(and(eq(lectures.tenantId, tenantId), eq(lectures.moduleId, moduleId)));
    }
    for (const [index, id] of orderedIds.entries()) {
      await tx.update(lectures).set({ orderIndex: index, updatedAt: new Date() })
        .where(and(eq(lectures.tenantId, tenantId), eq(lectures.moduleId, moduleId), eq(lectures.id, id)));
    }
    if (!isAdmin) {
      await tx.update(courses).set({ status: 'pending', updatedAt: new Date() })
        .where(and(eq(courses.tenantId, tenantId), eq(courses.id, moduleInfo.courseId)));
    }
    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: 'course.lectures_reordered',
      entity: 'module',
      entityId: moduleId,
      metadata: { lecture_count: orderedIds.length, course_id: moduleInfo.courseId },
    });
  });
  await invalidateCourseCache(tenantId);
}

export async function listPendingCourses(tenantId: string, page: number, limit: number) {
  const where = and(eq(courses.tenantId, tenantId), eq(courses.status, 'pending'));
  const total = (await db.select({ total: count() }).from(courses).where(where))[0]?.total ?? 0;
  const rows = await db.select({
    id: courses.id,
    title: courses.title,
    description: courses.description,
    category: courses.category,
    difficulty: courses.difficulty,
    price: courses.price,
    createdAt: courses.createdAt,
    updatedAt: courses.updatedAt,
    instructorName: users.fullName,
    instructorEmail: users.email,
  })
    .from(courses)
    .innerJoin(users, and(eq(users.id, courses.instructorId), eq(users.tenantId, courses.tenantId)))
    .where(where)
    .orderBy(asc(courses.createdAt), asc(courses.id))
    .limit(limit)
    .offset((page - 1) * limit);

  return {
    courses: rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      category: row.category,
      difficulty: row.difficulty,
      price: Number(row.price),
      instructor_name: row.instructorName,
      instructor_email: row.instructorEmail,
      submitted_at: row.updatedAt.toISOString(),
      created_at: row.createdAt.toISOString(),
    })),
    pagination: { page, limit, total, total_pages: Math.ceil(total / limit) },
  };
}

export async function reviewCourse(
  tenantId: string,
  courseId: string,
  adminId: string,
  decision: 'approved' | 'rejected',
  comment?: string,
) {
  const reviewed = await db.transaction(async (tx) => {
    const [course] = await tx.select({ id: courses.id, status: courses.status, title: courses.title, instructorId: courses.instructorId })
      .from(courses)
      .where(and(eq(courses.tenantId, tenantId), eq(courses.id, courseId)))
      .for('update')
      .limit(1);
    if (!course) throw notFound();
    if (course.status !== 'pending') {
      throw conflict('Only courses awaiting review can be approved or rejected.');
    }

    const [updated] = await tx.update(courses)
      .set({ status: decision, updatedAt: new Date() })
      .where(and(eq(courses.tenantId, tenantId), eq(courses.id, courseId)))
      .returning({ id: courses.id, status: courses.status, updatedAt: courses.updatedAt });
    if (!updated) throw notFound();

    await tx.insert(courseApprovals).values({
      tenantId,
      courseId,
      reviewedBy: adminId,
      decision,
      comment: comment?.trim() || null,
    });
    await tx.insert(auditLogs).values({
      tenantId,
      actorId: adminId,
      action: decision === 'approved' ? 'course.approved' : 'course.rejected',
      entity: 'course',
      entityId: courseId,
      metadata: { decision, title: course.title, comment: comment?.trim() || null },
    });
    const [notification] = await tx.insert(notifications).values({
      tenantId,
      userId: course.instructorId,
      title: decision === 'approved' ? 'Course approved' : 'Course review update',
      body: decision === 'approved'
        ? `Your course "${course.title}" has been approved.`
        : `Your course "${course.title}" was not approved. ${comment?.trim() || 'Please review the course and submit it again.'}`,
    }).returning({ id: notifications.id });
    return { ...updated, notificationId: notification?.id ?? null };
  });

  await invalidateCourseCache(tenantId);
  if (reviewed.notificationId) await enqueueNotificationEmail(tenantId, reviewed.notificationId);
  return { id: reviewed.id, status: reviewed.status, updated_at: reviewed.updatedAt.toISOString() };
}
