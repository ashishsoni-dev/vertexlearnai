import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';

async function withServer<T>(app: ReturnType<typeof createApp>, run: (baseUrl: string) => Promise<T>): Promise<T> {
  const server: Server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    return await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('liveness endpoint responds without checking external services', async () => {
  const app = createApp({
    corsOrigins: ['http://localhost:5173'],
    readinessChecks: {
      postgres: async () => { throw new Error('Database should not be checked by liveness'); },
      redis: async () => { throw new Error('Redis should not be checked by liveness'); },
    },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/health`);
    const payload = await response.json() as { status: string; service: string; requestId: string };

    assert.equal(response.status, 200);
    assert.equal(payload.status, 'ok');
    assert.equal(payload.service, 'vertexlearn-ai-api');
    assert.ok(payload.requestId.length > 0);
    assert.equal(response.headers.get('x-request-id'), payload.requestId);
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  });
});

test('readiness endpoint returns ready when PostgreSQL and Redis checks pass', async () => {
  const app = createApp({
    corsOrigins: ['http://localhost:5173'],
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/ready`);
    const payload = await response.json() as { status: string; dependencies: Record<string, string> };

    assert.equal(response.status, 200);
    assert.equal(payload.status, 'ready');
    assert.deepEqual(payload.dependencies, { postgres: 'ok', redis: 'ok' });
  });
});

test('readiness endpoint fails closed when a dependency check fails', async () => {
  const app = createApp({
    corsOrigins: ['http://localhost:5173'],
    readinessChecks: {
      postgres: async () => undefined,
      redis: async () => { throw new Error('Private Redis connection detail'); },
    },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/ready`);
    const payload = await response.json() as { status: string; dependencies: Record<string, string> };

    assert.equal(response.status, 503);
    assert.equal(payload.status, 'not_ready');
    assert.deepEqual(payload.dependencies, { postgres: 'ok', redis: 'unavailable' });
    assert.equal(JSON.stringify(payload).includes('Private Redis connection detail'), false);
  });
});

test('unknown routes return the shared error response shape', async () => {
  const app = createApp({
    corsOrigins: ['http://localhost:5173'],
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/not-a-real-route`);
    const payload = await response.json() as { error: { code: string }; requestId: string };

    assert.equal(response.status, 404);
    assert.equal(payload.error.code, 'ROUTE_NOT_FOUND');
    assert.ok(payload.requestId.length > 0);
  });
});

test('CORS allows the configured frontend and does not allow unknown origins', async () => {
  const app = createApp({
    corsOrigins: ['http://localhost:5173'],
    readinessChecks: { postgres: async () => undefined, redis: async () => undefined },
  });

  await withServer(app, async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/api/v1/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    const blocked = await fetch(`${baseUrl}/api/v1/health`, {
      headers: { Origin: 'https://untrusted.example' },
    });

    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(blocked.headers.get('access-control-allow-origin'), null);
  });
});
