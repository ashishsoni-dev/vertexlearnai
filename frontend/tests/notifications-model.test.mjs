import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatNotificationDate,
  getNotificationPageCount,
  toNotificationStatus,
} from '../src/features/shared/notificationModel.ts';

test('notification filters map to the Express status query contract', () => {
  assert.equal(toNotificationStatus('All'), 'all');
  assert.equal(toNotificationStatus('Unread'), 'unread');
});

test('notification page count has a safe minimum of one page', () => {
  assert.equal(getNotificationPageCount(0), 1);
  assert.equal(getNotificationPageCount(null), 1);
  assert.equal(getNotificationPageCount(undefined), 1);
  assert.equal(getNotificationPageCount(3.8), 3);
  assert.equal(getNotificationPageCount(4), 4);
});

test('notification dates format valid ISO timestamps', () => {
  assert.notEqual(formatNotificationDate('2026-12-03T08:30:00.000Z'), 'Date unavailable');
});

test('notification dates safely handle invalid values', () => {
  assert.equal(formatNotificationDate('not-a-date'), 'Date unavailable');
});
