import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDiscussionPostTree, formatDiscussionDate, getDiscussionPostCount } from '../src/features/student/studentDiscussionsModel.ts';

function post(id, parent_post_id = null, is_hidden = false) {
  return {
    id,
    parent_post_id,
    content: `Post ${id}`,
    is_hidden,
    author: { id: `user-${id}`, full_name: `User ${id}` },
    created_at: '2026-12-03T10:00:00.000Z',
  };
}

test('discussion posts are grouped under their server-provided parent IDs', () => {
  const tree = buildDiscussionPostTree([post('root'), post('reply', 'root'), post('nested', 'reply')]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].id, 'root');
  assert.equal(tree[0].replies[0].id, 'reply');
  assert.equal(tree[0].replies[0].replies[0].id, 'nested');
});

test('orphan replies remain visible instead of being silently discarded', () => {
  const tree = buildDiscussionPostTree([post('reply', 'not-loaded')]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].id, 'reply');
});

test('discussion post order follows chronological API response order', () => {
  const tree = buildDiscussionPostTree([post('root'), post('reply-a', 'root'), post('reply-b', 'root')]);
  assert.deepEqual(tree[0].replies.map((item) => item.id), ['reply-a', 'reply-b']);
});

test('hidden moderator posts are preserved as hidden records', () => {
  const tree = buildDiscussionPostTree([post('root', null, true)]);
  assert.equal(tree[0].is_hidden, true);
});

test('discussion post count uses returned records only', () => {
  assert.equal(getDiscussionPostCount([post('a'), post('b')]), 2);
  assert.equal(getDiscussionPostCount([]), 0);
});

test('discussion dates format safely and invalid dates do not crash', () => {
  assert.notEqual(formatDiscussionDate('2026-12-03T10:00:00.000Z'), 'Date unavailable');
  assert.equal(formatDiscussionDate('not-a-date'), 'Date unavailable');
});
