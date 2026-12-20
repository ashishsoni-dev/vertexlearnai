import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { createRefreshToken, hashRefreshToken, createAccessToken, verifyAccessToken } from '../src/auth/tokens.js';
import { loginSchema, registerSchema } from '../src/auth/validation.js';

const TEST_PASSWORD = 'Correct-Horse-Battery-7!';

test('passwords are stored as bcrypt hashes and verified safely', async () => {
  const passwordHash = await hashPassword(TEST_PASSWORD);

  assert.notEqual(passwordHash, TEST_PASSWORD);
  assert.equal(await verifyPassword(TEST_PASSWORD, passwordHash), true);
  assert.equal(await verifyPassword('incorrect-password', passwordHash), false);
  assert.equal(await verifyPassword(TEST_PASSWORD, null), false);
});

test('refresh tokens are random and stored as SHA-256 hashes', () => {
  const firstToken = createRefreshToken();
  const secondToken = createRefreshToken();

  assert.notEqual(firstToken, secondToken);
  assert.equal(hashRefreshToken(firstToken).length, 64);
  assert.notEqual(hashRefreshToken(firstToken), firstToken);
});

test('access tokens contain the expected identity and session claims', async () => {
  const values = { userId: randomUUID(), tenantId: randomUUID(), sessionId: randomUUID() };
  const token = await createAccessToken(values);
  const verified = await verifyAccessToken(token);

  assert.deepEqual(verified && {
    userId: verified.userId,
    tenantId: verified.tenantId,
    sessionId: verified.sessionId,
  }, values);
});

test('registration normalizes email and rejects role or tenant fields', () => {
  const valid = registerSchema.parse({
    full_name: '  Test Student  ',
    email: '  STUDENT@example.test  ',
    password: TEST_PASSWORD,
  });

  assert.equal(valid.full_name, 'Test Student');
  assert.equal(valid.email, 'student@example.test');
  assert.throws(() => registerSchema.parse({
    full_name: 'Test Student',
    email: 'student@example.test',
    password: TEST_PASSWORD,
    role: 'admin',
  }));
  assert.throws(() => registerSchema.parse({
    full_name: 'Test Student',
    email: 'student@example.test',
    password: TEST_PASSWORD,
    tenant_id: randomUUID(),
  }));
});

test('login validates email and does not accept additional fields', () => {
  const valid = loginSchema.parse({ email: 'STUDENT@example.test', password: TEST_PASSWORD });
  assert.equal(valid.email, 'student@example.test');
  assert.throws(() => loginSchema.parse({ email: 'student@example.test', password: TEST_PASSWORD, role: 'admin' }));
});
