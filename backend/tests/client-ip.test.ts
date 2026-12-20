import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request } from 'express';
import { getClientIp } from '../src/middleware/client-ip.js';

interface RequestFixture {
  ip: string;
  socketIp: string;
  xRealIp?: string;
}

function makeRequest(fixture: RequestFixture): Request {
  return {
    ip: fixture.ip,
    socket: { remoteAddress: fixture.socketIp },
    get: (name: string) => name.toLowerCase() === 'x-real-ip' ? fixture.xRealIp : undefined,
  } as unknown as Request;
}

const railwayEnvironment: NodeJS.ProcessEnv = {
  RAILWAY_ENVIRONMENT_ID: 'test-environment',
  RAILWAY_SERVICE_ID: 'test-service',
};

test('Railway client IP uses a valid edge-provided X-Real-IP', () => {
  const request = makeRequest({
    ip: '100.64.0.10',
    socketIp: '100.64.0.10',
    xRealIp: '203.0.113.25',
  });
  assert.equal(getClientIp(request, railwayEnvironment), '203.0.113.25');
});

test('Railway client IP rejects malformed or missing X-Real-IP and falls back to the socket peer', () => {
  const malformed = makeRequest({
    ip: '100.64.0.11',
    socketIp: '100.64.0.11',
    xRealIp: '203.0.113.25, 198.51.100.7',
  });
  const missing = makeRequest({ ip: '100.64.0.12', socketIp: '100.64.0.12' });

  assert.equal(getClientIp(malformed, railwayEnvironment), '100.64.0.11');
  assert.equal(getClientIp(missing, railwayEnvironment), '100.64.0.12');
});

test('non-Railway requests ignore X-Real-IP and preserve Express client-IP behavior', () => {
  const request = makeRequest({
    ip: '192.0.2.45',
    socketIp: '127.0.0.1',
    xRealIp: '203.0.113.25',
  });
  assert.equal(getClientIp(request, { NODE_ENV: 'production' }), '192.0.2.45');
});
