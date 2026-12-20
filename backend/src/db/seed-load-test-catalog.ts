import { randomBytes } from 'node:crypto';
import { and, count, eq, inArray } from 'drizzle-orm';
import { hashPassword } from '../auth/password.js';
import { env } from '../config/env.js';
import { closeCourseCache, invalidateCourseCache } from '../config/course-cache.js';
import { databasePool } from '../config/database.js';
import { db } from './client.js';
import { courses, roles, tenants, userRoles, users } from './schema/index.js';

const FIXTURE_INSTRUCTOR_EMAIL = 'p4-load-fixture-instructor@vertexlearn.invalid';
const FIXTURE_COURSE_COUNT = 120;
const FIXTURE_TITLE_PREFIX = 'P4 Load Fixture Course';
const TEST_DATABASE_NAME = 'vertexlearn_phase4_test';
const TEST_BASE_URL = 'http://127.0.0.1:4000';

function assertP4TestTarget(): void {
  if (
    process.env.P4_TEST_MODE !== 'true' ||
    process.env.P4_TEST_DATABASE_NAME !== TEST_DATABASE_NAME ||
    process.env.P4_TEST_BASE_URL !== TEST_BASE_URL ||
    process.env.NODE_ENV !== 'test'
  ) {
    throw new Error('P4 test markers are missing or incorrect. No load-test fixtures were written.');
  }

  const databaseUrl = new URL(env.DATABASE_URL);
  const redisUrl = new URL(env.REDIS_URL);
  if (
    !['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    databaseUrl.hostname !== '127.0.0.1' ||
    databaseUrl.port !== '5434' ||
    databaseUrl.pathname !== `/${TEST_DATABASE_NAME}` ||
    databaseUrl.username !== TEST_DATABASE_NAME
  ) {
    throw new Error('DATABASE_URL is not the isolated P4 test database. No load-test fixtures were written.');
  }

  if (
    redisUrl.protocol !== 'redis:' ||
    redisUrl.hostname !== '127.0.0.1' ||
    redisUrl.port !== '6380'
  ) {
    throw new Error('REDIS_URL is not the isolated P4 test Redis instance. No load-test fixtures were written.');
  }

  const geminiFlags = [
    process.env.AI_GEMINI_ENABLED,
    process.env.AI_GEMINI_TUTOR_ENABLED,
    process.env.AI_GEMINI_LEARNING_TOOLS_ENABLED,
    process.env.AI_GEMINI_TRANSCRIPTION_ENABLED,
  ];
  if (geminiFlags.some((flag) => String(flag).toLowerCase() !== 'false')) {
    throw new Error('All Gemini feature flags must be false. No load-test fixtures were written.');
  }
}

async function seedLoadTestCatalog(): Promise<void> {
  assertP4TestTarget();

  const result = await db.transaction(async (transaction) => {
    const [tenant] = await transaction
      .select({ id: tenants.id })
      .from(tenants)
      .where(and(eq(tenants.slug, env.DEFAULT_TENANT_SLUG), eq(tenants.isActive, true)))
      .limit(1);
    if (!tenant) throw new Error('The active default tenant is missing. Run the guarded reference seed first.');

    const [instructorRole] = await transaction
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, 'instructor'))
      .limit(1);
    if (!instructorRole) throw new Error('The instructor role is missing. Run the guarded reference seed first.');

    let [instructor] = await transaction
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.tenantId, tenant.id), eq(users.email, FIXTURE_INSTRUCTOR_EMAIL)))
      .limit(1);

    if (!instructor) {
      const passwordHash = await hashPassword(randomBytes(32).toString('hex'));
      const [createdInstructor] = await transaction
        .insert(users)
        .values({
          tenantId: tenant.id,
          fullName: 'P4 Synthetic Load Test Instructor',
          email: FIXTURE_INSTRUCTOR_EMAIL,
          passwordHash,
          isActive: true,
        })
        .onConflictDoNothing()
        .returning({ id: users.id });

      instructor = createdInstructor ?? (await transaction
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.tenantId, tenant.id), eq(users.email, FIXTURE_INSTRUCTOR_EMAIL)))
        .limit(1))[0];
    }

    if (!instructor) throw new Error('The synthetic instructor could not be created or found.');

    await transaction.insert(userRoles)
      .values({ tenantId: tenant.id, userId: instructor.id, roleId: instructorRole.id })
      .onConflictDoNothing();

    const expectedTitles = Array.from(
      { length: FIXTURE_COURSE_COUNT },
      (_, index) => `${FIXTURE_TITLE_PREFIX} ${String(index + 1).padStart(3, '0')}`,
    );
    const existing = await transaction
      .select({ title: courses.title })
      .from(courses)
      .where(and(eq(courses.tenantId, tenant.id), inArray(courses.title, expectedTitles)));
    const existingTitles = new Set(existing.map((course) => course.title));

    const missingCourses = expectedTitles
      .map((title, index) => ({ title, index }))
      .filter(({ title }) => !existingTitles.has(title))
      .map(({ title, index }) => ({
        tenantId: tenant.id,
        instructorId: instructor.id,
        title,
        description: 'Synthetic, non-confidential course record for the local P4 catalogue load test.',
        category: 'P4 Performance Testing',
        difficulty: index % 3 === 0 ? 'beginner' as const : index % 3 === 1 ? 'intermediate' as const : 'advanced' as const,
        price: '0.00',
        status: 'approved' as const,
      }));

    if (missingCourses.length > 0) {
      await transaction.insert(courses).values(missingCourses);
    }

    const [fixtureCount] = await transaction
      .select({ total: count() })
      .from(courses)
      .where(and(eq(courses.tenantId, tenant.id), inArray(courses.title, expectedTitles)));

    return {
      tenantId: tenant.id,
      inserted: missingCourses.length,
      fixtureCourses: fixtureCount?.total ?? 0,
    };
  });

  // The catalogue may have cached the earlier empty result during preflight.
  await invalidateCourseCache(result.tenantId);

  const response = await fetch(`${TEST_BASE_URL}/api/v1/courses?page=1&limit=12&sort=newest`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) {
    throw new Error(`Local catalogue verification returned HTTP ${response.status}.`);
  }

  const body: unknown = await response.json();
  if (
    typeof body !== 'object' || body === null ||
    !('pagination' in body) || typeof body.pagination !== 'object' || body.pagination === null ||
    !('total' in body.pagination) || typeof body.pagination.total !== 'number' ||
    body.pagination.total < FIXTURE_COURSE_COUNT
  ) {
    throw new Error('The public catalogue did not return the expected synthetic fixture dataset.');
  }

  console.log(JSON.stringify({
    status: 'ready',
    fixtureCourses: result.fixtureCourses,
    fixtureCoursesInsertedThisRun: result.inserted,
    approvedCoursesVisibleThroughApi: body.pagination.total,
    source: 'synthetic test-only records',
  }, null, 2));
}

seedLoadTestCatalog()
  .catch((error: unknown) => {
    const safeMessage = error instanceof Error ? error.message : 'Unknown fixture seeding error.';
    console.error(`P4 load fixture seeding failed: ${safeMessage}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeCourseCache();
    await databasePool.end();
  });
