/**
 * Storefront · tests/store-time.test.mjs
 * Every time a theme prints is the store's, wherever the server stands.
 *
 * Pages are asked for over the real handler, by stores in different zones. The
 * whole file runs again in servers set to three zones, since a server's own is
 * what used to show through.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

/** Half past midnight in Paris, in summer and in winter: the day before in UTC. */
const SUMMER = '2026-06-30T22:30:00.000Z';
const WINTER = '2026-12-31T23:30:00.000Z';
const DAY = "%Y-%m-%d %H:%M";

const show = (name) => `{{ ${name} | date: '${DAY}' }}`;
const theme = new InMemoryThemeSource({
  'layout/theme.liquid': '<html><head>{{ content_for_header }}</head><body>{{ content_for_layout }}</body></html>',
  'templates/article.liquid':
    `published ${show('article.published_at')}; created ${show('article.created_at')}; updated ${show('article.updated_at')}; `
    + `{% for c in article.comments %}comment ${show('c.created_at')}{% endfor %}; raw {{ article.published_at }}; `
    + `tag {{ article.published_at | time_tag: '${DAY} %z' }};`,
  'templates/page.liquid': `published ${show('page.published_at')}; updated ${show('page.updated_at')};`,
});

const post = { id: 'a', blogId: 'b', handle: 'p', title: 'P', body: '<p>x</p>', publishedAt: SUMMER, createdAt: WINTER, updatedAt: SUMMER };
const blog = { id: 'b', handle: 'news', title: 'News', commentPolicy: 'open' };
function site(timeZone) {
  const store = {
    storeId: `store_${timeZone}`, theme, themeVersion: 'v_1',
    comments: {
      policyOf: async () => 'open', publishedCounts: async () => new Map([['a', 1]]),
      published: async () => [{ id: 'c', author: 'A', content: 'x', status: 'published', createdAt: SUMMER }],
    },
    data: {
      shop: async () => ({ id: 's', name: 'S', handle: 's', domain: 'shop.test', currency: 'USD', timeZone }),
      settings: async () => ({}), redirects: async () => [], policies: async () => ({}),
      productCount: async () => 0, collectionCount: async () => 0,
      blogByHandle: async () => blog, blogOfArticle: async () => blog, articleByHandle: async () => post,
      articlesOfBlog: () => [post], articleCountOfBlog: () => 1, adjacentArticles: async () => ({ previous: null, next: null }),
      tagsOfBlog: () => [],
      pageByHandle: async (handle) => ({ id: handle, handle, title: 'About', body: '', publishedAt: SUMMER, updatedAt: WINTER }),
    },
  };
  const handler = new StorefrontHandler({ resolve: async () => store });
  return async (path) => String((await handler.handle({ host: 'shop.test', path, query: '', method: 'GET' })).body);
}

test('a post published at half past midnight in Paris shows that day', async () => {
  const body = await site('Europe/Paris')('/blogs/news/p');
  assert.match(body, /published 2026-07-01 00:30;/);
  assert.match(body, /created 2027-01-01 00:30;/);
  assert.match(body, /updated 2026-07-01 00:30;/);
  assert.match(body, /raw 2026-07-01T00:30:00\+02:00;/);
  assert.match(body, />2026-07-01 00:30 \+0200<\/time>/);
});

test('a comment and a page are dated the same way', async () => {
  const get = site('Europe/Paris');
  assert.match(await get('/blogs/news/p'), /comment 2026-07-01 00:30/);
  assert.match(await get('/pages/about'), /published 2026-07-01 00:30; updated 2027-01-01 00:30;/);
});

test('a store that chose no zone is on UTC', async () => {
  for (const zone of [undefined, null, '', 'UTC', 'Not/AZone']) {
    assert.match(await site(zone)('/blogs/news/p'), /published 2026-06-30 22:30;.*raw 2026-06-30T22:30:00\.000Z;/, String(zone));
  }
});

test('what machines read names the same moment', async () => {
  const body = await site('America/New_York')('/blogs/news/p');
  const datetime = /<time datetime="([^"]+)"/.exec(body)[1];
  assert.equal(Date.parse(datetime), Date.parse(SUMMER));
  for (const [, published] of body.matchAll(/"datePublished":\s*"([^"]+)"/g)) assert.equal(Date.parse(published), Date.parse(SUMMER));
  assert.match(body, /published 2026-06-30 18:30;/);
});

const print = (template, timeZone, scope = {}) => createThemeEngine(defaultContext({ timeZone })).render(template, scope);

test('a day without a time is the same day everywhere', async () => {
  for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) {
    for (const day of ['2026-07-01', 'July 1, 2026', '2026-07-01 00:00']) {
      assert.equal(await print("{{ day | date: '%Y-%m-%d' }}", zone, { day }), '2026-07-01', `${zone} ${day}`);
    }
  }
});

test('a time that says its zone is printed as written, and one that does not is not moved', async () => {
  assert.equal(await print(`{{ '2026-07-01T23:30:00-04:00' | date: '${DAY}' }}`, 'Asia/Tokyo'), '2026-07-01 23:30');
  assert.equal(await print(`{{ '2026-07-01 23:30' | date: '${DAY}' }}`, 'Asia/Tokyo'), '2026-07-01 23:30');
  assert.equal(await print("{{ 'soon' | date: '%Y' }}{{ nil | date: '%Y' }}", 'Asia/Tokyo'), 'soon');
});

test('a timestamp and the present moment are on the store’s clock, in summer and in winter', async () => {
  const at = (iso) => Date.parse(iso) / 1000;
  for (const value of [at(SUMMER), String(at(SUMMER))]) {
    assert.equal(await print(`{{ v | date: '${DAY}' }}`, 'Europe/Paris', { v: value }), '2026-07-01 00:30');
  }
  assert.equal(await print(`{{ v | date: '${DAY} %z' }}`, 'Europe/Paris', { v: at(WINTER) }), '2027-01-01 00:30 +0100');
  assert.equal(await print(`{{ v | date: '%s' }}`, 'Europe/Paris', { v: at(WINTER) }), String(at(WINTER)));
  // The two are a day apart whatever the hour is.
  const days = await Promise.all(['Pacific/Kiritimati', 'Pacific/Pago_Pago'].map((zone) => print("{{ 'now' | date: '%Y-%m-%d' }}{{ 'today' | date: ' %z' }}", zone)));
  assert.match(days[0], / \+1400$/);
  assert.match(days[1], / -1100$/);
  assert.notEqual(days[0].slice(0, 10), days[1].slice(0, 10));
});

test('stores in different zones, drawn at the same time by one engine, keep their own', async () => {
  const [paris, tokyo] = [site('Europe/Paris'), site('Asia/Tokyo')];
  const bodies = await Promise.all(Array.from({ length: 20 }, (_, at) => (at % 2 ? tokyo : paris)('/blogs/news/p')));
  bodies.forEach((body, at) => assert.match(body, at % 2 ? /published 2026-07-01 07:30;/ : /published 2026-07-01 00:30;/));

  // One theme source, so one compiled template, and renders that really overlap.
  const source = new InMemoryThemeSource({ 'snippets/clock.liquid': "{{ wait }}{{ 'now' | date: '%z' }}" });
  const zones = ['Europe/Paris', 'Asia/Tokyo', 'UTC', 'Asia/Kolkata'];
  const offsets = await Promise.all(
    [...zones, ...zones].map((timeZone, at) =>
      createThemeEngine(defaultContext({ timeZone }), { source }).renderFile('snippets/clock.liquid', {
        wait: new Promise((done) => setTimeout(() => done(''), 20 - at * 2)),
      })),
  );
  assert.deepEqual(offsets.slice(1, 4), ['+0900', '+0000', '+0530']);
  assert.deepEqual(offsets.slice(5), ['+0900', '+0000', '+0530']);
});

const SERVERS = ['America/New_York', 'Asia/Kolkata', 'UTC'];
test('it does not matter which zone the server is set to', { skip: process.env.STORE_TIME_CHILD === '1' }, () => {
  const { NODE_TEST_CONTEXT: _parent, ...env } = process.env;
  for (const TZ of SERVERS) {
    const { stdout } = spawnSync(process.execPath, ['--test', '--test-reporter=tap', fileURLToPath(import.meta.url)], {
      env: { ...env, TZ, STORE_TIME_CHILD: '1' }, encoding: 'utf8',
    });
    assert.match(stdout, /# pass 8\n# fail 0/, `${TZ}\n${stdout}`);
  }
});
