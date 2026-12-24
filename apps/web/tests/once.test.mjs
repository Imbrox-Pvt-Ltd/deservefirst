/**
 * Web · tests/once.test.mjs
 * The copy a browser sends by itself does not write a second time.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { once } from '../lib/once.ts';

test('a copy gets the first answer, also while the first is still at work', async () => {
  let done = 0;
  const run = async () => { await new Promise((resolve) => setTimeout(resolve, 20)); return ++done; };
  assert.deepEqual(await Promise.all([once('ann', 'a', run), once('ann', 'a', run)]), [1, 1]);
  assert.equal(await once('ann', 'a', run), 1);
  assert.equal(await once('ann', 'b', run), 2, 'pressed again');
  assert.equal(await once('bob', 'a', run), 3, 'somebody else');
  assert.equal(await once('ann', null, run), 4, 'no id');
});

test('a write that failed is not done again for a copy', async () => {
  let tries = 0;
  const run = async () => { tries += 1; throw new Error('lost'); };
  await assert.rejects(once('ann', 'c', run), /lost/);
  await assert.rejects(once('ann', 'c', run), /lost/);
  assert.equal(tries, 1);
});
