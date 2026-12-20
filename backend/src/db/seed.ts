import { eq } from 'drizzle-orm';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { databasePool } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { db } from './client.js';
import { badges, roles, tenants } from './schema/index.js';

const DEFAULT_TENANT = {
  name: 'VertexLearn AI',
  slug: env.DEFAULT_TENANT_SLUG,
};

const DEFAULT_BADGES = [
  { name: 'First Course Completed', description: 'Awarded after the learner completes their first eligible course.' },
  { name: '7-Day Learning Streak', description: 'Awarded after meaningful learning activity on seven consecutive UTC calendar days.' },
  { name: 'Perfect Quiz Score', description: 'Awarded after earning every available point on a fully reviewed quiz attempt.' },
];

const DEFAULT_ROLES = [
  { name: 'student', description: 'Learner workspace access' },
  { name: 'instructor', description: 'Course author and teaching access' },
  { name: 'admin', description: 'Platform administration access' },
];

export async function seedReferenceData(database: typeof db = db): Promise<string> {
  const [createdTenant] = await database
    .insert(tenants)
    .values(DEFAULT_TENANT)
    .onConflictDoNothing({ target: tenants.slug })
    .returning({ id: tenants.id });

  const existingTenant = createdTenant ?? (await database
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, DEFAULT_TENANT.slug))
    .limit(1))[0];

  if (!existingTenant) {
    throw new Error('The default tenant could not be created or found.');
  }

  await database.insert(roles).values(DEFAULT_ROLES).onConflictDoNothing({ target: roles.name });
  await database.insert(badges).values(DEFAULT_BADGES.map((badge) => ({ tenantId: existingTenant.id, ...badge })))
    .onConflictDoNothing({ target: [badges.tenantId, badges.name] });

  return existingTenant.id;
}

async function main(): Promise<void> {
  const tenantId = await seedReferenceData();
  logger.info('Database reference data is ready', { tenantId, roles: DEFAULT_ROLES.map((role) => role.name) });
}

const currentFile = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';

if (currentFile === import.meta.url) {
  main()
    .catch((error: unknown) => {
      logger.error('Database seeding failed', { errorName: error instanceof Error ? error.name : 'UnknownError' });
      process.exitCode = 1;
    })
    .finally(async () => {
      await databasePool.end();
    });
}
