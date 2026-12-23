/**
 * Web · tests/action-limit.test.mjs
 * A file is measured as it is sent, so what passes here fits in the megabyte
 * an action takes.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitsInAction } from '../lib/action-limit.ts';

const MEGABYTE = 1024 * 1024;

test('text near the limit fits only when its encoded size does', () => {
  assert.equal(fitsInAction('a'.repeat(999_000)), true);
  assert.equal(fitsInAction('a'.repeat(MEGABYTE)), false);
  // Half the size on disk, all of it quotation marks.
  assert.equal(fitsInAction('"'.repeat(600_000)), false);
  assert.equal(fitsInAction('é'.repeat(600_000)), false);
});
