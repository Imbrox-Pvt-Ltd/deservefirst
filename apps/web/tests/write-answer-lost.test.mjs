/**
 * Web · tests/write-answer-lost.test.mjs
 * A write whose answer is lost may have been done. It is sent once, never again
 * by itself, and the person is told that nobody knows. Reads may be repeated.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { api, asked, refuse, source } from './mount.mjs';

const SESSION = {
  userId: 'u1', storeId: 's1', locale: 'en', permissions: ['content.manage'],
  stores: [{ id: 's1', handle: 'shop', name: 'Shop', timeZone: 'Asia/Kolkata' }],
};
const lost = () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('cut'), { code: 'ECONNRESET' }) }); };
const never = () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('no'), { code: 'ECONNREFUSED' }) }); };
const again = (status) => () => { throw refuse(status, { code: 'internal_error', reason: 'error.busy', params: { seconds: 0 } }, { 'retry-after': '0' }); };
const writesGet = (answer) => ({ path, method }) => {
  if (method !== 'GET') return answer();
  return path === '/auth/session' ? SESSION : [];
};
const writes = () => asked.filter(({ method }) => method !== 'GET').map(({ method, path }) => `${method} ${path}`);

const creates = {
  post: () => source('app/actions/content-admin.ts').savePost('shop', null, { title: 'New' }, null),
  page: () => source('app/actions/content-admin.ts').savePageRecord('shop', null, { title: 'New' }, null, null),
  blog: () => source('app/actions/content-admin.ts').saveBlog('shop', null, { title: 'New' }, null),
  menu: () => source('app/actions/menus.ts').storeMenu('shop', null, { title: 'New', handle: '', items: [] }),
  invitation: () => source('app/actions/staff.ts').inviteStaff('a@example.test', { kind: 'none' }),
};
const said = (result) => result.reason ?? result.error;

for (const [name, create] of Object.entries(creates)) {
  test(`${name}: a lost answer is not followed by a second one`, async (t) => {
    t.mock.method(console, 'error', () => {});
    api(writesGet(lost));
    const { attempt } = source('lib/content-attempt.ts');
    const result = await attempt(create, true);
    assert.equal(result.ok, false);
    assert.equal(said(result), ['menu', 'invitation'].includes(name) ? 'error.notKnown' : 'cms.create.notKnown');
    assert.equal(writes().length, 1, writes().join());
  });

  test(`${name}: nor is a refusal that asks to come back`, async (t) => {
    t.mock.method(console, 'error', () => {});
    for (const status of [429, 503]) {
      api(writesGet(again(status)));
      assert.equal((await create()).ok, false);
      assert.equal(writes().length, 1, `${status}: ${writes().join()}`);
    }
  });
}

test('a server that was never reached did nothing, and that is known', async (t) => {
  t.mock.method(console, 'error', () => {});
  api(writesGet(never));
  assert.equal(said(await creates.invitation()), 'error.unreachable');
});

test('what the browser itself lost is told the same way', async () => {
  const { attempt } = source('lib/content-attempt.ts');
  const cut = async () => { throw new TypeError('Failed to fetch'); };
  assert.equal((await attempt(cut, true)).reason, 'cms.create.notKnown');
  assert.equal((await attempt(cut)).reason, 'cms.save.unreachable');
  // The post is there and only its listing is not: nothing is unknown about the post.
  const half = async () => ({ ok: false, reason: 'cms.save.unreachable', data: { id: 'p1' } });
  assert.equal((await attempt(half, true)).reason, 'cms.save.unreachable');
});
