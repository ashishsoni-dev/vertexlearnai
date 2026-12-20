import { defineConfig } from 'drizzle-kit';
import 'dotenv/config';
import { resolveMigrationDatabaseUrl } from './src/config/migration-database-url.js';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: {
    url: resolveMigrationDatabaseUrl({
      nodeEnv: process.env.NODE_ENV ?? 'development',
      runtimeDatabaseUrl: process.env.DATABASE_URL ?? 'postgresql://vertexlearn_dev:vertexlearn_local_only@127.0.0.1:5432/vertexlearn_dev',
      migrationDatabaseUrl: process.env.DATABASE_MIGRATION_URL,
    }),
  },
  strict: true,
  verbose: true,
});
