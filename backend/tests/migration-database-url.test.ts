import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveMigrationDatabaseUrl } from '../src/config/migration-database-url.js';

const LOCAL_DATABASE_URL = 'postgresql://vertexlearn_dev:vertexlearn_local_only@127.0.0.1:5432/vertexlearn_dev';
const POOLED_NEON_URL = 'postgresql://test-user:test-password@ep-vertexlearn-test-pooler.c-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
const DIRECT_NEON_URL = 'postgresql://test-user:test-password@ep-vertexlearn-test.c-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';

test('development uses DATABASE_URL when no separate migration URL is supplied', () => {
  assert.equal(resolveMigrationDatabaseUrl({
    nodeEnv: 'development',
    runtimeDatabaseUrl: LOCAL_DATABASE_URL,
    migrationDatabaseUrl: undefined,
  }), LOCAL_DATABASE_URL);
});

test('a supplied direct URL takes precedence for local Drizzle commands', () => {
  assert.equal(resolveMigrationDatabaseUrl({
    nodeEnv: 'development',
    runtimeDatabaseUrl: LOCAL_DATABASE_URL,
    migrationDatabaseUrl: DIRECT_NEON_URL,
  }), DIRECT_NEON_URL);
});

test('production requires a separate migration URL instead of falling back to the pooled runtime URL', () => {
  assert.throws(() => resolveMigrationDatabaseUrl({
    nodeEnv: 'production',
    runtimeDatabaseUrl: POOLED_NEON_URL,
    migrationDatabaseUrl: undefined,
  }), /DATABASE_MIGRATION_URL/);
});

test('production accepts only a direct Neon migration endpoint', () => {
  assert.equal(resolveMigrationDatabaseUrl({
    nodeEnv: 'production',
    runtimeDatabaseUrl: POOLED_NEON_URL,
    migrationDatabaseUrl: DIRECT_NEON_URL,
  }), DIRECT_NEON_URL);
});

test('migration resolver rejects pooled Neon URLs', () => {
  assert.throws(() => resolveMigrationDatabaseUrl({
    nodeEnv: 'production',
    runtimeDatabaseUrl: POOLED_NEON_URL,
    migrationDatabaseUrl: POOLED_NEON_URL,
  }), /direct Neon endpoint/);
  assert.throws(() => resolveMigrationDatabaseUrl({
    nodeEnv: 'development',
    runtimeDatabaseUrl: LOCAL_DATABASE_URL,
    migrationDatabaseUrl: POOLED_NEON_URL,
  }), /direct Neon endpoint/);
});

test('production rejects non-Neon migration endpoints', () => {
  assert.throws(() => resolveMigrationDatabaseUrl({
    nodeEnv: 'production',
    runtimeDatabaseUrl: POOLED_NEON_URL,
    migrationDatabaseUrl: 'postgresql://user:password@db.example.test/neondb?sslmode=require',
  }), /direct Neon endpoint/);
});

test('invalid database URLs fail without echoing credentials', () => {
  const privatePassword = 'synthetic-private-password';
  assert.throws(() => resolveMigrationDatabaseUrl({
    nodeEnv: 'production',
    runtimeDatabaseUrl: POOLED_NEON_URL,
    migrationDatabaseUrl: `https://user:${privatePassword}@db.example.test/neondb`,
  }), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /PostgreSQL|direct Neon/);
    assert.equal(error.message.includes(privatePassword), false);
    return true;
  });
});
