import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearMemoryAccessToken,
  getMemoryAccessToken,
  setMemoryAccessToken,
} from '../src/services/api/accessToken.ts';

test('access token is held in memory and can be replaced and cleared', () => {
  clearMemoryAccessToken();
  assert.equal(getMemoryAccessToken(), null);

  setMemoryAccessToken('first-test-token');
  assert.equal(getMemoryAccessToken(), 'first-test-token');

  setMemoryAccessToken('rotated-test-token');
  assert.equal(getMemoryAccessToken(), 'rotated-test-token');

  clearMemoryAccessToken();
  assert.equal(getMemoryAccessToken(), null);
});
