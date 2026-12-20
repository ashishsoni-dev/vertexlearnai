import assert from 'node:assert/strict';
import test from 'node:test';
import { validateP4Environment } from './p4-safety-guard.js';

const validEnvironment = Object.freeze({
  P4_TEST_MODE: 'true',
  NODE_ENV: 'test',
  P4_TEST_DATABASE_NAME: 'vertexlearn_phase4_test',
  P4_TEST_BASE_URL: 'http://127.0.0.1:4000',
  DATABASE_URL: 'postgresql://vertexlearn_phase4_test:local-only@127.0.0.1:5434/vertexlearn_phase4_test',
  REDIS_URL: 'redis://127.0.0.1:6380',
  AI_GEMINI_ENABLED: 'false',
  AI_GEMINI_TUTOR_ENABLED: 'false',
  AI_GEMINI_LEARNING_TOOLS_ENABLED: 'false',
  AI_GEMINI_TRANSCRIPTION_ENABLED: 'false',
});

test('accepts only the isolated local P4 environment', () => {
  assert.equal(validateP4Environment(validEnvironment), true);
});

test('rejects a non-loopback load-test base URL before k6 setup can run', () => {
  assert.throws(
    () => validateP4Environment({ ...validEnvironment, P4_TEST_BASE_URL: 'https://example.invalid' }),
    /Load test is restricted to http:\/\/127\.0\.0\.1:4000\./,
  );
});

test('rejects a non-P4 PostgreSQL target', () => {
  assert.throws(
    () => validateP4Environment({
      ...validEnvironment,
      DATABASE_URL: 'postgresql://user:password@127.0.0.1:5433/vertexlearn_phase3_test',
    }),
    /isolated P4 PostgreSQL database/,
  );
});

test('rejects a non-P4 Redis target', () => {
  assert.throws(
    () => validateP4Environment({ ...validEnvironment, REDIS_URL: 'redis://127.0.0.1:6379' }),
    /isolated P4 Redis instance/,
  );
});

test('rejects any enabled Gemini flag', () => {
  assert.throws(
    () => validateP4Environment({ ...validEnvironment, AI_GEMINI_TUTOR_ENABLED: 'true' }),
    /Gemini must remain disabled/,
  );
});
