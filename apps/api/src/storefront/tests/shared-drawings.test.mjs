/**
 * Storefront · tests/shared-drawings.test.mjs
 * A crowd at one cold page has it drawn once, and nobody gets less for it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const theme = new InMemoryThemeSource({
  'layout/theme.liquid': '<html><head>{{ content_for_header }}</head><body>{{ content_for_layout }}</body></html>',
  'templates/index.json': JSON.stringify({ sections: { a: { type: 'a' } }, order: ['a'] }),
  'sections/a.liquid': '<p>{{ shop.name }}</p>',
});
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const times = (count, make) => Array.from({ length: count }, (_, index) => make(index));

/** Two stores, and a drawing that takes long enough for a crowd to gather. */
function site({ ends = async (drawing) => drawing } = {}) {
  const names = { 'one.test': 'first', 'two.test': 'other' };
  const state = { closed: false, drawn: 0 };
  const resolve = async (host) => ({
    storeId: host, theme, closed: state.closed,
    data: {
      shop: async () => ({ id: host, name: names[host], handle: 's', domain: host, currency: 'USD' }),
      settings: async () => ({}),
      image: () => null,
      redirects: async () => [],
      sitemapEntries: async () => [],
      draftRequest: async () => ({ items: [], currency: 'USD' }),
    },
  });
  const cache = new MemoryPageCache();
  const handler = new StorefrontHandler({ resolve }, { pageCache: cache, csp: { enabled: true, enforce: true } });
  const serve = handler.serve.bind(handler);
  handler.serve = async (store, input) => {
    const nth = (state.drawn += 1);
    // The text is read first, so a save meanwhile leaves this one out of date.
    const drawing = await serve(store, input);
    await wait(30);
    if (input.gone?.aborted) return { status: 503, headers: {}, body: '', cacheKey: null };
    return ends(drawing, nth);
  };
  const ask = (more = {}) =>
    handler.handle({ method: 'GET', host: 'one.test', path: '/', query: '', ...more });
  const save = async (name) => { names['one.test'] = name; await cache.invalidateStore('one.test'); };
  return { ask, save, state, left: () => handler.drawings.size };
}
const text = ({ body }) => /<p>(.*?)<\/p>/.exec(String(body))?.[1];

test('two hundred readers of a cold page are one drawing, and each has a nonce of their own', async () => {
  const { ask, state, left } = site();
  const answers = await Promise.all(times(200, (index) => ask({ method: index % 4 === 1 ? 'HEAD' : 'GET' })));
  assert.equal(state.drawn, 1);
  assert.ok(answers.every((answer) => answer.status === 200 && text(answer) === 'first'));
  assert.equal(new Set(answers.map(({ nonce }) => nonce)).size, 200);
  for (const { nonce, headers } of answers) {
    assert.ok(headers['content-security-policy'].includes(`'nonce-${nonce}'`));
  }
  assert.equal(left(), 0);
});

test('whoever asks after a save, or after the store closed, never gets the drawing begun before', async () => {
  const { ask, save, state, left } = site();
  const early = times(100, () => ask());
  await wait(10);
  await save('second');
  const late = await Promise.all(times(100, () => ask()));
  assert.deepEqual([...new Set(late.map(text))], ['second']);
  assert.ok((await Promise.all(early)).every(({ status }) => status === 200));
  assert.equal(state.drawn, 2);

  await save('third');
  const inside = times(100, () => ask());
  await wait(10);
  state.closed = true;
  const outside = await Promise.all(times(100, () => ask()));
  assert.ok(outside.every((answer) => text(answer) !== 'third'));
  await Promise.all(inside);
  assert.equal(left(), 0);
});

for (const leaving of [1, 5, 199]) {
  test(`the first ${leaving} leave, and the others get the page`, async () => {
    const { ask, state, left } = site();
    const gone = times(leaving, () => new AbortController());
    const all = times(200, (index) => ask({ gone: (gone[index] ?? new AbortController()).signal }));
    await wait(10);
    for (const one of gone) one.abort();
    const stayed = (await Promise.all(all)).slice(leaving);
    assert.ok(stayed.every((answer) => answer.status === 200 && text(answer) === 'first'));
    assert.equal(state.drawn, 1);
    assert.equal(left(), 0);
  });
}

test('when everybody has left the drawing stops, and the next reader starts a new one', async () => {
  const { ask, state, left } = site();
  const gone = new AbortController();
  const crowd = times(50, () => ask({ gone: gone.signal }));
  await wait(10);
  gone.abort();
  assert.equal(left(), 0);
  assert.equal(text(await ask()), 'first');
  assert.ok((await Promise.all(crowd)).every(({ status }) => status === 503));
  assert.equal(state.drawn, 2);
});

test('a drawing that fails is one reader’s bad luck, and the others get another', async () => {
  for (const fails of [() => { throw new Error('no page'); }, (drawing) => ({ ...drawing, status: 503, cacheKey: null })]) {
    const { ask, state, left } = site({ ends: async (drawing, nth) => (nth === 1 ? fails(drawing) : drawing) });
    const answers = await Promise.allSettled(times(100, () => ask()));
    const good = answers.filter(({ value }) => value?.status === 200 && text(value) === 'first');
    assert.equal(good.length, 99);
    assert.equal(state.drawn, 2);
    assert.equal(left(), 0);
  }
});

test('a page that may not be kept is drawn for each reader', async () => {
  const { ask, state, left } = site({ ends: async (drawing, nth) => ({ ...drawing, cacheKey: null, body: `<p>${nth}</p>` }) });
  const answers = await Promise.all(times(20, () => ask()));
  assert.equal(new Set(answers.map(text)).size, 20, 'nobody was given somebody else’s');
  assert.equal(state.drawn, 20);
  assert.equal(left(), 0);
});

test('two stores and two addresses at once are not mixed up', async () => {
  const { ask, state } = site();
  const answers = await Promise.all(times(200, (index) =>
    ask({ host: index % 2 ? 'one.test' : 'two.test', query: index % 4 < 2 ? '' : 'page=2' })));
  assert.ok(answers.every((answer, index) => text(answer) === (index % 2 ? 'first' : 'other')));
  assert.equal(state.drawn, 4);
});

test('a cart, a session, the editor and the answer to a form share with nobody', async () => {
  for (const own of [
    { cookies: `__Host-df_request=${'a'.repeat(32)}; df_request=${'a'.repeat(32)}` }, { hasSession: true }, { designMode: true }, { query: 'posted=contact' },
  ]) {
    const { ask, state } = site();
    const readers = times(20, () => ask());
    const theirs = await Promise.all(times(5, () => ask(own)));
    await Promise.all(readers);
    assert.equal(state.drawn, 6, JSON.stringify(own));
    assert.ok(theirs.every(({ headers }) => headers['x-cache'] !== 'hit'));
  }
});
