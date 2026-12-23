/**
 * Web · tests/store-clock.test.mjs
 * An editor that cannot learn the store's time zone does not open on UTC.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { api, asked, refuse, source, tooMany } from './mount.mjs';

const { storeClock } = source('lib/content-admin-read.ts');
const { withReadRetry } = source('lib/read-retry.ts');
const profile = (answer) => ({ path }) => {
  if (path === '/auth/store-profile') return answer();
  if (path === '/auth/session') return { permissions: ['content.manage'] };
  return path.endsWith('/detail') ? { id: 'r1' } : [];
};

test('an unreadable time zone is thrown, whatever made it unreadable', async () => {
  for (const failure of [tooMany(), refuse(500), new TypeError('fetch failed')]) {
    api(profile(() => { throw failure; }));
    await assert.rejects(storeClock());
  }
});

test('UTC only for somebody who may not read the setting', async () => {
  api(profile(() => { throw refuse(403, { code: 'forbidden' }); }));
  assert.equal((await storeClock()).timeZone, 'UTC');
  api(profile(() => ({ timeZone: 'Asia/Kolkata' })));
  assert.equal((await storeClock()).timeZone, 'Asia/Kolkata');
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
    api(profile(() => ({ timeZone: 'Asia/Kolkata' })));
    assert.equal((await draw({ params })).type, editor);
    api(profile(() => { throw tooMany(); }));
    const drawn = await draw({ params });
    assert.equal(drawn.type, ErrorState);
    assert.equal(drawn.props.message, 'error.rateLimited');
  }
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
