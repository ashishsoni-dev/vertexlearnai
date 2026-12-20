import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEnv } from '../src/config/env.js';
import { buildSmtpTransportOptions } from '../src/config/smtp.js';

const token = 'production-internal-service-token-1234567890';

function productionConfig(overrides: NodeJS.ProcessEnv = {}) {
  return loadEnv({
    NODE_ENV: 'production',
    HOST: '0.0.0.0',
    CORS_ORIGINS: 'https://app.example.test',
    // Synthetic pooled Neon endpoint: this unit test validates SMTP only and never connects to a database.
    DATABASE_URL: 'postgresql://test-user:test-password@ep-vertexlearn-test-pooler.c-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    AI_SERVICE_URL: 'http://ai-service:8100',
    AI_INTERNAL_SERVICE_TOKEN: token,
    JWT_ACCESS_SECRET: 'unit-test-jwt-secret-long-enough-for-production-config',
    MAIL_SMTP_ENABLED: 'true',
    MAIL_SMTP_AUTH_METHOD: 'app_password',
    MAIL_SMTP_USER: 'mailer@gmail.com',
    MAIL_SMTP_PASSWORD: 'abcd efgh ijkl mnop',
    MAIL_FROM: 'mailer@gmail.com',
    ...overrides,
  });
}

test('Gmail App Password transport enforces STARTTLS and validates certificates', () => {
  const options = buildSmtpTransportOptions(productionConfig());

  assert.equal(options.host, 'smtp.gmail.com');
  assert.equal(options.port, 587);
  assert.equal(options.secure, false);
  assert.equal(options.requireTLS, true);
  assert.deepEqual(options.tls, { minVersion: 'TLSv1.2', rejectUnauthorized: true });
  assert.deepEqual(options.auth, { user: 'mailer@gmail.com', pass: 'abcdefghijklmnop' });
});

test('Gmail OAuth2 transport uses refresh credentials and mandatory STARTTLS', () => {
  const options = buildSmtpTransportOptions(productionConfig({
    MAIL_SMTP_AUTH_METHOD: 'oauth2',
    MAIL_SMTP_PASSWORD: undefined,
    MAIL_SMTP_OAUTH_CLIENT_ID: 'client-id.apps.googleusercontent.com',
    MAIL_SMTP_OAUTH_CLIENT_SECRET: 'synthetic-client-secret',
    MAIL_SMTP_OAUTH_REFRESH_TOKEN: 'synthetic-refresh-token',
  }));

  assert.equal(options.requireTLS, true);
  assert.deepEqual(options.auth, {
    type: 'OAuth2',
    user: 'mailer@gmail.com',
    clientId: 'client-id.apps.googleusercontent.com',
    clientSecret: 'synthetic-client-secret',
    refreshToken: 'synthetic-refresh-token',
  });
});

test('production email transport remains disabled unless explicitly enabled', () => {
  const config = loadEnv({
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://app.example.test',
    // Synthetic pooled Neon endpoint: this unit test validates SMTP only and never connects to a database.
    DATABASE_URL: 'postgresql://test-user:test-password@ep-vertexlearn-test-pooler.c-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    AI_SERVICE_URL: 'http://ai-service:8100',
    AI_INTERNAL_SERVICE_TOKEN: token,
    JWT_ACCESS_SECRET: 'unit-test-jwt-secret-long-enough-for-production-config',
  });

  assert.equal(config.MAIL_SMTP_ENABLED, false);
  assert.equal(config.MAIL_SMTP_AUTH_METHOD, 'none');
});
