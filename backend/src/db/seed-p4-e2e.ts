import { and, eq, sql } from 'drizzle-orm';
import { databasePool } from '../config/database.js';
import { env } from '../config/env.js';
import { hashPassword } from '../auth/password.js';
import { db } from './client.js';
import { refreshSessions, roles, tenants, userRoles, users } from './schema/index.js';

const TEST_PASSWORD = 'P4-Only-Integration-Test!2026';
const TEST_ACCOUNTS = [
  { role: 'student', fullName: 'P4 Integration Student', email: 'p4-e2e-student@example.test' },
  { role: 'instructor', fullName: 'P4 Integration Instructor', email: 'p4-e2e-instructor@example.test' },
  { role: 'admin', fullName: 'P4 Integration Admin', email: 'p4-e2e-admin@example.test' },
] as const;

function assertP4OnlyTarget(): void {
  if (process.env.P4_TEST_MODE !== 'true' || env.NODE_ENV !== 'test') {
    throw new Error('Refusing to seed browser test accounts: P4_TEST_MODE=true and NODE_ENV=test are required.');
  }
  if (process.env.P4_TEST_DATABASE_NAME !== 'vertexlearn_phase4_test') {
    throw new Error('Refusing to seed browser test accounts: P4 test database marker is missing.');
  }
  const databaseUrl = new URL(env.DATABASE_URL);
  if (
    databaseUrl.hostname !== '127.0.0.1' || databaseUrl.port !== '5434' ||
    databaseUrl.pathname !== '/vertexlearn_phase4_test' || databaseUrl.username !== 'vertexlearn_phase4_test'
  ) {
    throw new Error('Refusing to seed browser test accounts: database target is not the isolated P4 test database.');
  }
  const redisUrl = new URL(env.REDIS_URL);
  if (redisUrl.protocol !== 'redis:' || redisUrl.hostname !== '127.0.0.1' || redisUrl.port !== '6380') {
    throw new Error('Refusing to seed browser test accounts: Redis target is not the isolated P4 test instance.');
  }
  const geminiFlags = [
    process.env.AI_GEMINI_ENABLED,
    process.env.AI_GEMINI_TUTOR_ENABLED,
    process.env.AI_GEMINI_LEARNING_TOOLS_ENABLED,
    process.env.AI_GEMINI_TRANSCRIPTION_ENABLED,
  ];
  if (geminiFlags.some((flag) => String(flag).toLowerCase() !== 'false')) {
    throw new Error('Refusing to seed browser test accounts: all Gemini feature flags must be false.');
  }
}

async function seedP4BrowserAccounts(): Promise<void> {
  assertP4OnlyTarget();
  const passwordHash = await hashPassword(TEST_PASSWORD);

  await db.transaction(async (tx) => {
    const [tenant] = await tx.select({ id: tenants.id })
      .from(tenants)
      .where(and(eq(tenants.slug, env.DEFAULT_TENANT_SLUG), eq(tenants.isActive, true)))
      .limit(1);
    if (!tenant) throw new Error('The default P4 test tenant is missing. Run the guarded db:seed command first.');

    for (const account of TEST_ACCOUNTS) {
      const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, account.role)).limit(1);
      if (!role) throw new Error(`Required role ${account.role} is missing. Run the guarded db:seed command first.`);

      const [existing] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.tenantId, tenant.id), sql`lower(${users.email}) = ${account.email}`))
        .limit(1);

      let userId: string;
      if (existing) {
        userId = existing.id;
        await tx.update(users).set({
          fullName: account.fullName,
          passwordHash,
          isActive: true,
          updatedAt: new Date(),
        }).where(and(eq(users.tenantId, tenant.id), eq(users.id, userId)));
        await tx.delete(refreshSessions).where(and(
          eq(refreshSessions.tenantId, tenant.id),
          eq(refreshSessions.userId, userId),
        ));
        await tx.delete(userRoles).where(and(
          eq(userRoles.tenantId, tenant.id),
          eq(userRoles.userId, userId),
        ));
      } else {
        const [created] = await tx.insert(users).values({
          tenantId: tenant.id,
          fullName: account.fullName,
          email: account.email,
          passwordHash,
          isActive: true,
        }).returning({ id: users.id });
        if (!created) throw new Error(`Could not create synthetic ${account.role} account.`);
        userId = created.id;
      }

      await tx.insert(userRoles).values({ tenantId: tenant.id, userId, roleId: role.id });
    }
  });

  console.log('P4 browser accounts seeded in the isolated test database:');
  for (const account of TEST_ACCOUNTS) console.log(`- ${account.role}: ${account.email}`);
  console.log('Shared password: P4-Only-Integration-Test!2026 (test database only; never use outside P4 tests).');
}

try {
  await seedP4BrowserAccounts();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'P4 browser account seeding failed.');
  process.exitCode = 1;
} finally {
  await databasePool.end();
}
