import assert from 'node:assert/strict';
import type { Request, RequestHandler, Response } from 'express';
import test from 'node:test';
import { requireRole, requireSelfOrAdmin } from '../src/middleware/authentication.js';
import type { AuthContext } from '../src/auth/types.js';

function requestWithAuth(auth: AuthContext, params: Record<string, string | string[]> = {}): Request {
  return { auth, params } as unknown as Request;
}

function runMiddleware(middleware: RequestHandler, request: Request) {
  let nextError: unknown;
  let nextCalled = false;
  middleware(request, {} as Response, (error) => {
    nextCalled = true;
    nextError = error;
  });
  return { nextCalled, nextError };
}

const student: AuthContext = {
  id: 'student-id',
  tenantId: 'tenant-id',
  sessionId: 'session-id',
  full_name: 'Test Student',
  email: 'student@example.test',
  avatar_url: null,
  role: 'student',
  roles: ['student'],
};

test('role middleware allows an assigned role and blocks other roles', () => {
  const allowed = runMiddleware(requireRole('student'), requestWithAuth(student));
  const blocked = runMiddleware(requireRole('admin'), requestWithAuth(student));

  assert.equal(allowed.nextCalled, true);
  assert.equal(allowed.nextError, undefined);
  assert.equal(blocked.nextCalled, true);
  assert.equal((blocked.nextError as { statusCode?: number }).statusCode, 403);
});

test('self-or-admin middleware allows own records and blocks another user', () => {
  const ownRecord = runMiddleware(requireSelfOrAdmin('userId'), requestWithAuth(student, { userId: 'student-id' }));
  const anotherRecord = runMiddleware(requireSelfOrAdmin('userId'), requestWithAuth(student, { userId: 'other-id' }));
  const invalidArrayParameter = runMiddleware(
    requireSelfOrAdmin('userId'),
    requestWithAuth(student, { userId: ['student-id', 'other-id'] }),
  );

  assert.equal(ownRecord.nextError, undefined);
  assert.equal((anotherRecord.nextError as { statusCode?: number }).statusCode, 403);
  assert.equal((invalidArrayParameter.nextError as { statusCode?: number }).statusCode, 404);
});
