import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';

const app = createApp({
  corsOrigins: env.CORS_ORIGINS,
  readinessChecks: {
    postgres: async () => undefined,
    redis: async () => undefined,
  },
});
const trustedOrigin = env.CORS_ORIGINS[0];

assert.ok(trustedOrigin, 'The API test requires at least one configured trusted origin.');

test('Supertest: API liveness responds without requiring database or Redis access', async () => {
  const response = await request(app).get('/api/v1/health').expect(200);
  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.service, 'vertexlearn-ai-api');
  assert.equal(typeof response.body.requestId, 'string');
});

test('Supertest: CORS preflight allows the configured frontend origin with credentials', async () => {
  const response = await request(app)
    .options('/api/v1/auth/login')
    .set('Origin', trustedOrigin)
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'content-type')
    .expect(204);

  assert.equal(response.headers['access-control-allow-origin'], trustedOrigin);
  assert.equal(response.headers['access-control-allow-credentials'], 'true');
});

test('Supertest: untrusted origin is rejected before login validation or database access', async () => {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', 'https://untrusted-origin.invalid')
    .send({ email: 'invalid', password: '' })
    .expect(403);

  assert.equal(response.body.error.code, 'ORIGIN_NOT_ALLOWED');
});

test('Supertest: trusted-origin login rejects malformed credentials before database access', async () => {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', trustedOrigin)
    .send({ email: 'not-an-email', password: '' })
    .expect(400);

  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('Supertest: refresh without an HttpOnly cookie fails closed', async () => {
  const response = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Origin', trustedOrigin)
    .send({})
    .expect(401);

  assert.equal(response.body.error.code, 'INVALID_REFRESH_SESSION');
  assert.ok(response.headers['set-cookie']?.some((cookie) => cookie.includes('vertexlearn_refresh=')));
});

test.after(async () => {
  await closeRateLimitRedisClient();
});
