import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { databasePool } from '../../src/config/database.js';
import { seedReferenceData } from '../../src/db/seed.js';

const expectedTables = [
  'tenants',
  'roles',
  'users',
  'user_roles',
  'refresh_sessions',
  'courses',
  'modules',
  'lectures',
  'course_approvals',
  'enrollments',
  'lecture_progress',
  'notes',
  'bookmarks',
  'assignments',
  'assignment_submissions',
  'quizzes',
  'quiz_questions',
  'quiz_options',
  'quiz_attempts',
  'quiz_answers',
  'quiz_answer_options',
  'certificates',
  'badges',
  'user_badges',
  'streaks',
  'recommendations',
  'announcements',
  'discussion_threads',
  'discussion_posts',
  'content_reports',
  'course_ratings',
  'payments',
  'notifications',
  'audit_logs',
];

test('database migration created all Phase 2 core tables', async () => {
  const result = await databasePool.query<{ tablename: string }>(
    `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'`,
  );
  const actualTables = new Set(result.rows.map((row) => row.tablename));

  for (const tableName of expectedTables) {
    assert.ok(actualTables.has(tableName), `Missing table: ${tableName}`);
  }
});

test('reference seed can run repeatedly without duplicates', async () => {
  const firstTenantId = await seedReferenceData();
  const secondTenantId = await seedReferenceData();

  assert.equal(firstTenantId, secondTenantId);

  const tenantCount = await databasePool.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM tenants WHERE slug = $1',
    ['vertexlearn-ai'],
  );
  const roleResult = await databasePool.query<{ name: string }>(
    'SELECT name FROM roles ORDER BY name',
  );
  const badgeResult = await databasePool.query<{ name: string }>(
    'SELECT name FROM badges WHERE tenant_id = $1 ORDER BY name',
    [firstTenantId],
  );

  assert.equal(tenantCount.rows[0]?.count, 1);
  assert.deepEqual(roleResult.rows.map((row) => row.name), ['admin', 'instructor', 'student']);
  assert.deepEqual(badgeResult.rows.map((row) => row.name), [
    '7-Day Learning Streak',
    'First Course Completed',
    'Perfect Quiz Score',
  ]);
});

test('database prevents a course from using an instructor in another tenant', async () => {
  const tenantResult = await databasePool.query<{ id: string }>(
    'SELECT id FROM tenants WHERE slug = $1',
    ['vertexlearn-ai'],
  );
  const defaultTenantId = tenantResult.rows[0]?.id;
  assert.ok(defaultTenantId);

  const otherTenantId = randomUUID();
  const otherUserId = randomUUID();
  const client = await databasePool.connect();

  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO tenants (id, name, slug) VALUES ($1, $2, $3)',
      [otherTenantId, 'Temporary Tenant', `test-${otherTenantId}`],
    );
    await client.query(
      `INSERT INTO users (id, tenant_id, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [otherUserId, otherTenantId, 'Temporary User', `${otherUserId}@example.test`, 'test-hash'],
    );

    await assert.rejects(
      client.query(
        'INSERT INTO courses (tenant_id, instructor_id, title) VALUES ($1, $2, $3)',
        [defaultTenantId, otherUserId, 'Cross-tenant course'],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23503');
        return true;
      },
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});


test('database keeps quiz answers and selected options within the same quiz and question', async () => {
  const tenantResult = await databasePool.query<{ id: string }>(
    'SELECT id FROM tenants WHERE slug = $1',
    ['vertexlearn-ai'],
  );
  const tenantId = tenantResult.rows[0]?.id;
  assert.ok(tenantId);

  const client = await databasePool.connect();
  const suffix = randomUUID();

  try {
    await client.query('BEGIN');

    const userResult = await client.query<{ id: string }>(
      `INSERT INTO users (tenant_id, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, 'Quiz Integrity Test', `${suffix}@example.test`, 'test-hash'],
    );
    const userId = userResult.rows[0]?.id;
    assert.ok(userId);

    const courseResult = await client.query<{ id: string }>(
      `INSERT INTO courses (tenant_id, instructor_id, title)
       VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, userId, `Quiz Integrity Course ${suffix}`],
    );
    const courseId = courseResult.rows[0]?.id;
    assert.ok(courseId);

    const moduleResult = await client.query<{ id: string }>(
      `INSERT INTO modules (tenant_id, course_id, title, order_index)
       VALUES ($1, $2, $3, 0) RETURNING id`,
      [tenantId, courseId, 'Quiz Integrity Module'],
    );
    const moduleId = moduleResult.rows[0]?.id;
    assert.ok(moduleId);

    const quizAResult = await client.query<{ id: string }>(
      `INSERT INTO quizzes (tenant_id, module_id, title)
       VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, moduleId, 'Quiz A'],
    );
    const quizAId = quizAResult.rows[0]?.id;
    assert.ok(quizAId);

    const quizBResult = await client.query<{ id: string }>(
      `INSERT INTO quizzes (tenant_id, module_id, title)
       VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, moduleId, 'Quiz B'],
    );
    const quizBId = quizBResult.rows[0]?.id;
    assert.ok(quizBId);

    const questionAResult = await client.query<{ id: string }>(
      `INSERT INTO quiz_questions (tenant_id, quiz_id, question_text, question_type, order_index)
       VALUES ($1, $2, $3, 'mcq', 0) RETURNING id`,
      [tenantId, quizAId, 'Question A'],
    );
    const questionAId = questionAResult.rows[0]?.id;
    assert.ok(questionAId);

    const questionBResult = await client.query<{ id: string }>(
      `INSERT INTO quiz_questions (tenant_id, quiz_id, question_text, question_type, order_index)
       VALUES ($1, $2, $3, 'mcq', 0) RETURNING id`,
      [tenantId, quizBId, 'Question B'],
    );
    const questionBId = questionBResult.rows[0]?.id;
    assert.ok(questionBId);

    const optionAResult = await client.query<{ id: string }>(
      `INSERT INTO quiz_options (tenant_id, question_id, option_text, order_index)
       VALUES ($1, $2, $3, 0) RETURNING id`,
      [tenantId, questionAId, 'Option A'],
    );
    const optionAId = optionAResult.rows[0]?.id;
    assert.ok(optionAId);

    const optionBResult = await client.query<{ id: string }>(
      `INSERT INTO quiz_options (tenant_id, question_id, option_text, order_index)
       VALUES ($1, $2, $3, 0) RETURNING id`,
      [tenantId, questionBId, 'Option B'],
    );
    const optionBId = optionBResult.rows[0]?.id;
    assert.ok(optionBId);

    const attemptResult = await client.query<{ id: string }>(
      `INSERT INTO quiz_attempts (tenant_id, quiz_id, user_id)
       VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, quizAId, userId],
    );
    const attemptId = attemptResult.rows[0]?.id;
    assert.ok(attemptId);

    await client.query('SAVEPOINT before_wrong_question');
    await assert.rejects(
      client.query(
        `INSERT INTO quiz_answers (tenant_id, attempt_id, quiz_id, question_id)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, attemptId, quizAId, questionBId],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23503');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_wrong_question');

    const answerResult = await client.query<{ id: string }>(
      `INSERT INTO quiz_answers (tenant_id, attempt_id, quiz_id, question_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, attemptId, quizAId, questionAId],
    );
    const answerId = answerResult.rows[0]?.id;
    assert.ok(answerId);

    await client.query('SAVEPOINT before_wrong_option');
    await assert.rejects(
      client.query(
        `INSERT INTO quiz_answer_options (tenant_id, answer_id, question_id, option_id)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, answerId, questionAId, optionBId],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23503');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_wrong_option');

    await client.query(
      `INSERT INTO quiz_answer_options (tenant_id, answer_id, question_id, option_id)
       VALUES ($1, $2, $3, $4)`,
      [tenantId, answerId, questionAId, optionAId],
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('database ties each course rating to an enrollment, enforces a 1–5 range and prevents duplicate student ratings', async () => {
  const tenantResult = await databasePool.query<{ id: string }>(
    'SELECT id FROM tenants WHERE slug = $1',
    ['vertexlearn-ai'],
  );
  const tenantId = tenantResult.rows[0]?.id;
  assert.ok(tenantId);

  const client = await databasePool.connect();
  const suffix = randomUUID();

  try {
    await client.query('BEGIN');
    const userResult = await client.query<{ id: string }>(
      `INSERT INTO users (tenant_id, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, 'Course Rating Integrity Test', `${suffix}@example.test`, 'test-hash'],
    );
    const studentId = userResult.rows[0]?.id;
    assert.ok(studentId);

    const courseResult = await client.query<{ id: string }>(
      `INSERT INTO courses (tenant_id, instructor_id, title)
       VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, studentId, `Course Rating Integrity ${suffix}`],
    );
    const courseId = courseResult.rows[0]?.id;
    assert.ok(courseId);

    await client.query('SAVEPOINT before_rating_without_enrollment');
    await assert.rejects(
      client.query(
        `INSERT INTO course_ratings (tenant_id, course_id, student_id, rating)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, courseId, studentId, 5],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23503');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_rating_without_enrollment');

    await client.query(
      `INSERT INTO enrollments (tenant_id, user_id, course_id)
       VALUES ($1, $2, $3)`,
      [tenantId, studentId, courseId],
    );
    await client.query(
      `INSERT INTO course_ratings (tenant_id, course_id, student_id, rating)
       VALUES ($1, $2, $3, $4)`,
      [tenantId, courseId, studentId, 4],
    );

    await client.query('SAVEPOINT before_duplicate_course_rating');
    await assert.rejects(
      client.query(
        `INSERT INTO course_ratings (tenant_id, course_id, student_id, rating)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, courseId, studentId, 5],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23505');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_duplicate_course_rating');

    const secondUserResult = await client.query<{ id: string }>(
      `INSERT INTO users (tenant_id, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, 'Second Course Rating Integrity Test', `${randomUUID()}@example.test`, 'test-hash'],
    );
    const secondStudentId = secondUserResult.rows[0]?.id;
    assert.ok(secondStudentId);
    await client.query(
      `INSERT INTO enrollments (tenant_id, user_id, course_id)
       VALUES ($1, $2, $3)`,
      [tenantId, secondStudentId, courseId],
    );

    await client.query('SAVEPOINT before_invalid_course_rating');
    await assert.rejects(
      client.query(
        `INSERT INTO course_ratings (tenant_id, course_id, student_id, rating)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, courseId, secondStudentId, 6],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23514');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_invalid_course_rating');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test.after(async () => {
  await databasePool.end();
});

test('database prevents discussion replies from crossing thread or tenant boundaries', async () => {
  const tenantResult = await databasePool.query<{ id: string }>(
    'SELECT id FROM tenants WHERE slug = $1',
    ['vertexlearn-ai'],
  );
  const tenantId = tenantResult.rows[0]?.id;
  assert.ok(tenantId);

  const client = await databasePool.connect();
  const suffix = randomUUID();
  const otherTenantId = randomUUID();

  try {
    await client.query('BEGIN');

    const userResult = await client.query<{ id: string }>(
      `INSERT INTO users (tenant_id, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, 'Discussion Integrity Test', `${suffix}@example.test`, 'test-hash'],
    );
    const userId = userResult.rows[0]?.id;
    assert.ok(userId);

    const courseResult = await client.query<{ id: string }>(
      `INSERT INTO courses (tenant_id, instructor_id, title)
       VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, userId, `Discussion Integrity Course ${suffix}`],
    );
    const courseId = courseResult.rows[0]?.id;
    assert.ok(courseId);

    const threadAResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_threads (tenant_id, course_id, created_by, title)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, courseId, userId, 'Thread A'],
    );
    const threadAId = threadAResult.rows[0]?.id;
    assert.ok(threadAId);

    const threadBResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_threads (tenant_id, course_id, created_by, title)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, courseId, userId, 'Thread B'],
    );
    const threadBId = threadBResult.rows[0]?.id;
    assert.ok(threadBId);

    const rootAResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_posts (tenant_id, thread_id, user_id, content)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, threadAId, userId, 'Root post A'],
    );
    assert.ok(rootAResult.rows[0]?.id);

    const rootBResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_posts (tenant_id, thread_id, user_id, content)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, threadBId, userId, 'Root post B'],
    );
    const rootBId = rootBResult.rows[0]?.id;
    assert.ok(rootBId);

    await client.query('SAVEPOINT before_cross_thread_reply');
    await assert.rejects(
      client.query(
        `INSERT INTO discussion_posts (tenant_id, thread_id, user_id, parent_post_id, content)
         VALUES ($1, $2, $3, $4, $5)`,
        [tenantId, threadAId, userId, rootBId, 'Invalid cross-thread reply'],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23503');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_cross_thread_reply');

    const otherUserId = randomUUID();
    await client.query(
      'INSERT INTO tenants (id, name, slug) VALUES ($1, $2, $3)',
      [otherTenantId, 'Discussion Tenant Test', `discussion-${suffix}`],
    );
    await client.query(
      `INSERT INTO users (id, tenant_id, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4, $5)`,
      [otherUserId, otherTenantId, 'Other Tenant User', `${otherUserId}@example.test`, 'test-hash'],
    );
    const otherCourseResult = await client.query<{ id: string }>(
      `INSERT INTO courses (tenant_id, instructor_id, title)
       VALUES ($1, $2, $3) RETURNING id`,
      [otherTenantId, otherUserId, `Other Tenant Course ${suffix}`],
    );
    const otherCourseId = otherCourseResult.rows[0]?.id;
    assert.ok(otherCourseId);
    const otherThreadResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_threads (tenant_id, course_id, created_by, title)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [otherTenantId, otherCourseId, otherUserId, 'Other tenant thread'],
    );
    const otherThreadId = otherThreadResult.rows[0]?.id;
    assert.ok(otherThreadId);

    await client.query('SAVEPOINT before_cross_tenant_post');
    await assert.rejects(
      client.query(
        `INSERT INTO discussion_posts (tenant_id, thread_id, user_id, content)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, otherThreadId, userId, 'Invalid cross-tenant post'],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23503');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_cross_tenant_post');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('database keeps reported posts in the same tenant and discussion thread and enforces review state', async () => {
  const tenantResult = await databasePool.query<{ id: string }>(
    'SELECT id FROM tenants WHERE slug = $1',
    ['vertexlearn-ai'],
  );
  const tenantId = tenantResult.rows[0]?.id;
  assert.ok(tenantId);

  const client = await databasePool.connect();
  const suffix = randomUUID();

  try {
    await client.query('BEGIN');

    const userResult = await client.query<{ id: string }>(
      `INSERT INTO users (tenant_id, full_name, email, password_hash)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, 'Moderation Integrity Test', `${suffix}@example.test`, 'test-hash'],
    );
    const userId = userResult.rows[0]?.id;
    assert.ok(userId);

    const courseResult = await client.query<{ id: string }>(
      `INSERT INTO courses (tenant_id, instructor_id, title)
       VALUES ($1, $2, $3) RETURNING id`,
      [tenantId, userId, `Moderation Integrity Course ${suffix}`],
    );
    const courseId = courseResult.rows[0]?.id;
    assert.ok(courseId);

    const threadResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_threads (tenant_id, course_id, created_by, title)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, courseId, userId, 'First thread'],
    );
    const threadId = threadResult.rows[0]?.id;
    assert.ok(threadId);

    const otherThreadResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_threads (tenant_id, course_id, created_by, title)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, courseId, userId, 'Second thread'],
    );
    const otherThreadId = otherThreadResult.rows[0]?.id;
    assert.ok(otherThreadId);

    const postResult = await client.query<{ id: string }>(
      `INSERT INTO discussion_posts (tenant_id, thread_id, user_id, content)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [tenantId, threadId, userId, 'Post in the first thread'],
    );
    const postId = postResult.rows[0]?.id;
    assert.ok(postId);

    await client.query('SAVEPOINT before_cross_thread_report');
    await assert.rejects(
      client.query(
        `INSERT INTO content_reports (tenant_id, thread_id, post_id, reporter_id, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [tenantId, otherThreadId, postId, userId, 'Wrong thread reference'],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23503');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_cross_thread_report');

    await client.query('SAVEPOINT before_invalid_hidden_state');
    await assert.rejects(
      client.query(
        `UPDATE discussion_posts SET is_hidden = true WHERE id = $1`,
        [postId],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23514');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_invalid_hidden_state');

    const reportResult = await client.query<{ id: string }>(
      `INSERT INTO content_reports (tenant_id, thread_id, post_id, reporter_id, reason)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [tenantId, threadId, postId, userId, 'Valid report record'],
    );
    const reportId = reportResult.rows[0]?.id;
    assert.ok(reportId);

    await client.query('SAVEPOINT before_invalid_review_state');
    await assert.rejects(
      client.query(
        `UPDATE content_reports SET status = 'resolved' WHERE id = $1`,
        [reportId],
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal((error as NodeJS.ErrnoException).code, '23514');
        return true;
      },
    );
    await client.query('ROLLBACK TO SAVEPOINT before_invalid_review_state');

    await client.query(
      `UPDATE content_reports
       SET status = 'resolved', reviewer_id = $2, reviewed_at = now()
       WHERE id = $1`,
      [reportId, userId],
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
