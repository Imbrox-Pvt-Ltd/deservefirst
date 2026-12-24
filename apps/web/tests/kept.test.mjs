/**
 * Web · tests/kept.test.mjs
 * What is remembered about writes and uploads: nobody without a session gets in,
 * nobody pushes out somebody else, and an answer dies with the right to it.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { beforeEach, test } from 'node:test';

import { refuse, source } from './mount.mjs';

const { Kept } = source('lib/kept.ts');
const { once } = source('lib/once.ts');
const { keptFor } = source('lib/kept-for.ts');
const { UploadOutcomes, uploadOutcomes } = source('lib/upload-outcomes.ts');
const { ONCE_HEADER } = source('lib/once-id.ts');
const next = createRequire(import.meta.url)('next/headers');

const LIMITS = { each: 3, eachBytes: 100, all: 10, allBytes: 1000, forMs: 1000 };
const fill = (kept, person, count, more) => {
  for (let i = 0; i < count; i += 1) kept.set(person, `${i}`, `${person}${i}`, more);
};

test('one person has a limit of their own, by number and by size', () => {
  const kept = new Kept(LIMITS);
  kept.set('bob', '0', 'bob0');
  fill(kept, 'ann', 50);
  assert.equal(kept.size, 4);
  assert.equal(kept.get('ann', '49'), 'ann49', 'the newest stays');
  assert.equal(kept.get('ann', '46'), undefined);
  assert.equal(kept.get('bob', '0'), 'bob0');
  fill(kept, 'cat', 3, { bytes: 60 });
  assert.equal(kept.get('cat', '2'), 'cat2');
  assert.equal(kept.get('cat', '1'), undefined, 'two of them are too large together');
});

test('when all of it is full, whoever holds the most loses first', () => {
  const kept = new Kept({ ...LIMITS, each: 8 });
  kept.set('ann', '0', 'ann0');
  for (const person of ['bob', 'cat', 'dan', 'eve']) fill(kept, person, 8);
  assert.equal(kept.size, 10);
  assert.equal(kept.get('ann', '0'), 'ann0', 'her one entry, the oldest of all, is still there');
});

test('what is at work is not dropped, and somebody with too much of it gets no more', () => {
  const kept = new Kept(LIMITS);
  fill(kept, 'ann', 3, { atWork: true });
  assert.equal(kept.set('ann', 'more', 'x', { atWork: true }), false);
  assert.equal(kept.get('ann', '0'), 'ann0');
  assert.equal(kept.set('bob', '0', 'x', { atWork: true }), true);
});

test('it is forgotten after its time', () => {
  let now = 0;
  const kept = new Kept(LIMITS, () => now);
  kept.set('ann', 'a', 1);
  kept.set('ann', 'b', 2, { atWork: true });
  now = 1001;
  assert.equal(kept.get('ann', 'a'), undefined);
  assert.equal(kept.get('ann', 'b'), 2);
});

test('an answer too large to keep is not kept, and the write is still not done again', async () => {
  let done = 0;
  const by = keptFor({ userId: 'big', storeId: 's1', permissions: [] }, 'big', 'shop');
  const write = { by, id: 'l', what: 'x', sizeOf: () => 3 * 1024 * 1024, tooLarge: async () => 'not known' };
  const run = async () => { done += 1; return 'large'; };
  assert.equal(await once(write, run), 'large');
  assert.equal(await once(write, run), 'not known');
  assert.equal(done, 1);
  const uploads = new UploadOutcomes();
  uploads.set(by, 'u', { state: 'answered', answer: 'x'.repeat(300 * 1024), status: 201 });
  assert.deepEqual(uploads.get(by, 'u'), { state: 'notKnown' });
});

// --- through the shipped doors ---------------------------------------------------

/** Sessions the API knows, by their cookie. Anything else is a 401. */
let sessions;
let written;
beforeEach((t) => {
  written = 0;
  sessions = {
    ann: { userId: 'ann', storeId: 's1', permissions: ['a', 'b'], stores: [{ id: 's1', handle: 'shop' }] },
    bob: { userId: 'bob', storeId: 's1', permissions: ['a', 'b'], stores: [{ id: 's1', handle: 'shop' }] },
  };
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const who = sessions[/df_session=(\w+)/.exec(new Headers(init.headers).get('cookie') ?? '')?.[1]];
    const no = (status) => Response.json({ data: null, meta: {}, errors: [{ code: 'x', detail: 'x' }] }, { status });
    if (String(url).endsWith('/auth/session')) return who ? Response.json({ data: who, meta: {}, errors: [] }) : no(401);
    if (!who) return no(401);
    if (!who.permissions.includes('b')) return no(403);
    written += 1;
    return Response.json({ data: { id: `r${written}`, handle: `h${written}` }, meta: {}, errors: [] });
  });
});
const press = async (t, session, id) => {
  t.mock.method(next, 'cookies', async () => ({ get: () => ({ value: session }), set() {}, delete() {} }));
  t.mock.method(next, 'headers', async () => new Headers({ 'x-df-path': '/store/shop/x', [ONCE_HEADER]: id }));
  return source('app/actions/stores.ts').createStore({ name: 'Mine', handle: 'mine' });
};
const size = () => globalThis.dfOnce.size;

test('somebody without a session leaves nothing behind, however often they ask', async (t) => {
  const before = size();
  for (let i = 0; i < 300; i += 1) assert.equal((await press(t, `made-up-${i}`, `n${i}`)).ok, false);
  assert.equal(size(), before);
});

test('a copy gets the first answer; an ended session or a lost right does not', async (t) => {
  const first = await press(t, 'ann', 'one');
  assert.deepEqual(await press(t, 'ann', 'one'), first);
  sessions.ann.permissions = ['a', 'b', 'c'];
  assert.deepEqual(await press(t, 'ann', 'one'), first, 'a right gained changes nothing');
  assert.equal(written, 1);

  sessions.ann.permissions = ['a'];
  assert.equal((await press(t, 'ann', 'one')).ok, false, 'the API said no');
  delete sessions.ann;
  assert.equal((await press(t, 'ann', 'one')).ok, false);
  assert.equal(written, 1);
});

test('nor does another person, another store, or another session of the same person', async (t) => {
  const first = await press(t, 'ann', 'two');
  assert.notDeepEqual(await press(t, 'bob', 'two'), first);
  sessions.elsewhere = sessions.ann;
  assert.notDeepEqual(await press(t, 'elsewhere', 'two'), first);
  sessions.ann = { ...sessions.ann, storeId: 's2' };
  assert.notDeepEqual(await press(t, 'ann', 'two'), first);
});

test('one person with very many writes leaves the others theirs', async (t) => {
  const first = await press(t, 'bob', 'mine');
  for (let i = 0; i < 400; i += 1) await press(t, 'ann', `many${i}`);
  assert.ok(size() <= 220, `${size()} kept`);
  const before = written;
  assert.deepEqual(await press(t, 'bob', 'mine'), first);
  assert.equal(written, before);
});

test('uploads: nothing for a made-up session, and an outcome only for whoever still may have it', async (t) => {
  const { passUpload, uploadOutcome } = source('lib/pass-upload.ts');
  const as = (session) => t.mock.method(next, 'cookies', async () => ({ get: () => ({ value: session }) }));
  const params = { params: Promise.resolve({ handle: 'shop' }) };
  const ask = async () => uploadOutcome(new Request('http://admin.test/uploads/shop?sent=u1'), params);
  const before = uploadOutcomes.size;
  for (let i = 0; i < 100; i += 1) {
    as(`made-up-${i}`);
    const sent = new Request('http://admin.test/uploads/shop', { method: 'POST', headers: { 'x-df-upload': '1', 'x-df-upload-id': `u${i}` } });
    assert.equal((await passUpload(sent, 'shop', 'POST', '/files/uploads')).status, 401);
  }
  assert.equal(uploadOutcomes.size, before);

  as('ann');
  uploadOutcomes.set(keptFor(sessions.ann, 'ann', 'shop'), 'u1', { state: 'answered', answer: 'hers', status: 201 });
  assert.equal((await (await ask()).json()).answer, 'hers');
  sessions.ann.permissions = ['a'];
  assert.deepEqual(await (await ask()).json(), { state: 'notKnown' });
  as('bob');
  assert.deepEqual(await (await ask()).json(), { state: 'notKnown' });
  as('ann');
  delete sessions.ann;
  assert.equal((await ask()).status, 401);
});

test('uploads: a refused file is read all the same, so that the connection can be used again', async () => {
  const { passUpload } = source('lib/pass-upload.ts');
  /** What was read of a file of so many megabytes, by the time nothing more is. */
  const read = async (megabytes) => {
    let taken = 0;
    const body = new ReadableStream({
      pull(to) {
        if (taken === megabytes) return to.close();
        taken += 1;
        to.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    const sent = new Request('http://admin.test/uploads/shop', { method: 'POST', body, duplex: 'half' });
    assert.equal((await passUpload(sent, 'shop', 'POST', '/files/uploads')).status, 403);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return taken;
  };
  assert.equal(await read(3), 3);
  assert.ok((await read(500)) < 40, 'but nobody makes this process read without end');
});
