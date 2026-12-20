import assert from 'node:assert/strict';
import test from 'node:test';
import { loadProxyTrust } from '../src/config/proxy-trust.js';

test('production API requires exactly one immediate proxy peer IP', () => {
  assert.equal(loadProxyTrust({ NODE_ENV: 'production', TRUST_PROXY: '192.0.2.10' }), '192.0.2.10');
  assert.equal(loadProxyTrust({ NODE_ENV: 'production', TRUST_PROXY: '2001:db8::10' }), '2001:db8::10');

  for (const value of [undefined, '', 'loopback', '172.17.0.0/16', '127.0.0.1,127.0.0.2', '*', '1']) {
    const source: NodeJS.ProcessEnv = { NODE_ENV: 'production' };
    if (value !== undefined) source.TRUST_PROXY = value;
    assert.throws(() => loadProxyTrust(source), /TRUST_PROXY/, String(value));
  }
});

test('development and test keep loopback-only proxy trust', () => {
  assert.equal(loadProxyTrust({ NODE_ENV: 'development' }), 'loopback');
  assert.equal(loadProxyTrust({ NODE_ENV: 'test' }), 'loopback');
  assert.equal(loadProxyTrust({}), 'loopback');
  assert.throws(
    () => loadProxyTrust({ NODE_ENV: 'development', TRUST_PROXY: '127.0.0.1' }),
    /TRUST_PROXY/,
  );
});
test('Railway production disables Express proxy trust and rejects TRUST_PROXY overrides', () => {
  const railway: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    RAILWAY_ENVIRONMENT_ID: 'test-environment',
    RAILWAY_SERVICE_ID: 'test-service',
  };

  assert.equal(loadProxyTrust(railway), false);
  assert.throws(
    () => loadProxyTrust({ ...railway, TRUST_PROXY: '*' }),
    /TRUST_PROXY must be unset on Railway/,
  );
});
