import assert from 'node:assert/strict';
import test from 'node:test';
import { createRateLimitKey, toFixedWindowState } from '../src/middleware/rate-limit.js';

test('rate-limit identities are hashed before they become Redis keys', () => {
  const key = createRateLimitKey('auth-ip', '203.0.113.42');
  assert.match(key, /^vertexlearn:rate-limit:auth-ip:[a-f0-9]{64}$/);
  assert.equal(key.includes('203.0.113.42'), false);
});

test('fixed-window decisions expose remaining requests and retry time', () => {
  assert.deepEqual(toFixedWindowState(1, 60_000, 10), {
    allowed: true,
    limit: 10,
    remaining: 9,
    resetSeconds: 60,
    retryAfterSeconds: 60,
  });
  assert.deepEqual(toFixedWindowState(11, 1_200, 10), {
    allowed: false,
    limit: 10,
    remaining: 0,
    resetSeconds: 2,
    retryAfterSeconds: 2,
  });
});
