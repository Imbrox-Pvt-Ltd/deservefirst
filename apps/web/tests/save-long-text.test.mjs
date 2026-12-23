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

test('a megabyte of Japanese is saved whole', async () => {
  api(() => ({ id: 'p1', version: 2 }));
  const body = '漢'.repeat(349_000);
  assert.equal((await saveLongText('shop', 'post', target, { body }, null)).ok, true);
  assert.equal(asked[0].method, 'PATCH');
  assert.equal(asked[0].body.body, body);
});

test('a field with a name of the merchant’s own may be as long as the API lets it', async () => {
  const story = 'a'.repeat(1_000_000);
  const fields = (story) => ({ story });
  const patch = (story) => ({ values: { story } });
  for (const [kind, ofStory, ...args] of [
    ['entry', patch, target], ['entry', patch, null], ['entryCopy', patch, 'e1'],
    ['translations', fields, 'blog_posts', 'p1', 'fr'], ['policyTranslations', fields, 'refund', 'fr'],
  ]) {
    api(({ method }) => (method === 'GET' ? null : { id: 'e1' }));
    assert.equal((await saveLongText('shop', kind, ...args, ofStory(story), null)).ok, true, kind);
    assert.equal(asked.find(({ method }) => method !== 'GET').body.values.story, story, kind);
    api(({ method }) => (method === 'GET' ? null : { id: 'e1' }));
    assert.equal((await saveLongText('shop', kind, ...args, ofStory(story.repeat(2)), null)).reason, 'error.textTooLong', kind);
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
