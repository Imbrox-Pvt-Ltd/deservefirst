/**
 * Web · tests/screen-change.test.mjs
 * Another screen is heard once it is asked for, and nothing else is taken for one.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { source } from './mount.mjs';

const { hearScreenChanges, onScreenChange } = source('lib/screen-change.ts');

function page(answer = async () => 'answer') {
  const open = {
    fetch: answer,
    location: { href: 'https://admin.test/store/shop/pages?tab=x', pathname: '/store/shop/pages', origin: 'https://admin.test' },
  };
  hearScreenChanges(open);
  hearScreenChanges(open);
  return open;
}

test('another screen is heard, once, and its answer goes through', async () => {
  const heard = [];
  const quiet = onScreenChange((leaving) => heard.push(leaving));
  const open = page();
  const rsc = { headers: { rsc: '1' } };
  assert.equal(await open.fetch('https://admin.test/store/shop/themes?_rsc=1', rsc), 'answer');
  assert.deepEqual(heard, [true]);
  for (const [address, init] of [
    ['https://admin.test/store/shop/pages?tab=y&_rsc=1', rsc],
    ['https://admin.test/store/shop/themes?_rsc=1', { headers: { rsc: '1', 'next-router-prefetch': '1' } }],
    ['https://admin.test/store/shop/themes', { method: 'POST', headers: { 'next-action': 'a' } }],
    ['https://admin.test/uploads/x', undefined],
    ['https://elsewhere.test/a', rsc],
  ]) await open.fetch(address, init);
  assert.deepEqual(heard, [true]);
  quiet();
  await open.fetch('/store/shop/themes', rsc);
  assert.deepEqual(heard, [true], 'nobody listens any more');
});

test('a screen that cannot be fetched is taken back', async () => {
  const heard = [];
  const quiet = onScreenChange((leaving) => heard.push(leaving));
  const open = page(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(open.fetch('/store/shop/themes', { headers: { rsc: '1' } }), TypeError);
  assert.deepEqual(heard, [true, false]);
  quiet();
});
