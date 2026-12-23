/**
 * apps/api · tests/visitor-pages.e2e.test.mjs
 * What a visitor of a blog meets over HTTP: search in their language, a post at
 * its hour, an address used twice, and addresses that cannot be read.
 *
 * Run `tools/platform-cli/src/seed-blog-store.mjs` against the same database
 * first. SKIPPED unless `API_TEST_URL` and `DF_BLOG_STORE_ORIGIN` both name the
 * stack. It deletes what it makes and puts the store's languages back.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { BLOG_STORE } from '../../../tools/platform-cli/src/seed-blog-store.mjs';
import { apiBaseUrl, skipNote } from './stack.mjs';

const API = apiBaseUrl();
const ORIGIN = String(process.env.DF_BLOG_STORE_ORIGIN ?? '').trim() || null;
const MARK = `q${Date.now().toString(36)}`;

let cookie = null;
let languages = null;
const made = [];

async function api(method, path, body) {
  const response = await fetch(`${API}/2026-01${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await response.json().catch(() => null);
  return { status: response.status, headers: response.headers, data: answer?.data, answer };
}
async function make(path, body) {
  const result = await api('POST', path, body);
  assert.equal(result.status, 201, JSON.stringify(result.answer));
  made.push(`${path}/${result.data.id}`);
  return result.data;
}
const get = async (path, headers = {}) => {
  const response = await fetch(`${ORIGIN}${path}`, { redirect: 'manual', headers });
  return { status: response.status, headers: response.headers, text: await response.text() };
};
/** `fetch` tidies an address before it sends it; this sends it as written. */
const raw = (path, headers = {}) =>
  new Promise((done, failed) => {
    const { hostname, port } = new URL(ORIGIN);
    const asked = request({ host: '127.0.0.1', port, path, headers: { host: `${hostname}:${port}`, ...headers } }, (response) => {
      let text = '';
      response.on('data', (chunk) => (text += chunk));
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, text }));
    });
    asked.on('error', failed);
    asked.end();
  });
const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1].trim();

before(async () => {
  if (!API || !ORIGIN) {
    console.log(skipNote('running stack', 'API_TEST_URL and DF_BLOG_STORE_ORIGIN'));
    return;
  }
  const { email, password, store } = BLOG_STORE;
  const { data: flow } = await api('POST', '/auth/login', { email });
  const signedIn = await api('POST', '/auth/login', { rid: flow.rid, email, password });
  const session = /df_session=([^;]*)/.exec(signedIn.headers.get('set-cookie') ?? '');
  assert.ok(session, `could not sign in as ${email}: is the blog store seeded?`);
  cookie = `df_session=${session[1]}`;
  assert.equal((await api('POST', '/auth/switch-store', { storeId: store })).status, 200);

  const profile = (await api('GET', '/auth/store-profile')).data;
  languages = profile.locales ?? [];
  const both = await api('PATCH', '/auth/store-profile', { locales: [...new Set([...languages, profile.defaultLocale, 'fr-FR'])] });
  assert.equal(both.status, 200, JSON.stringify(both.answer));
});

after(async () => {
  if (!cookie) return;
  for (const path of made.reverse()) await api('DELETE', path);
  if (languages) await api('PATCH', '/auth/store-profile', { locales: languages });
});

describe('what a visitor meets', () => {
  let blog;
  const post = (title, more = {}) =>
    make('/content/blog_posts', { blogId: blog.id, title, body: '<p>Nothing to see.</p>', status: 'published', ...more });

  test('a search in French finds the French title and text, and nothing private', async (t) => {
    if (!cookie) return t.skip();
    blog = (await api('GET', '/content/blogs?limit=50')).data.find((entry) => entry.handle === 'news');
    const word = `tisserand${MARK}`;
    const say = async (row, values) => {
      const saved = await api('PATCH', `/content/blog_posts/${row.id}/translations`, { locale: 'fr-FR', values });
      assert.equal(saved.status, 200, JSON.stringify(saved.answer));
    };
    await say(await post(`Titled ${MARK}`), { title: `Le ${word}` });
    await say(await post(`Written ${MARK}`), { body: `<p>Chez le ${word}, à l’aube.</p>` });
    await say(await post(`Hidden ${MARK}`, { status: 'draft' }), { title: `Caché ${word}` });
    await say(await post(`Later ${MARK}`, { publishedAt: new Date(Date.now() + 86_400_000).toISOString() }), { title: `Plus tard ${word}` });

    const { status, text } = await get(`/fr-fr/search?q=${word}`);
    assert.equal(status, 200);
    assert.match(text, new RegExp(`Le ${word}`), 'by its title');
    assert.match(text, new RegExp(`Written ${MARK}`), 'by its text');
    assert.doesNotMatch(text, new RegExp(`Caché|Hidden ${MARK}|Plus tard|Later ${MARK}`));
    assert.match(titleOf(text), /^Recherche/, 'the tab is French too');
    assert.doesNotMatch((await get(`/search?q=${word}`)).text, new RegExp(`Titled ${MARK}|Written ${MARK}`), 'the English page shows no French');
  });

  test('a scheduled post is on kept pages the moment it is due', async (t) => {
    if (!cookie) return t.skip();
    const due = Date.now() + 5000;
    await post(`Punctual ${MARK}`, { publishedAt: new Date(due).toISOString() });
    const pages = ['/blogs/news', `/search?q=Punctual+${MARK}`];
    // Asked throughout, so every page is kept while the post is still hidden.
    while (Date.now() < due - 500) {
      for (const path of pages) assert.doesNotMatch((await get(path)).text, new RegExp(`<a[^>]*>\\s*Punctual ${MARK}`), path);
      await new Promise((done) => setTimeout(done, 400));
    }
    await new Promise((done) => setTimeout(done, due + 1200 - Date.now()));
    for (const path of pages) assert.match((await get(path)).text, new RegExp(`<a[^>]*>\\s*Punctual ${MARK}`), path);
  });

  test('a deleted page, post or blog gives its address back', async (t) => {
    if (!cookie) return t.skip();
    for (const [path, more] of [['/content/pages', {}], ['/content/blog_posts', { blogId: blog.id }], ['/content/blogs', {}]]) {
      const title = `Twice ${MARK}`;
      const first = await make(path, { title, ...more });
      assert.equal((await api('DELETE', `${path}/${first.id}`)).status, 200, path);
      const second = await make(path, { title, ...more });
      assert.equal(second.handle, first.handle, path);
      assert.equal((await make(path, { title, ...more })).handle, `${first.handle}-2`, `${path}: one that is in use is not taken`);
    }
  });

  test('a page that is not there says so in the tab', async (t) => {
    if (!cookie) return t.skip();
    for (const path of ['/nothing', '/pages/nothing', '/blogs/nothing', '/blogs/news/nothing', '/policies/nothing']) {
      const { status, text } = await get(path);
      assert.equal(status, 404, path);
      assert.match(titleOf(text), /not found|does not exist/i, path);
    }
    assert.match(titleOf((await get('/fr-fr/pages/nothing')).text), /introuvable|n’existe pas/);
  });

  test('a blog nobody described has a description for search engines', async (t) => {
    if (!cookie) return t.skip();
    const described = /<meta name="description" content="([^"]*)"/.exec((await get('/blogs/news')).text)?.[1];
    assert.ok(described?.includes(blog.title), `got ${described}`);
  });

  test('an address that cannot be read gets a page, in the reader’s language', async (t) => {
    if (!cookie) return t.skip();
    for (const [path, status] of [['/%E0%A4%A', 400], ['/blogs/%', 400], [`/${'a'.repeat(9000)}`, 414], [`/${'a'.repeat(20_000)}`, 431]]) {
      const answer = await raw(path, { 'accept-language': 'fr' });
      assert.equal(answer.status, status, path.slice(0, 20));
      assert.match(answer.headers['content-type'], /^text\/html/, path.slice(0, 20));
      assert.match(answer.text, /<h1>/);
    }
    assert.match((await raw('/%E0%A4%A', { 'accept-language': 'fr' })).text, /Cette adresse est incomplète/);
    const own = await raw('/2026-01/%E0%A4%A', { host: new URL(API).host });
    assert.equal(own.status, 400);
    assert.match(own.headers['content-type'], /json/, 'the API still answers a program');
  });
});
