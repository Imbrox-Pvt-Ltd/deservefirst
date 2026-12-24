/**
 * Web · tests/once.test.mjs
 * The copy a browser sends by itself does not write a second time, and the
 * first answer is given to nobody but the person, in the store, it was for.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { api, asked, refuse, source } from './mount.mjs';

const { once } = source('lib/once.ts');
const { giveActionsAnId, ONCE_HEADER } = source('lib/once-id.ts');
const { keptFor } = source('lib/kept-for.ts');
const next = createRequire(import.meta.url)('next/headers');

const by = (person, store = 'shop') => keptFor({ userId: person, storeId: 's1', permissions: [] }, person, store);
const write = (more) => ({ by: by('ann'), id: 'a', what: 'POST /x {}', sizeOf: () => 10, tooLarge: async () => null, ...more });

test('a copy gets the first answer, also while the first is still at work', async () => {
  let done = 0;
  const run = async () => { await new Promise((resolve) => setTimeout(resolve, 20)); return ++done; };
  assert.deepEqual(await Promise.all([once(write(), run), once(write(), run)]), [1, 1]);
  assert.equal(await once(write(), run), 1);
  assert.equal(await once(write({ id: 'b' }), run), 2, 'pressed again');
  assert.equal(await once(write({ what: 'POST /y {}' }), run), 3, 'another write of the same press');
});

test('the same id from somebody else, or in another store, is never given the answer', async () => {
  let done = 0;
  const run = async () => { done += 1; return `answer ${done}`; };
  assert.equal(await once(write({ id: 'mine' }), run), 'answer 1');
  assert.equal(await once(write({ id: 'mine', by: by('bob') }), run), 'answer 2');
  assert.equal(await once(write({ id: 'mine', by: by('ann', 'other') }), run), 'answer 3');
  assert.equal(await once(write({ id: 'mine', by: null }), run), 'answer 4', 'nobody confirmed');
  assert.equal(await once(write({ id: 'mine', by: null }), run), 'answer 5');
  assert.equal(await once(write({ id: null }), run), 'answer 6', 'no id');
});

test('a write that failed is not done again for a copy', async () => {
  let tries = 0;
  const run = async () => { tries += 1; throw new Error('lost'); };
  await assert.rejects(once(write({ id: 'c' }), run), /lost/);
  await assert.rejects(once(write({ id: 'c' }), run), /lost/);
  assert.equal(tries, 1);
});

test('every action gets an id of its own, and nothing else is touched', async () => {
  const sent = [];
  const page = { fetch: async (input, init) => { sent.push(new Headers(init?.headers).get(ONCE_HEADER)); } };
  giveActionsAnId(page);
  giveActionsAnId(page);
  const action = { method: 'POST', headers: { 'Next-Action': 'x', accept: 'y' }, body: '[]' };
  await page.fetch('/store/shop', action);
  await page.fetch('/store/shop', action);
  assert.ok(sent[0] && sent[1] && sent[0] !== sent[1], sent.join());
  await page.fetch('/other', { method: 'POST', headers: {} });
  await page.fetch('/other');
  await page.fetch('https://elsewhere.test/', { method: 'POST' });
  assert.deepEqual(sent.slice(2), [null, null, null]);
});

/** One request of one browser, as the server sees it. */
function asRequest(t, { session: who, id, path = '/' }) {
  session = SESSIONS[who];
  t.mock.method(next, 'cookies', async () => ({ get: () => ({ value: who }), set() {}, delete() {} }));
  t.mock.method(next, 'headers', async () => new Headers({ 'x-df-path': path, ...(id ? { [ONCE_HEADER]: id } : {}) }));
}
const SESSIONS = Object.fromEntries(['ann', 'bob'].map((userId) => [userId, { userId, storeId: null, permissions: [], stores: [] }]));
let session;
const writes = () => asked.filter(({ method }) => method !== 'GET').length;

const ACTIONS = {
  invitation: () => source('app/actions/staff.ts').inviteStaff('a@example.test', { kind: 'none' }),
  store: () => source('app/actions/stores.ts').createStore({ name: 'Mine', handle: 'mine' }),
  menu: () => source('app/actions/menus.ts').storeMenu('shop', null, { title: 'New', handle: '', items: [] }),
  duplicate: () => source('app/actions/content-admin.ts').duplicatePost('p1'),
};
for (const [name, act] of Object.entries(ACTIONS)) {
  test(`${name}: the browser's copy changes nothing and gets the same answer`, async (t) => {
    let made = 0;
    api(({ method }) => (method === 'GET' ? session : { id: `r${++made}`, handle: `h${made}` }));
    asRequest(t, { session: 'ann', id: `press-${name}` });
    const first = await act();
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.deepEqual(await act(), first);
    assert.equal(writes(), 1);

    asRequest(t, { session: 'ann', id: `again-${name}` });
    await act();
    assert.equal(writes(), 2, 'pressing again is a new one');
    asRequest(t, { session: 'bob', id: `press-${name}` });
    await act();
    assert.equal(writes(), 3, 'the same id from another person is their own write');
  });
}

test('a refusal is repeated to the copy, not asked again', async (t) => {
  api(({ method }) => { if (method !== 'GET') throw refuse(422, { detail: 'No' }); return session; });
  asRequest(t, { session: 'ann', id: 'refused' });
  assert.equal((await ACTIONS.store()).ok, false);
  assert.equal((await ACTIONS.store()).ok, false);
  assert.equal(writes(), 1);
});
