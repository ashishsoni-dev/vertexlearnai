const EXPECTED_BASE_URL = 'http://127.0.0.1:4000';

/**
 * Validate that a P4 load test can only target the isolated local P4 stack.
 * This function has no I/O and is shared by k6 initialization and Node tests.
 * @param {Record<string, string | undefined>} environment
 * @returns {true} when every safety condition is satisfied
 */
export function validateP4Environment(environment) {
  if (!environment || typeof environment !== 'object') {
    throw new Error('P4 load test environment is missing.');
  }

  if (environment.P4_TEST_MODE !== 'true' || environment.NODE_ENV !== 'test') {
    throw new Error('P4 test environment is not loaded. Dot-source scripts/Set-P4TestEnvironment.ps1 first.');
  }
  if (environment.P4_TEST_DATABASE_NAME !== 'vertexlearn_phase4_test') {
    throw new Error('P4 test database marker is missing or incorrect.');
  }
  if (environment.P4_TEST_BASE_URL !== EXPECTED_BASE_URL) {
    throw new Error(`Load test is restricted to ${EXPECTED_BASE_URL}.`);
  }

  // k6 does not provide the browser WHATWG URL constructor as a global.
  // Validate the fixed local-only targets with anchored patterns instead; do
  // not import a remote helper or expose database credentials to the script.
  const databaseUrl = String(environment.DATABASE_URL || '');
  const redisUrl = String(environment.REDIS_URL || '');
  const databaseTarget = /^(?:postgres|postgresql):\/\/(?:[^@/]+@)?127\.0\.0\.1:5434\/vertexlearn_phase4_test(?:[?#].*)?$/i;
  const redisTarget = /^redis:\/\/(?:[^@/]+@)?127\.0\.0\.1:6380(?:\/.*)?$/i;

  if (!databaseTarget.test(databaseUrl)) {
    throw new Error('Load test environment does not point to the isolated P4 PostgreSQL database.');
  }
  if (!redisTarget.test(redisUrl)) {
    throw new Error('Load test environment does not point to the isolated P4 Redis instance.');
  }

  const geminiFlags = [
    environment.AI_GEMINI_ENABLED,
    environment.AI_GEMINI_TUTOR_ENABLED,
    environment.AI_GEMINI_LEARNING_TOOLS_ENABLED,
    environment.AI_GEMINI_TRANSCRIPTION_ENABLED,
  ];
  if (geminiFlags.some((flag) => String(flag).toLowerCase() !== 'false')) {
    throw new Error('Gemini must remain disabled during the P4 local load test.');
  }

  return true;
}
