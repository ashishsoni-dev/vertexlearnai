import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageAdminUser,
  canRevokeAdminRole,
  formatAdminCoursePrice,
  formatAdminDate,
  formatAdminModerationStatus,
  formatAdminRole,
  formatAdminUserStatus,
  getAdminRoleAction,
  getAdminUserInitials,
  getManagedCourseCount,
} from '../src/features/admin/adminWorkspaceModel.ts';

const baseUser = {
  id: 'user-1',
  full_name: 'Avery Taylor',
  email: 'avery@example.test',
  status: 'active',
  roles: ['student'],
  course_count: 0,
  joined_at: '2026-12-01T10:00:00.000Z',
};

test('role action assigns missing roles and revokes assigned roles', () => {
  assert.equal(getAdminRoleAction(['student'], 'instructor'), 'assign');
  assert.equal(getAdminRoleAction(['student', 'instructor'], 'instructor'), 'revoke');
});

test('role labels preserve the supported server role names', () => {
  assert.equal(formatAdminRole('student'), 'Student');
  assert.equal(formatAdminRole('instructor'), 'Instructor');
  assert.equal(formatAdminRole('admin'), 'Admin');
});


test('a user must retain at least one role when revoking assignments', () => {
  assert.equal(canRevokeAdminRole(['student'], 'student'), false);
  assert.equal(canRevokeAdminRole(['student', 'instructor'], 'student'), true);
  assert.equal(canRevokeAdminRole(['student'], 'instructor'), false);
});

test('account status labels match backend status values', () => {
  assert.equal(formatAdminUserStatus('active'), 'Active');
  assert.equal(formatAdminUserStatus('suspended'), 'Suspended');
});

test('moderation status labels map server states without inventing values', () => {
  assert.equal(formatAdminModerationStatus('pending'), 'Under review');
  assert.equal(formatAdminModerationStatus('resolved'), 'Resolved');
  assert.equal(formatAdminModerationStatus('dismissed'), 'Dismissed');
});

test('user initials handle whitespace and empty names safely', () => {
  assert.equal(getAdminUserInitials('Avery Taylor'), 'AT');
  assert.equal(getAdminUserInitials('  Avery   '), 'A');
  assert.equal(getAdminUserInitials('   '), 'U');
});

test('joined date formatter handles valid and invalid API timestamps', () => {
  assert.notEqual(formatAdminDate('2026-12-03T12:00:00.000Z'), 'Date unavailable');
  assert.equal(formatAdminDate('invalid'), 'Date unavailable');
  assert.equal(formatAdminDate(null), 'Date unavailable');
});

test('course price labels do not imply that paid checkout is enabled', () => {
  assert.equal(formatAdminCoursePrice(0), 'Free course');
  assert.equal(formatAdminCoursePrice(1250), 'Paid price metadata: 1,250 · checkout disabled');
  assert.equal(formatAdminCoursePrice(Number.NaN), 'Price unavailable');
});

test('current admin account cannot be managed from the user directory', () => {
  assert.equal(canManageAdminUser('user-1', baseUser), false);
  assert.equal(canManageAdminUser('user-2', baseUser), true);
  assert.equal(canManageAdminUser(undefined, baseUser), false);
});

test('managed course count is shown only for accounts with the instructor role', () => {
  assert.equal(getManagedCourseCount({ ...baseUser, roles: ['instructor'], course_count: 4 }), '4');
  assert.equal(getManagedCourseCount({ ...baseUser, roles: ['student'], course_count: 0 }), '—');
});
