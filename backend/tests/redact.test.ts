import assert from 'node:assert/strict';
import test from 'node:test';
import { redactSensitiveData } from '../src/utils/redact.js';

test('logger redaction masks sensitive fields recursively', () => {
  const result = redactSensitiveData({
    username: 'sample-user',
    password: 'do-not-log',
    session: { refreshToken: 'do-not-log-either' },
    headers: { Authorization: 'Bearer do-not-log' },
    items: [{ api_key: 'do-not-log-too' }],
    timestamp: new Date('2026-11-21T00:00:00.000Z'),
    failure: new Error('private database connection detail'),
  }) as Record<string, unknown>;

  assert.equal(result.username, 'sample-user');
  assert.equal(result.password, '[REDACTED]');
  assert.deepEqual(result.session, { refreshToken: '[REDACTED]' });
  assert.deepEqual(result.headers, { Authorization: '[REDACTED]' });
  assert.deepEqual(result.items, [{ api_key: '[REDACTED]' }]);
  assert.equal(result.timestamp, '2026-11-21T00:00:00.000Z');
  assert.deepEqual(result.failure, { name: 'Error' });
  assert.equal(JSON.stringify(result).includes('private database connection detail'), false);
});
