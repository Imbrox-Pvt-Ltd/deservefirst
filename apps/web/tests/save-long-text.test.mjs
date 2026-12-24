/**
 * Web · tests/save-long-text.test.mjs
 * A post that is too long says so when Save is pressed, and keeps every word.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { api, asked, source } from './mount.mjs';

const { saveLongText } = source('lib/save-long-text.ts');
const { POST } = source('app/store/[handle]/save/route.ts');
const target = { id: 'p1', version: 1 };
const send = (body) =>
  POST(new Request('http://admin.test/store/shop/save', { method: 'POST', body }), { params: Promise.resolve({ handle: 'shop' }) });

test('a text over the limit is refused here, by the limit the API has, and nothing is sent', async () => {
  api(() => ({ id: 'p1', version: 2 }));
  const result = await saveLongText('shop', 'post', target, { body: '漢'.repeat(400_000) }, null);
  assert.deepEqual(result, {
    ok: false, field: 'body', reason: 'error.textTooLong', params: { over: 15, max: 1024 },
  });
  assert.equal(asked.length, 0);
});

test('a new entry carries its fields under `values`, and they are measured there', async () => {
  const entry = (story) => saveLongText('shop', 'entryForm', null, { definitionId: 'd1', values: { story } });
  api(() => ({ id: 'e1' }));
  assert.equal((await entry('a'.repeat(1_000_000))).ok, true);
  assert.equal(asked[0].body.values.story.length, 1_000_000);
  assert.equal((await entry('a'.repeat(2_000_000))).reason, 'error.textTooLong');
});

test('a megabyte of Japanese is saved whole', async () => {
  api(() => ({ id: 'p1', version: 2 }));
  const body = '漢'.repeat(349_000);
  assert.equal((await saveLongText('shop', 'post', target, { body }, null)).ok, true);
  assert.equal(asked[0].method, 'PATCH');
  assert.equal(asked[0].body.body, body);
});

test('a field with a name of the merchant’s own may be as long as the API lets it', async () => {
  const story = 'a'.repeat(1_000_000);
  for (const [kind, ...args] of [
    ['translations', 'blog_posts', 'p1', 'fr'], ['policyTranslations', 'refund', 'fr'],
  ]) {
    const last = (values) => (kind === 'entryForm' ? { definitionId: 'd1', values } : values);
    api(() => ({ id: 'e1' }));
    assert.equal((await saveLongText('shop', kind, ...args, last({ story }))).ok, true, kind);
    assert.equal(asked[0].body.values.story, story, kind);
    api(() => ({ id: 'e1' }));
    assert.equal((await saveLongText('shop', kind, ...args, last({ story: story.repeat(2) }))).reason, 'error.textTooLong', kind);
    assert.equal(asked.length, 0, kind);
  }
});

test('the route stops at its own limit, and runs only what it names', async () => {
  api(() => ({}));
  assert.equal((await send('x'.repeat(3 * 1024 * 1024))).status, 413);
  for (const body of ['', 'null', '{"save":"constructor","args":[]}', '{"save":"deletePost","args":["p1"]}', '{"save":"post"}']) {
    assert.equal((await send(body)).status, 400, body);
  }
  assert.equal(asked.length, 0);
});
