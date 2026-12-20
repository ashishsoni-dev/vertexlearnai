import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';

test('authentication cookie endpoints enforce the exact trusted Origin allowlist', async () => {
  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1/auth`;
  const trustedOrigin = env.CORS_ORIGINS[0];
  const testIp = `198.51.100.${Math.floor(Math.random() * 254) + 1}`;
  assert.ok(trustedOrigin);

  try {
    const blockedRequests = await Promise.all([
      fetch(`${baseUrl}/register`, { method: 'POST', headers: { Origin: 'https://untrusted.example.test', 'Content-Type': 'application/json', 'X-Forwarded-For': testIp }, body: '{}' }),
      fetch(`${baseUrl}/login`, { method: 'POST', headers: { Origin: 'https://untrusted.example.test', 'Content-Type': 'application/json', 'X-Forwarded-For': testIp }, body: '{}' }),
      fetch(`${baseUrl}/refresh`, { method: 'POST', headers: { Origin: 'https://untrusted.example.test', Cookie: 'vertexlearn_refresh=invalid', 'X-Forwarded-For': testIp } }),
      fetch(`${baseUrl}/logout`, { method: 'POST', headers: { Origin: 'https://untrusted.example.test', Cookie: 'vertexlearn_refresh=invalid', 'X-Forwarded-For': testIp } }),
    ]);

    assert.deepEqual(blockedRequests.map((response) => response.status), [403, 403, 403, 403]);

    const trustedRegister = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { Origin: trustedOrigin, 'Content-Type': 'application/json', 'X-Forwarded-For': testIp },
      body: '{}',
    });
    const trustedLogin = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { Origin: trustedOrigin, 'Content-Type': 'application/json', 'X-Forwarded-For': testIp },
      body: '{}',
    });
    const trustedRefresh = await fetch(`${baseUrl}/refresh`, { method: 'POST', headers: { Origin: trustedOrigin, 'X-Forwarded-For': testIp } });
    const trustedLogout = await fetch(`${baseUrl}/logout`, { method: 'POST', headers: { Origin: trustedOrigin, 'X-Forwarded-For': testIp } });

    assert.equal(trustedRegister.status, 400);
    assert.equal(trustedLogin.status, 400);
    assert.equal(trustedRefresh.status, 401);
    assert.equal(trustedLogout.status, 204);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test.after(async () => {
  await closeRateLimitRedisClient();
});
