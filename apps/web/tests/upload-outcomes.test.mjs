/**
 * Web · tests/upload-outcomes.test.mjs
 * How an upload ended is told to a copy of it, once the first one has ended.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { source } from './mount.mjs';

const { UploadOutcomes } = source('lib/upload-outcomes.ts');
const { keptFor } = source('lib/kept-for.ts');
const ann = keptFor({ userId: 'ann', storeId: 's1', permissions: [] }, 'token', 'shop');
const STORED = { state: 'answered', answer: '{}', status: 201 };

test('a copy of an upload waits for the first one to end', async () => {
  const all = new UploadOutcomes();
  assert.equal(await all.ended(ann, '1', 5), null);
  assert.deepEqual(all.get(ann, '1'), { state: 'notKnown' });
  all.set(ann, '1', { state: 'underWay' });
  setTimeout(() => all.set(ann, '1', STORED), 30);
  assert.deepEqual(await all.ended(ann, '1', 5), STORED);
});
