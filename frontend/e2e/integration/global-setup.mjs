import { execFileSync } from 'node:child_process';

function requireEnv(name, expected) {
  if (process.env[name] !== expected) throw new Error(`P4 integration test guard rejected ${name}.`);
}

function requireLoopbackUrl(name, expectedProtocol, expectedHost, expectedPort, expectedPath = null, expectedUser = null) {
  let value;
  try { value = new URL(process.env[name] ?? ''); } catch { throw new Error(`P4 integration test guard rejected ${name}: invalid URL.`); }
  if (
    value.protocol !== expectedProtocol || value.hostname !== expectedHost || value.port !== expectedPort ||
    (expectedPath !== null && value.pathname !== expectedPath) ||
    (expectedUser !== null && value.username !== expectedUser)
  ) throw new Error(`P4 integration test guard rejected ${name}: target is not the isolated loopback service.`);
}

function resetP4AuthIpRateLimitCounters() {
  const container = 'vertexlearn-p4-test-redis';
  const running = execFileSync('docker', ['inspect', '--format', '{{.State.Running}}', container], { encoding: 'utf8' }).trim();
  if (running !== 'true') throw new Error('P4 E2E guard: isolated Redis container is not running.');

  const prefix = 'vertexlearn:rate-limit:auth-ip:';
  const output = execFileSync(
    'docker', ['exec', container, 'redis-cli', '--scan', '--pattern', `${prefix}*`],
    { encoding: 'utf8' },
  );
  const keys = output.split(/\r?\n/).map((key) => key.trim()).filter(Boolean);
  if (keys.some((key) => !key.startsWith(prefix))) {
    throw new Error('P4 E2E guard: Redis returned a key outside the auth-IP rate-limit namespace.');
  }

  for (let index = 0; index < keys.length; index += 100) {
    const batch = keys.slice(index, index + 100);
    execFileSync('docker', ['exec', container, 'redis-cli', 'DEL', ...batch], { encoding: 'utf8' });
  }
  console.log(`[P4 E2E] Cleared ${keys.length} auth-IP rate-limit counters in isolated P4 Redis only.`);
}

export default async function globalSetup() {
  requireEnv('P4_TEST_MODE', 'true');
  requireEnv('NODE_ENV', 'test');
  requireEnv('P4_TEST_DATABASE_NAME', 'vertexlearn_phase4_test');
  requireEnv('P4_TEST_BASE_URL', 'http://127.0.0.1:4000');
  requireLoopbackUrl('DATABASE_URL', 'postgresql:', '127.0.0.1', '5434', '/vertexlearn_phase4_test', 'vertexlearn_phase4_test');
  requireLoopbackUrl('REDIS_URL', 'redis:', '127.0.0.1', '6380');
  for (const name of [
    'AI_GEMINI_ENABLED',
    'AI_GEMINI_TUTOR_ENABLED',
    'AI_GEMINI_LEARNING_TOOLS_ENABLED',
    'AI_GEMINI_TRANSCRIPTION_ENABLED',
  ]) requireEnv(name, 'false');

  // The separate auth-rate-limit integration test verifies the 10/min/IP rule.
  // Reset only its counters in the isolated P4 Redis before this multi-role E2E
  // flow so earlier test runs do not poison the browser session test.
  resetP4AuthIpRateLimitCounters();

  const response = await fetch('http://127.0.0.1:4000/api/v1/ready', { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`P4 backend readiness failed with HTTP ${response.status}.`);
  const body = await response.json();
  if (body?.status !== 'ready' || body?.dependencies?.postgres !== 'ok' || body?.dependencies?.redis !== 'ok') {
    throw new Error('P4 backend readiness response did not confirm PostgreSQL and Redis.');
  }
}
