import { Pool } from 'pg';
import { env } from './env.js';

export function createDatabasePool(connectionString = env.DATABASE_URL): Pool {
  return new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 2_000,
    idleTimeoutMillis: 10_000,
    application_name: 'vertexlearn-ai-core-api',
  });
}

export const databasePool = createDatabasePool();
