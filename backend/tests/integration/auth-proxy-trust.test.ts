import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { closeRateLimitRedisClient } from '../../src/middleware/rate-limit.js';

function createTestIp(): string {
  return `198.51.100.${Math.floor(Math.random() * 254) + 1}`;
}

function postRegistration(port: number, sourceAddress: string, forwardedFor: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      hostname: '127.0.0.1',
      port,
      path: '/api/v1/auth/register',
      method: 'POST',
      localAddress: sourceAddress,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': '2',
        'X-Forwarded-For': forwardedFor,
      },
    }, (response) => {
      response.resume();
      response.once('end', () => resolve(response.statusCode ?? 0));
    });

    request.once('error', reject);
    request.end('{}');
  });
}

async function makeElevenRequests(port: number, sourceAddress: string, forwardedFor: string): Promise<number[]> {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 11; attempt += 1) {
    statuses.push(await postRegistration(port, sourceAddress, forwardedFor));
  }
  return statuses;
}

test('only the exact configured proxy peer can supply the client IP for auth rate limiting', async () => {
  const app = createApp({
    corsOrigins: env.CORS_ORIGINS,
    trustProxy: '127.0.0.1',
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const firstClientIp = createTestIp();
  let secondClientIp = createTestIp();
  while (secondClientIp === firstClientIp) secondClientIp = createTestIp();

  try {
    const trustedFirstClient = await makeElevenRequests(address.port, '127.0.0.1', firstClientIp);
    assert.deepEqual(trustedFirstClient.slice(0, 10), Array(10).fill(400));
    assert.equal(trustedFirstClient[10], 429);

    // Same TCP proxy peer, different forwarded client: it must receive a fresh bucket.
    const trustedSecondClient = await makeElevenRequests(address.port, '127.0.0.1', secondClientIp);
    assert.deepEqual(trustedSecondClient.slice(0, 10), Array(10).fill(400));
    assert.equal(trustedSecondClient[10], 429);

    // Untrusted peer spoofs the already-exhausted first client IP. Its spoof must be ignored.
    const untrustedSpoof = await makeElevenRequests(address.port, '127.0.0.2', firstClientIp);
    assert.deepEqual(untrustedSpoof.slice(0, 10), Array(10).fill(400));
    assert.equal(untrustedSpoof[10], 429);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test.after(async () => {
  await closeRateLimitRedisClient();
});
