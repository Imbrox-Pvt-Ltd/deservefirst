/**
 * Storefront · tests/content-preview.test.mjs
 * A signed link shows one unpublished record, in one store, for one hour.
 *
 * Every refusal is checked against the whole pipeline rather than the token
 * alone: what matters is what a stranger is sent, and with which headers.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import {
  CONTENT_PREVIEW_LIFETIME_MS,
  openContentPreview,
  signContentPreview,
} from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const SECRET = 'a-secret-for-this-test-only';
const section = (type) => JSON.stringify({ sections: { main: { type } }, order: ['main'] });
const theme = new InMemoryThemeSource({
  'layout/theme.liquid': '<html><body>{{ content_for_layout }}</body></html>',
  'templates/page.json': section('page-body'),
  'templates/article.json': section('post-body'),
  'templates/404.json': section('oops'),
  'templates/password.json': section('closed'),
  'sections/page-body.liquid': '<h1>{{ page.title }}</h1>',
  'sections/post-body.liquid': '<h1>{{ article.title }}</h1>',
  'sections/oops.liquid': '<p>Nothing here</p>',
  'sections/closed.liquid': '<p>Opening soon</p>',
});

/** A store whose two pages and one post are drafts: no published reader finds them. */
function store(name, closed = false) {
  const saved = {
    'page:g1': { kind: 'page', path: '/pages/secret', row: { id: 'g1', handle: 'secret', title: 'Draft page' } },
    'page:g2': { kind: 'page', path: '/pages/other', row: { id: 'g2', handle: 'other', title: 'Other draft' } },
    'article:a1': {
      kind: 'article', path: '/blogs/news/soon', blogHandle: 'news',
      row: { id: 'a1', blogId: 'b1', handle: 'soon', title: 'Draft post' },
    },
  };
  return {
    storeId: `store-${name}`, theme, closed,
    data: {
      shop: async () => ({ id: name, name, handle: name, domain: `${name}.test`, currency: 'USD' }),
      settings: async () => ({}),
      pageByHandle: async (handle) => (handle === 'live' ? { id: 'g9', handle, title: 'Live page' } : null),
      blogByHandle: async (handle) => (handle === 'news' ? { id: 'b1', handle, title: 'News' } : null),
      articleByHandle: async () => null,
      savedContent: async (kind, id) => saved[`${kind}:${id}`] ?? null,
      redirects: async () => [],
    },
  };
}

function build() {
  const stores = { 'alpha.test': store('alpha'), 'beta.test': store('beta'), 'closed.test': store('closed', true) };
  const cache = new MemoryPageCache();
  const kept = [];
  const set = cache.set.bind(cache);
  cache.set = async (key, entry) => (kept.push(entry.body), set(key, entry));
  const handler = new StorefrontHandler(
    { resolve: async (host) => stores[host] ?? null },
    { pageCache: cache, openContentPreview: (storeId, token) => openContentPreview(SECRET, storeId, token) },
  );
  const get = (host, path, token) =>
    handler.handle({ host, path, method: 'GET', query: token === undefined ? '' : `content_preview=${encodeURIComponent(token)}` });
  return { get, kept };
}

const link = (storeName, kind, id, now) =>
  signContentPreview(SECRET, { storeId: `store-${storeName}`, kind, id }, now).token;

test('a link shows the draft in the theme; the same address without it is still a 404', async () => {
  const { get, kept } = build();
  for (const [path, kind, id, title] of [
    ['/pages/secret', 'page', 'g1', 'Draft page'],
    ['/blogs/news/soon', 'article', 'a1', 'Draft post'],
  ]) {
    assert.equal((await get('alpha.test', path)).status, 404);
    const shown = await get('alpha.test', path, link('alpha', kind, id));
    assert.equal(shown.status, 200);
    assert.ok(shown.body.includes(`<h1>${title}</h1>`), shown.body);
    assert.equal(shown.headers['cache-control'], 'private, no-store');
    assert.equal(shown.headers['x-robots-tag'], 'noindex, nofollow');
    assert.equal(shown.headers['referrer-policy'], 'no-referrer');
    assert.equal(shown.cacheKey, null);
    // Asked again without the proof, by the next visitor.
    const after = await get('alpha.test', path);
    assert.equal(after.status, 404);
    assert.ok(!after.body.includes(title));
  }
  assert.ok(!kept.some((body) => body.includes('Draft')), 'nothing of a preview is stored');
});

test('expired, altered, or used on another store or item: refused, alike', async () => {
  const { get } = build();
  const good = link('alpha', 'page', 'g1');
  const [kind, id, expires, signature] = good.split('.');
  const later = (parseInt(expires, 36) + 86_400).toString(36);
  const last = signature.at(-1) === '0' ? '1' : '0';

  const refusals = [
    ['alpha.test', '/pages/secret', link('alpha', 'page', 'g1', new Date(Date.now() - CONTENT_PREVIEW_LIFETIME_MS - 1000))],
    ['alpha.test', '/pages/secret', `${kind}.${id}.${later}.${signature}`],
    ['alpha.test', '/pages/secret', good.slice(0, -1) + last],
    ['alpha.test', '/pages/secret', `${kind}.g2.${expires}.${signature}`],
    ['alpha.test', '/pages/secret', `article.${id}.${expires}.${signature}`],
    ['alpha.test', '/pages/secret', `${good}x`],
    ['alpha.test', '/pages/secret', good.slice(0, -10)],
    ['alpha.test', '/pages/secret', ''],
    ['alpha.test', '/pages/secret', 'page'],
    // A real link, on another item, on a live page, and on the home page.
    ['alpha.test', '/pages/other', good],
    ['alpha.test', '/pages/live', good],
    ['alpha.test', '/blogs/news/soon', good],
    ['alpha.test', '/', good],
    ['alpha.test', '/pages/secret', link('alpha', 'page', 'g2')],
    // A real link for a record that has been deleted.
    ['alpha.test', '/pages/secret', link('alpha', 'page', 'gone')],
    // The same record id, in another store.
    ['beta.test', '/pages/secret', good],
  ];
  const answers = new Set();
  for (const [host, path, token] of refusals) {
    const response = await get(host, path, token);
    assert.equal(response.status, 403, `${host}${path} ${token}`);
    assert.ok(!/Draft|Other draft/.test(response.body), token);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers['x-robots-tag'], 'noindex, nofollow');
    answers.add(response.body);
  }
  assert.equal(answers.size, 1, 'a refusal never says which reason it was');
});

test('a site that has not opened yet can still be previewed, by its link only', async () => {
  const { get } = build();
  assert.ok((await get('closed.test', '/pages/secret')).body.includes('Opening soon'));
  const shown = await get('closed.test', '/pages/secret', link('closed', 'page', 'g1'));
  assert.ok(shown.body.includes('Draft page'));
});

test('the theme editor may show a draft with the theme it is editing', async () => {
  const draft = store('alpha');
  const edited = new InMemoryThemeSource({
    'layout/theme.liquid': '<html><body>{{ content_for_layout }}</body></html>',
    'templates/article.json': section('post-body'),
    'templates/404.json': section('oops'),
    'sections/post-body.liquid': '<h2>{{ article.title }}</h2>',
    'sections/oops.liquid': '<p>Nothing here</p>',
  });
  const handler = new StorefrontHandler(
    { resolve: async () => draft },
    {
      openContentPreview: (storeId, token) => openContentPreview(SECRET, storeId, token),
      previewFor: async () => ({ theme: edited, themeId: 't', versionRef: 'v', token: 'p', suffix: null, designMode: true }),
    },
  );
  const get = (token) =>
    handler.handle({
      host: 'alpha.test', path: '/blogs/news/soon', method: 'GET',
      query: `preview=p${token ? `&content_preview=${encodeURIComponent(token)}` : ''}`,
    });
  assert.equal((await get()).status, 404);
  const shown = await get(link('alpha', 'article', 'a1'));
  assert.equal(shown.status, 200);
  assert.match(shown.body, /<h2>Draft post<\/h2>/);
  assert.equal(shown.headers['referrer-policy'], 'no-referrer');
  assert.equal((await get(link('beta', 'article', 'a1'))).status, 404, 'another store’s link opens nothing here');
});
