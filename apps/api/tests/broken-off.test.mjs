/**
 * API · tests/broken-off.test.mjs
 * Only a sender who went away is taken for one. A fault of storage stays a fault.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { brokenOff } from '../dist/core/http/broken-off.js';

const cut = Object.assign(new Error('Premature close'), { code: 'ERR_STREAM_PREMATURE_CLOSE' });
const gone = { complete: false, destroyed: true };

test('a sender who went away in the middle, and nothing else', () => {
  assert.equal(brokenOff(cut, gone), true);
  assert.equal(brokenOff(cut, { complete: true, destroyed: true }), false, 'the body had come: this is storage');
  assert.equal(brokenOff(cut, { complete: false, destroyed: false }), false, 'the sender is still there');
  for (const code of ['ENOSPC', 'EACCES', 'EIO', undefined]) {
    assert.equal(brokenOff(Object.assign(new Error('x'), { code }), gone), false, String(code));
  }
  assert.equal(brokenOff(null, gone), false);
});
