import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { and, inArray } from 'drizzle-orm';
import test from 'node:test';
import { databasePool } from '../../src/config/database.js';
import { db } from '../../src/db/client.js';
import { courses, payments, tenants, users } from '../../src/db/schema/index.js';
import { getSuccessfulPaymentRevenue } from '../../src/analytics/analytics.service.js';

const createdTenantIds: string[] = [];
const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];

async function createTenant(label: string) {
  const suffix = randomUUID();
  const [tenant] = await db.insert(tenants).values({
    name: `GAP-02 ${label}`,
    slug: `gap02-${label.toLowerCase()}-${suffix}`,
  }).returning({ id: tenants.id });
  assert.ok(tenant);
  createdTenantIds.push(tenant.id);

  const [user] = await db.insert(users).values({
    tenantId: tenant.id,
    fullName: `GAP-02 ${label} User`,
    email: `gap02-${label.toLowerCase()}-${suffix}@example.test`,
    passwordHash: 'integration-test-only',
  }).returning({ id: users.id });
  assert.ok(user);
  createdUserIds.push(user.id);

  const [course] = await db.insert(courses).values({
    tenantId: tenant.id,
    instructorId: user.id,
    title: `GAP-02 ${label} Course ${suffix}`,
    price: '500.00',
    status: 'approved',
  }).returning({ id: courses.id });
  assert.ok(course);
  createdCourseIds.push(course.id);

  return { tenantId: tenant.id, userId: user.id, courseId: course.id };
}

// These random, short-lived rows are integration-test fixtures only. They are
// deleted by test.after and are never part of the application seed/demo data.
test('GAP-02 revenue uses only successful payment rows and never invents an empty total', async () => {
  const tenantA = await createTenant('Primary');
  const tenantB = await createTenant('Other');

  const emptySummary = await getSuccessfulPaymentRevenue(tenantA.tenantId);
  assert.deepEqual(emptySummary, {
    status: 'unavailable',
    total_amount: null,
    successful_payment_count: 0,
  });

  await db.insert(payments).values([
    { tenantId: tenantA.tenantId, userId: tenantA.userId, courseId: tenantA.courseId, amount: '100.00', status: 'failed' },
    { tenantId: tenantA.tenantId, userId: tenantA.userId, courseId: tenantA.courseId, amount: '250.00', status: 'refunded' },
  ]);

  const noSuccessSummary = await getSuccessfulPaymentRevenue(tenantA.tenantId);
  assert.deepEqual(noSuccessSummary, {
    status: 'unavailable',
    total_amount: null,
    successful_payment_count: 0,
  });

  await db.insert(payments).values([
    { tenantId: tenantA.tenantId, userId: tenantA.userId, courseId: tenantA.courseId, amount: '19.95', status: 'success' },
    { tenantId: tenantA.tenantId, userId: tenantA.userId, courseId: tenantA.courseId, amount: '0.10', status: 'success' },
    { tenantId: tenantB.tenantId, userId: tenantB.userId, courseId: tenantB.courseId, amount: '1000.00', status: 'success' },
  ]);

  const tenantASummary = await getSuccessfulPaymentRevenue(tenantA.tenantId);
  assert.deepEqual(tenantASummary, {
    status: 'available',
    total_amount: '20.05',
    successful_payment_count: 2,
  });

  const tenantBSummary = await getSuccessfulPaymentRevenue(tenantB.tenantId);
  assert.deepEqual(tenantBSummary, {
    status: 'available',
    total_amount: '1000.00',
    successful_payment_count: 1,
  });

  await assert.rejects(
    db.insert(payments).values({
      tenantId: tenantA.tenantId,
      userId: tenantA.userId,
      courseId: tenantA.courseId,
      amount: '0.00',
      status: 'success',
    }),
    (error: unknown) => {
      const value = error as { code?: string; cause?: { code?: string } };
      assert.equal(value.code ?? value.cause?.code, '23514');
      return true;
    },
  );

  await assert.rejects(
    db.insert(payments).values({
      tenantId: tenantA.tenantId,
      userId: tenantB.userId,
      courseId: tenantA.courseId,
      amount: '5.00',
      status: 'success',
    }),
    (error: unknown) => {
      const value = error as { code?: string; cause?: { code?: string } };
      assert.equal(value.code ?? value.cause?.code, '23503');
      return true;
    },
  );
});

test.after(async () => {
  if (createdTenantIds.length > 0) {
    await db.delete(payments).where(inArray(payments.tenantId, createdTenantIds));
    await db.delete(courses).where(and(inArray(courses.tenantId, createdTenantIds), inArray(courses.id, createdCourseIds)));
    await db.delete(users).where(and(inArray(users.tenantId, createdTenantIds), inArray(users.id, createdUserIds)));
    await db.delete(tenants).where(inArray(tenants.id, createdTenantIds));
  }
  await databasePool.end();
});
