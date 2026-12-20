import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEnv } from '../src/config/env.js';

const TEST_SECRET = 'unit-test-secret-that-is-long-enough-for-hmac';

function loadTestEnv(values: NodeJS.ProcessEnv = {}) {
  return loadEnv({ JWT_ACCESS_SECRET: TEST_SECRET, ...values });
}

test('environment parser supplies safe local development defaults', () => {
  const config = loadTestEnv();

  assert.equal(config.NODE_ENV, 'development');
  assert.equal(config.HOST, '127.0.0.1');
  // Proxy trust is HTTP-server configuration, not part of shared worker AppConfig.
  assert.equal('TRUST_PROXY' in config, false);
  assert.equal(config.PORT, 4000);
  assert.deepEqual(config.CORS_ORIGINS, ['http://localhost:5173']);
  assert.match(config.DATABASE_URL, /^postgresql:\/\//);
  assert.match(config.REDIS_URL, /^redis:\/\//);
  assert.equal(config.AI_SERVICE_URL, 'http://127.0.0.1:8100');
  assert.equal(config.AI_INTERNAL_SERVICE_TOKEN, undefined);
  assert.equal(config.AI_SERVICE_TIMEOUT_MS, 20_000);
  assert.equal(config.ACCESS_TOKEN_TTL_MINUTES, 15);
  assert.equal(config.REFRESH_TOKEN_TTL_DAYS, 7);
});

test('environment parser rejects an unsafe AI service URL', () => {
  assert.throws(() => loadTestEnv({ AI_SERVICE_URL: 'https://user:password@example.test/path?secret=1' }), /AI_SERVICE_URL/);
  assert.throws(() => loadTestEnv({ AI_SERVICE_URL: 'https://ai-service.example.test' }), /AI_SERVICE_URL/);
});

test('environment parser rejects a short or placeholder internal AI token', () => {
  assert.throws(() => loadTestEnv({ AI_INTERNAL_SERVICE_TOKEN: 'short' }), /AI_INTERNAL_SERVICE_TOKEN/);
  assert.throws(() => loadTestEnv({ AI_INTERNAL_SERVICE_TOKEN: 'REPLACE_WITH_RANDOM_SECRET_1234567890' }), /AI_INTERNAL_SERVICE_TOKEN/);
});

test('environment parser rejects an invalid AI service timeout', () => {
  assert.throws(() => loadTestEnv({ AI_SERVICE_TIMEOUT_MS: '30000' }), /AI_SERVICE_TIMEOUT_MS/);
});

test('environment parser rejects an invalid port', () => {
  assert.throws(() => loadTestEnv({ PORT: '70000' }), /PORT/);
});

test('environment parser rejects an unsafe CORS origin', () => {
  assert.throws(() => loadTestEnv({ CORS_ORIGINS: 'file:///C:/app' }), /CORS_ORIGINS/);
});

test('configuration error does not echo a supplied database URL', () => {
  const suppliedUrl = 'https://private-user:private-password@db.example.test/app';

  assert.throws(() => loadTestEnv({ DATABASE_URL: suppliedUrl }), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /DATABASE_URL/);
    assert.equal(error.message.includes('private-password'), false);
    return true;
  });
});


test('production CORS configuration requires HTTPS origins', () => {
  assert.throws(
    () => loadTestEnv({ NODE_ENV: 'production', CORS_ORIGINS: 'http://app.example.test' }),
    /CORS_ORIGINS/,
  );
});

test('environment parser requires a strong JWT secret', () => {
  assert.throws(() => loadEnv({}), /JWT_ACCESS_SECRET/);
  assert.throws(() => loadEnv({ JWT_ACCESS_SECRET: 'short' }), /JWT_ACCESS_SECRET/);
  assert.throws(() => loadEnv({ JWT_ACCESS_SECRET: 'REPLACE_WITH_A_RANDOM_LOCAL_SECRET' }), /JWT_ACCESS_SECRET/);
});

test('Admin bootstrap rejects placeholder passwords', () => {
  assert.throws(() => loadTestEnv({
    ADMIN_BOOTSTRAP_NAME: 'Test Admin',
    ADMIN_BOOTSTRAP_EMAIL: 'admin@example.test',
    ADMIN_BOOTSTRAP_PASSWORD: 'REPLACE_WITH_A_STRONG_PASSWORD',
  }), /ADMIN_BOOTSTRAP_PASSWORD/);
});

test('local Mailpit stays enabled with unauthenticated loopback defaults', () => {
  const config = loadTestEnv();

  assert.equal(config.MAIL_SMTP_ENABLED, true);
  assert.equal(config.MAIL_SMTP_HOST, '127.0.0.1');
  assert.equal(config.MAIL_SMTP_PORT, 1025);
  assert.equal(config.MAIL_SMTP_AUTH_METHOD, 'none');
});

test('local Mailpit permits the Phase 4 host-port mapping without relaxing loopback restrictions', () => {
  const config = loadTestEnv({ MAIL_SMTP_PORT: '1026' });

  assert.equal(config.MAIL_SMTP_HOST, '127.0.0.1');
  assert.equal(config.MAIL_SMTP_PORT, 1026);
  assert.equal(config.MAIL_SMTP_AUTH_METHOD, 'none');
  assert.throws(() => loadTestEnv({ MAIL_SMTP_PORT: '2525' }), /MAIL_SMTP_PORT/);
  assert.throws(() => loadTestEnv({ MAIL_SMTP_HOST: 'mailpit' }), /MAIL_SMTP_HOST/);
});

function productionEnv(overrides: NodeJS.ProcessEnv = {}) {
  return loadTestEnv({
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://app.example.test',
    DATABASE_URL: 'postgresql://test-user:test-password@ep-vertexlearn-test-pooler.c-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    AI_SERVICE_URL: 'http://ai-service:8100',
    AI_INTERNAL_SERVICE_TOKEN: 'production-internal-service-token-1234567890',
    ...overrides,
  });
}

test('shared production configuration does not require HTTP proxy trust for worker bootstrap', () => {
  const config = productionEnv();
  assert.equal('TRUST_PROXY' in config, false);
});

test('production defaults to the authenticated private AI service and keeps Gmail disabled', () => {
  const config = productionEnv();

  assert.equal(config.AI_SERVICE_URL, 'http://ai-service:8100');
  assert.equal(config.AI_INTERNAL_SERVICE_TOKEN, 'production-internal-service-token-1234567890');
  assert.equal(config.MAIL_SMTP_ENABLED, false);
  assert.equal(config.MAIL_SMTP_HOST, 'smtp.gmail.com');
  assert.equal(config.MAIL_SMTP_PORT, 587);
  assert.equal(config.MAIL_SMTP_AUTH_METHOD, 'none');
});
test('production accepts the exact Railway private AI service origin', () => {
  const config = productionEnv({
    AI_SERVICE_URL: 'http://natural-miracle.railway.internal:8100',
  });

  assert.equal(config.AI_SERVICE_URL, 'http://natural-miracle.railway.internal:8100');
});

test('production requires a pooled Neon URL for application runtime traffic', () => {
  assert.throws(
    () => productionEnv({
      DATABASE_URL: 'postgresql://test-user:test-password@ep-vertexlearn-test.c-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    }),
    /DATABASE_URL/,
  );
  assert.throws(
    () => productionEnv({
      DATABASE_URL: 'postgresql://test-user:test-password@db.example.test/neondb?sslmode=require',
    }),
    /DATABASE_URL/,
  );
});

test('runtime configuration does not expose the direct migration URL', () => {
  const config = productionEnv({
    DATABASE_MIGRATION_URL: 'postgresql://test-user:test-password@ep-vertexlearn-test.c-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
  });

  assert.equal(Object.hasOwn(config, 'DATABASE_MIGRATION_URL'), false);
});

test('production rejects missing internal AI authentication', () => {
  assert.throws(
    () => productionEnv({ AI_INTERNAL_SERVICE_TOKEN: undefined }),
    /AI_INTERNAL_SERVICE_TOKEN/,
  );
});

test('production rejects non-approved public or alternate AI service endpoints', () => {
  for (const url of [
    'https://ai.example.test',
    'http://example.test:8100',
    'http://192.168.1.20:8100',
    'http://other-service:8100',
    'http://ai-service:8101',
    'http://user:pass@ai-service:8100',
    'http://ai-service:8100/private',
  ]) {
    assert.throws(() => productionEnv({ AI_SERVICE_URL: url }), /AI_SERVICE_URL/, url);
  }
});

test('production requires authenticated Gmail SMTP with exact host, port and sender', () => {
  assert.throws(() => productionEnv({ MAIL_SMTP_ENABLED: 'true' }), /MAIL_SMTP_AUTH_METHOD/);
  assert.throws(() => productionEnv({
    MAIL_SMTP_ENABLED: 'true',
    MAIL_SMTP_HOST: 'smtp.example.test',
    MAIL_SMTP_AUTH_METHOD: 'app_password',
    MAIL_SMTP_USER: 'mailer@gmail.com',
    MAIL_SMTP_PASSWORD: 'test-app-password',
    MAIL_FROM: 'mailer@gmail.com',
  }), /MAIL_SMTP_HOST/);
  assert.throws(() => productionEnv({
    MAIL_SMTP_ENABLED: 'true',
    MAIL_SMTP_AUTH_METHOD: 'app_password',
    MAIL_SMTP_USER: 'mailer@gmail.com',
    MAIL_SMTP_PASSWORD: 'test-app-password',
    MAIL_FROM: 'different@gmail.com',
  }), /MAIL_FROM/);
});

test('production cannot configure SMTP credentials while the provider is disabled', () => {
  assert.throws(() => productionEnv({
    MAIL_SMTP_ENABLED: 'false',
    MAIL_SMTP_AUTH_METHOD: 'app_password',
    MAIL_SMTP_USER: 'mailer@gmail.com',
    MAIL_SMTP_PASSWORD: 'test-app-password',
  }), /MAIL_SMTP_ENABLED/);
});

test('local configuration rejects external SMTP endpoints and credentials', () => {
  assert.throws(() => loadTestEnv({ MAIL_SMTP_HOST: 'smtp.gmail.com' }), /MAIL_SMTP_HOST/);
  assert.throws(() => loadTestEnv({
    MAIL_SMTP_AUTH_METHOD: 'app_password',
    MAIL_SMTP_USER: 'mailer@gmail.com',
    MAIL_SMTP_PASSWORD: 'test-app-password',
  }), /MAIL_SMTP_AUTH_METHOD/);
});


test('SMTP configuration validation errors never echo credential values', () => {
  const privatePassword = 'synthetic-private-smtp-password';

  assert.throws(() => productionEnv({
    MAIL_SMTP_ENABLED: 'true',
    MAIL_SMTP_AUTH_METHOD: 'app_password',
    MAIL_SMTP_USER: 'mailer@gmail.com',
    MAIL_SMTP_PASSWORD: privatePassword,
    MAIL_FROM: 'different@gmail.com',
  }), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /MAIL_FROM/);
    assert.equal(error.message.includes(privatePassword), false);
    return true;
  });
});
