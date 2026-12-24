/**
 * Web · tests/upload-outcomes.test.mjs
 * Only the sender may ask how an upload ended, and what is kept has a limit.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { UploadOutcomes } from '../lib/upload-outcomes.ts';

const NOT_KNOWN = { state: 'notKnown' };
const STORED = { state: 'answered', answer: '{}', status: 201 };

test('what is known is for its sender alone, and for a few minutes', () => {
  let now = 0;
  const all = new UploadOutcomes(10, () => now);
  all.set('ann', '1', { state: 'underWay' });
  now += 3_600_000;
  assert.deepEqual(all.get('ann', '1'), { state: 'underWay' });
  all.set('ann', '1', STORED);
  assert.deepEqual(all.get('ann', '1'), STORED);
  assert.deepEqual(all.get('bob', '1'), NOT_KNOWN);
  now += 11 * 60_000;
  assert.deepEqual(all.get('ann', '1'), NOT_KNOWN);
});

test('it never holds more than it may', () => {
  const all = new UploadOutcomes(3);
  for (let id = 0; id < 10; id += 1) all.set('ann', String(id), STORED);
  assert.deepEqual([6, 7, 8, 9].map((id) => all.get('ann', String(id)).state), ['notKnown', 'answered', 'answered', 'answered']);
});

test('a copy of an upload waits for the first one to end', async () => {
  const all = new UploadOutcomes();
  assert.equal(await all.ended('ann', '1', 5), null);
  all.set('ann', '1', { state: 'underWay' });
  setTimeout(() => all.set('ann', '1', STORED), 30);
  assert.deepEqual(await all.ended('ann', '1', 5), STORED);
});
