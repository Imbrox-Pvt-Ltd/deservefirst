/**
 * Web · tests/store-clock.test.mjs
 * An editor that cannot learn the store's time zone does not open on UTC.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { api, asked, refuse, source, tooMany } from './mount.mjs';

const { storeClock } = source('lib/store-clock.ts');
const { withReadRetry } = source('lib/read-retry.ts');
/** An API whose session says this; every other read is an empty answer. */
const signedIn = (answer) => ({ path }) => {
  if (path === '/auth/session') return answer();
  // What staff who only write are told about the store's settings.
  if (path === '/auth/store-profile') throw refuse(403, { code: 'forbidden' });
  return path.endsWith('/detail') ? { id: 'r1' } : [];
};
const inStore = (timeZone) => () => ({
  storeId: 's1',
  permissions: ['content.read', 'content.manage'],
  stores: [{ id: 's2', handle: 'other', timeZone: 'America/New_York' }, { id: 's1', handle: 'shop', timeZone }],
});

test('the time zone is the open store’s, whatever this person may read', async () => {
  api(signedIn(inStore('Asia/Kolkata')));
  assert.equal((await storeClock()).timeZone, 'Asia/Kolkata');
  assert.deepEqual(asked.map(({ path }) => path), ['/auth/session']);
});

test('a time zone nobody could give is an error, never UTC', async () => {
  for (const failure of [tooMany(), refuse(500), new TypeError('fetch failed')]) {
    api(signedIn(() => { throw failure; }));
    await assert.rejects(storeClock());
  }
  api(signedIn(inStore(undefined)));
  await assert.rejects(storeClock());
});

test('the post and page routes show the error in place of an editor', async () => {
  const { BlogPostEditor } = source('components/BlogPostEditor.tsx');
  const { PageEditor } = source('components/PageEditor.tsx');
  const { ErrorState } = source('components/ErrorState.tsx');
  const params = Promise.resolve({ handle: 'shop', id: 'r1' });
  for (const [route, editor] of [
    ['app/store/[handle]/content/articles/[id]/page.tsx', BlogPostEditor],
    ['app/store/[handle]/pages/[id]/page.tsx', PageEditor],
  ]) {
    const draw = source(route).default;
    api(signedIn(inStore('Asia/Kolkata')));
    assert.equal((await draw({ params })).props.screen.type, editor);
    api(signedIn(() => { throw tooMany(); }));
    const drawn = await draw({ params });
    assert.equal(drawn.props.screen, undefined);
    assert.equal(drawn.props.instead.type, ErrorState);
    assert.equal(drawn.props.instead.props.message, 'error.rateLimited');
  }
  // The other parts of the last page have still to hear their own refusal.
  await new Promise((resolve) => setTimeout(resolve, 100));
});

test('a read is tried once more after the pause the API asked for', async () => {
  let refusals = 1;
  api(() => {
    if (refusals-- > 0) throw tooMany('0');
    return { timeZone: 'Asia/Kolkata' };
  });
  const { apiFetch } = source('lib/api.ts');
  assert.equal((await apiFetch('/auth/store-profile')).data.timeZone, 'Asia/Kolkata');
  assert.equal(asked.length, 2);
});

test('once only, not for a long wait, not without being told when, and never a write', async () => {
  const tries = async (method, status, retryAfter) => {
    let count = 0;
    const waits = [];
    const send = async (signal) => {
      count += 1;
      // While a page is drawn, React would answer an identical GET from memory.
      assert.equal(signal instanceof AbortSignal, count > 1);
      return new Response(null, { status, headers: retryAfter ? { 'retry-after': retryAfter } : {} });
    };
    await withReadRetry(method, send, async (ms) => void waits.push(ms));
    return [count, ...waits];
  };
  assert.deepEqual(await tries(undefined, 429, '1'), [2, 1000]);
  assert.deepEqual(await tries('GET', 503, '2'), [2, 2000]);
  assert.deepEqual(await tries('GET', 429, '60'), [1]);
  assert.deepEqual(await tries('GET', 429, undefined), [1]);
  assert.deepEqual(await tries('GET', 500, '1'), [1]);
  assert.deepEqual(await tries('PATCH', 429, '1'), [1]);
  assert.deepEqual(await tries('POST', 503, '1'), [1]);
});

test('a new post is offered the store’s first blog, as the API would choose', async () => {
  const { BlogPostEditor } = source('components/BlogPostEditor.tsx');
  const { all, element, mount } = await import('./mount.mjs');
  const { allBlogs } = source('lib/content-admin-read.ts');
  const blogs = [{ id: 'b1', title: 'News' }, { id: 'b2', title: 'Notes' }];
  api(({ path }) => (/order=createdAt(\+|%20)asc/.test(path) ? blogs : [...blogs].reverse()));
  const leave = await mount(element(BlogPostEditor, {
    handle: 'shop', post: null, seo: null, blogs: await allBlogs(), authors: [], tags: [], templates: [], revisions: [],
    clock: { timeZone: 'UTC', locale: 'en' }, rights: { manage: true, publish: true },
  }));
  assert.equal(all('Select', (props) => props.label === 'cms.blog.label')[0].value, 'b1');
  await leave();
});
