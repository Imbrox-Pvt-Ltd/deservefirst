/**
 * apps/api · tests/page-burst.e2e.test.mjs
 * Many readers on many different pages, in the moment after a save.
 *
 * Every save empties the store's kept pages, so a post that is mailed to a list
 * and then corrected is an ordinary way to meet this. They were refused by their
 * number, though all of them together took less than half a second.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { dropWorktreeDatabase } from './stack.mjs';

const SUFFIX = '_burst';
const READERS = 45;
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let admin;
let pages;

before(async () => {
  if (skip) return;
  // Two threads, one for each store at most: the smallest there is. And two
  // connections in each pool, so pages holding one while they wait would stop
  // the store beside them.
  api = await startOwnApi(SUFFIX, { DF_RENDER_THREADS: '2', DF_TEST_DB_CONNECTIONS: '2', TRUSTED_PROXIES: '127.0.0.1' });
  ask = askerOf(api);
  ({ admin } = await merchantOf(ask, { storeId: 'seed-store-us' }));
  const { data: blog } = await admin('POST', '/content/blogs', { title: 'Burst', handle: 'burst' });
  pages = [];
  for (let index = 0; index < READERS; index++) {
    const { status, data, text } = await admin('POST', '/content/blog_posts', {
      title: `Burst ${index}`, blogId: blog.id, body: '<p>Hello.</p>', status: 'published',
    });
    assert.ok(status < 300, text);
    pages.push(data);
  }
});
after(async () => {
  await api?.stop();
  if (!skip) await dropWorktreeDatabase(SUFFIX);
});

const save = async () => {
  const { id } = pages[0];
  const { data } = await admin('GET', `/content/blog_posts/${id}`);
  const { status, text } = await admin('PATCH', `/content/blog_posts/${id}`, { version: data.version, title: `${data.title}!` });
  assert.ok(status < 300, text);
};
let visitors = 0;
/** Somebody else each time: one address alone is soon refused for asking too often. */
const comeFor = (path, answered) =>
  http
    .get(
      {
        host: '127.0.0.1', port: api.port, path, agent: false,
        headers: { host: 'acme-us.localhost', 'x-forwarded-for': `10.1.${visitors >> 8}.${visitors++ & 255}` },
      },
      answered,
    )
    .on('error', () => answered({ statusCode: 'gone', resume() {} }));
const count = (answers) => answers.reduce((sum, { status }) => ({ ...sum, [status]: (sum[status] ?? 0) + 1 }), {});

test('every reader gets the page, and the shop beside it is not slowed', { skip }, async () => {
  for (let round = 0; round < 2; round++) {
    await save();
    const crowd = Promise.all(pages.map(({ handle }) => ask('acme-us.localhost', `/blogs/burst/${handle}`)));
    const started = performance.now();
    assert.equal((await ask('acme-in.localhost', `/?fresh=${round}`)).status, 200);
    assert.ok(performance.now() - started < 2_000, `the other store waited ${Math.round(performance.now() - started)} ms`);
    assert.deepEqual(count(await crowd), { 200: READERS });
  }
});

test('a crowd that leaves is not waited for', { skip }, async () => {
  await save();
  const crowd = Array.from({ length: 300 }, (_, index) => comeFor(`/search?q=left${index}`, (answer) => answer.resume()));
  await new Promise((done) => setTimeout(done, 150));
  for (const request of crowd) request.destroy();
  const started = performance.now();
  assert.equal((await ask('acme-us.localhost', `/blogs/burst/${pages[1].handle}`)).status, 200);
  assert.ok(performance.now() - started < 1_000, `waited ${Math.round(performance.now() - started)} ms behind people who had left`);
});

test('and so does every search', { skip }, async () => {
  const searches = Array.from({ length: 40 }, (_, index) =>
    new Promise((done) => comeFor(`/search?q=burst${index}`, (answer) => { answer.resume(); done({ status: answer.statusCode }); })));
  assert.deepEqual(count(await Promise.all(searches)), { 200: 40 });
});
