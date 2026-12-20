import { and, eq, sql } from 'drizzle-orm';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { env } from '../config/env.js';
import { databasePool } from '../config/database.js';
import { logger } from '../config/logger.js';
import { db } from './client.js';
import { auditLogs, roles, tenants, userRoles, users } from './schema/index.js';
import { seedReferenceData } from './seed.js';
import { hashPassword } from '../auth/password.js';

export async function seedDevelopmentAdmin(): Promise<void> {
  if (env.NODE_ENV !== 'development') {
    throw new Error('The one-time Admin bootstrap is available only in development.');
  }

  const fullName = env.ADMIN_BOOTSTRAP_NAME;
  const email = env.ADMIN_BOOTSTRAP_EMAIL?.toLowerCase();
  const password = env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!fullName || !email || !password) {
    throw new Error('Set ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD in backend/.env first.');
  }

  const tenantId = await seedReferenceData();
  const [adminRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, 'admin')).limit(1);
  if (!adminRole) throw new Error('The Admin role has not been initialized.');

  const wasAlreadyInitialized = await db.transaction(async (tx) => {
    const [lockedTenant] = await tx
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .for('update');

    if (!lockedTenant) throw new Error('The default tenant is unavailable.');

    const [existingUser] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), eq(sql`lower(${users.email})`, email)))
      .limit(1);

    if (existingUser) {
      const [existingRole] = await tx
        .select({ userId: userRoles.userId })
        .from(userRoles)
        .where(and(
          eq(userRoles.tenantId, tenantId),
          eq(userRoles.userId, existingUser.id),
          eq(userRoles.roleId, adminRole.id),
        ))
        .limit(1);

      if (existingRole) return true;
      throw new Error('An account with the bootstrap email already exists. Existing users are not promoted by this command.');
    }

    const [existingAdmin] = await tx
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(and(eq(userRoles.tenantId, tenantId), eq(userRoles.roleId, adminRole.id)))
      .limit(1);

    if (existingAdmin) {
      throw new Error('The one-time Admin bootstrap has already been used for this tenant. Use an existing Admin account.');
    }

    const passwordHash = await hashPassword(password);
    const [createdUser] = await tx.insert(users).values({
      tenantId,
      fullName,
      email,
      passwordHash,
    }).returning({ id: users.id });

    if (!createdUser) throw new Error('Admin bootstrap did not return a user ID.');

    await tx.insert(userRoles).values({ tenantId, userId: createdUser.id, roleId: adminRole.id });
    await tx.insert(auditLogs).values({
      tenantId,
      actorId: createdUser.id,
      action: 'admin.bootstrap_created',
      entity: 'user',
      entityId: createdUser.id,
      metadata: { roles: ['admin'], source: 'development-bootstrap' },
    });

    return false;
  });

  if (wasAlreadyInitialized) {
    logger.info('Development Admin account is already initialized');
    return;
  }

  logger.info('Development Admin account initialized');
}

const currentFile = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';

if (currentFile === import.meta.url) {
  seedDevelopmentAdmin()
    .catch((error: unknown) => {
      logger.error('Admin bootstrap failed', { errorName: error instanceof Error ? error.name : 'UnknownError' });
      process.exitCode = 1;
    })
    .finally(async () => {
      await databasePool.end();
    });
}
