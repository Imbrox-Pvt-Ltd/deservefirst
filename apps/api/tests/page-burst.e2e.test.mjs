/**
 * apps/api · tests/page-burst.e2e.test.mjs
 * Many readers on many different pages, in the moment after a save.
 *
 * Every save empties the store's kept pages, so a post that is mailed to a list
 * and then corrected is an ordinary way to meet this. They were refused by their
 * number, though all of them together took less than half a second. And when they
 * all want the same page, it is drawn once and not once for each.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { dropWorktreeDatabase } from './stack.mjs';

const SUFFIX = '_burst';
const READERS = 45;
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let admin;
let owner;
let pages;

before(async () => {
  if (skip) return;
  // Two threads, one for each store at most: the smallest there is. And two
  // connections in each pool, so pages holding one while they wait would stop
  // the store beside them.
  api = await startOwnApi(SUFFIX, { DF_RENDER_THREADS: '2', DF_TEST_DB_CONNECTIONS: '2', TRUSTED_PROXIES: '127.0.0.1' });
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: 'seed-store-us' });
  ({ admin } = owner);
  // Something in the page that only its own nonce lets run.
  await owner.wear({ 'sections/main-article.liquid': (source) => `{% style %}p { margin: 0; }{% endstyle %}\n${source}` });
  await admin('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'] });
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

/** One reader of an address, with the page as a browser would unpack it. */
const reader = (path, { method = 'GET', encoding, host = 'acme-us.localhost' } = {}) =>
  new Promise((done, failed) => {
    http.request({
      host: '127.0.0.1', port: api.port, path, method, agent: false,
      headers: {
        host, 'x-forwarded-for': `10.2.${visitors >> 8}.${visitors++ & 255}`,
        ...(encoding ? { 'accept-encoding': encoding } : {}),
      },
    }, (answer) => {
      const parts = [];
      answer.on('data', (part) => parts.push(part));
      answer.on('end', () => {
        const sent = Buffer.concat(parts);
        const packed = answer.headers['content-encoding'];
        const body = !sent.length ? '' : packed === 'gzip' ? gunzipSync(sent) : packed === 'br' ? brotliDecompressSync(sent) : sent;
        done({ status: answer.statusCode, headers: answer.headers, body: String(body) });
      });
    }).on('error', failed).end();
  });
const crowdOf = (count, make) => Promise.all(Array.from({ length: count }, (_, index) => make(index)));
const drawn = (answers) => answers.filter(({ headers }) => headers['x-cache'] === 'miss').length;
const nonceOf = ({ headers }) =>
  /'nonce-([^']+)'/.exec(headers['content-security-policy'] ?? headers['content-security-policy-report-only'])?.[1];

test('two hundred readers of one page, in two languages, packed or not, share its drawing', { skip }, async () => {
  const path = `/blogs/burst/${pages[2].handle}`;
  await save();
  const answers = await crowdOf(200, (index) =>
    reader(index % 2 ? path : `/fr-fr${path}`, {
      encoding: ['gzip', 'br', undefined][index % 3], method: index % 10 === 9 ? 'HEAD' : 'GET',
    }));
  assert.deepEqual(count(answers), { 200: 200 });
  assert.ok(drawn(answers) <= 2, `${drawn(answers)} drawings`);
  assert.equal(new Set(answers.map(nonceOf)).size, 200);
  for (const [index, answer] of answers.entries()) {
    if (index % 10 === 9) {
      assert.equal(answer.body, '');
      continue;
    }
    assert.match(answer.body, index % 2 ? /<html[^>]* lang="en/ : /<html[^>]* lang="fr/);
    const inPage = [...answer.body.matchAll(/nonce="([^"]*)"/g)].map(([, own]) => own);
    assert.ok(inPage.length > 0);
    assert.deepEqual([...new Set(inPage)], [nonceOf(answer)]);
  }
});

test('a post corrected or hidden in the middle of its crowd is old for nobody who asks afterwards', { skip }, async () => {
  const { id, handle } = pages[3];
  const path = `/blogs/burst/${handle}`;
  const change = async (what) => {
    const { data } = await admin('GET', `/content/blog_posts/${id}`);
    const { status, text } = await admin('PATCH', `/content/blog_posts/${id}`, { version: data.version, ...what });
    assert.ok(status < 300, text);
  };
  for (let round = 0; round < 3; round++) {
    const before = crowdOf(100, () => reader(path));
    await change({ body: `<p>Edition ${round}.</p>` });
    const later = await crowdOf(100, () => reader(path));
    assert.ok(later.every(({ body }) => body.includes(`Edition ${round}.`)));
    assert.deepEqual(count(await before), { 200: 100 });
  }
  const before = crowdOf(100, () => reader(path));
  await change({ status: 'draft' });
  assert.deepEqual(count(await crowdOf(50, () => reader(path))), { 404: 50 });
  await before;
});

test('a preview beside the crowd stays with whoever holds its link', { skip }, async () => {
  const theme = await owner.install({ 'sections/main-article.liquid': (source) => `<p>Only in the preview.</p>\n${source}` });
  assert.equal(theme.status, 200, theme.text);
  const { data } = await admin('GET', `/storefront/editor/themes/${theme.data.themeId}/preview`);
  const path = `/blogs/burst/${pages[4].handle}`;
  await save();
  const answers = await crowdOf(100, (index) => reader(index % 10 ? path : `${path}${new URL(data.url).search}`));
  for (const [index, { status, body }] of answers.entries()) {
    assert.equal(status, 200);
    assert.equal(body.includes('Only in the preview.'), index % 10 === 0);
  }
});

test('a store closed in the middle of its crowd is closed for whoever asks afterwards', { skip }, async () => {
  const { data: access } = await admin('GET', '/storefront/access');
  const path = `/blogs/burst/${pages[5].handle}`;
  await save();
  const before = crowdOf(100, () => reader(path));
  const closed = await admin('PUT', '/storefront/access', { state: 'private', password: 'gate-1234', expectedVersion: access.version });
  assert.ok(closed.status < 300, closed.text);
  const after = await crowdOf(100, () => reader(path));
  assert.ok(after.every(({ body }) => !body.includes('Hello.')));
  await before;
  const opened = await admin('PUT', '/storefront/access', { state: 'open', expectedVersion: closed.data.version });
  assert.ok(opened.status < 300, opened.text);
});
