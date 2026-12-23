/**
 * Storefront · tests/feeds-seo.test.mjs
 * The feed, the head tags a theme left out, and the rules a rename writes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { dataForSurface } from '../../../dist/storefront/application/surface-data.js';

import {
  entityTagOf,
  isNotModified,
  isReservedPath,
  postMoves,
  renameNotice,
  renderAtomFeed,
  withHeadFallbacks,
} from '../../../dist/storefront/domain/index.js';
import {
  PreferencesService,
  RedirectService,
} from '../../../dist/storefront/application/index.js';

import { SqlStorefrontData } from '../../../dist/storefront/infrastructure/sql-storefront-data.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { storefrontContext, withRequestContext } from '../../../dist/core/tenant-context/index.js';
import { guardedRecorder } from './support/guarded-recorder.mjs';

test('the next post is the older one and the previous is the newer', async () => {
  const { executor } = guardedRecorder(() =>
    ['newest', 'middle', 'oldest'].map((id) => ({ id, handle: id, title: id, blog_id: 'b' })),
  );
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const { previous, next } = await withRequestContext(storefrontContext('store_1'), () =>
    data.adjacentArticles('b', 'middle'),
  );
  assert.equal(next.id, 'oldest');
  assert.equal(previous.id, 'newest');
});

const FEED = {
  id: 'https://shop.test/blogs/b1',
  title: 'News & <views>',
  locale: 'en-US',
  selfUrl: 'https://shop.test/blogs/news.atom',
  pageUrl: 'https://shop.test/blogs/news',
  shopName: 'Shop',
  updatedAt: '2026-01-01T00:00:00Z',
  entries: [
    {
      id: 'https://shop.test/blogs/b1/p1',
      url: 'https://shop.test/blogs/news/hostile',
      title: '</title><script>alert(1)</script> ]]> "q" & \u0001é',
      author: null,
      summary: null,
      content: '<p>a ]]> b &amp; c</p><img src="/files/a.png">',
      tags: ['Q&A'],
      publishedAt: '2026-01-02T00:00:00Z',
      updatedAt: '2026-01-03T00:00:00Z',
    },
  ],
};

test('a hostile title and body cannot break out of the feed', () => {
  const xml = renderAtomFeed(FEED);
  assert.ok(!xml.includes('<script'), 'no markup survives unescaped');
  assert.ok(!xml.includes('<![CDATA['), 'so ]]> has nothing to close');
  assert.ok(!xml.includes('\u0001'), 'a character XML forbids is dropped');
  assert.match(xml, /https:\/\/shop\.test\/files\/a\.png/, 'a picture is absolute');
});

test('a feed is unchanged only when its validator says so', () => {
  const current = { etag: entityTagOf('body'), lastModified: new Date('2026-01-03T00:00:00Z') };
  assert.ok(isNotModified({ ifNoneMatch: current.etag }, current));
  assert.ok(!isNotModified({ ifNoneMatch: '"other"' }, current));
  // The tag decides when both are sent: a date has one-second resolution.
  assert.ok(
    !isNotModified(
      { ifNoneMatch: '"other"', ifModifiedSince: current.lastModified.toUTCString() },
      current,
    ),
  );
});

const FACTS = {
  title: 'A "post"',
  description: 'Ours',
  canonical: 'https://shop.test/blogs/news/a',
  shopName: 'Shop',
  image: null,
  openGraphType: 'article',
  publishedAt: null,
  updatedAt: null,
  noIndex: false,
  noFollow: false,
  feed: { title: 'News', href: 'https://shop.test/blogs/news.atom' },
  structuredData: [{ '@type': 'BlogPosting', headline: '</script><script>x' }],
};

test('a tag the theme printed is never printed twice', () => {
  const html = withHeadFallbacks(
    '<html><head><meta name="description" content="Theirs"><link rel="canonical" href="https://shop.test/x"></head><body></body></html>',
    FACTS,
  );
  assert.equal(html.match(/name="description"/g).length, 1);
  assert.equal(html.match(/rel="canonical"/g).length, 1);
  assert.match(html, /application\/atom\+xml/);
  assert.ok(!html.includes('</script><script>x'), 'structured data cannot close its own tag');
});

const named = (handle, translated = {}) => ({ handle, translated });

test('moving a post between blogs moves its address in every language that has one', () => {
  assert.deepEqual(
    postMoves(
      { blog: named('news', { 'fr-CA': 'nouvelles' }), post: named('a') },
      { blog: named('guides'), post: named('a') },
      ['fr-CA'],
    ),
    [
      { from: '/blogs/news/a', to: '/blogs/guides/a' },
      { from: '/fr-ca/blogs/nouvelles/a', to: '/fr-ca/blogs/guides/a' },
    ],
  );
});

test('an event that moved nothing, or lost a handle, says nothing', () => {
  assert.equal(renameNotice({ handle: 'a', previousHandle: 'a', blogId: 'b', previousBlogId: 'b' }), null);
  assert.equal(renameNotice({ previousHandle: 'a' }), null);
  assert.equal(renameNotice(null), null);
});

test('the choice on the event is read, and its absence is not an answer', () => {
  const rename = { handle: 'b', previousHandle: 'a' };
  assert.equal(renameNotice(rename).createRedirect, null);
  assert.equal(renameNotice({ ...rename, createRedirect: false }).createRedirect, false);
  assert.equal(renameNotice(rename).createPostRedirects, false);
});

function table(rows) {
  return {
    list: async () => rows,
    findByPath: async (path) => rows.find((row) => row.from === path) ?? null,
    findById: async (id) => rows.find((row) => row.id === id) ?? null,
    create: async (from, to) => ({ id: 'new', from, to }),
    update: async (id, from, to) => ({ id, from, to }),
  };
}
const reason = (key) => (error) => error.reason === key;

test('a rule that would close a circle is refused, however long the way round', async () => {
  const service = new RedirectService(
    table([
      { id: '1', from: '/b', to: '/c' },
      { id: '2', from: '/c', to: '/a' },
    ]),
  );
  await assert.rejects(service.create({ from: '/a', to: '/b' }), reason('redirect.rule.circle'));
  await service.create({ from: '/x', to: '/b' });
});

test('a second tab cannot overwrite the first one’s edit', async () => {
  const service = new RedirectService(table([{ id: '1', from: '/a', to: '/new' }]));
  const input = { from: '/a', to: '/mine' };
  await assert.rejects(
    service.update('1', input, { from: '/a', to: '/old' }),
    reason('redirect.rule.changed'),
  );
  assert.equal((await service.update('1', input, { from: '/a', to: '/new' })).to, '/mine');
});

test('no target is in disguise, and no rule takes an address the platform keeps', async () => {
  const service = new RedirectService(table([]));
  for (const to of ['https://a.test@evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)']) {
    await assert.rejects(service.create({ from: '/a', to }), undefined, to);
  }
  await assert.rejects(service.create({ from: '/cart/x', to: '/' }), reason('redirect.rule.reserved'));
  assert.ok(isReservedPath('/products') && !isReservedPath('/products/old'));
  assert.ok(!isReservedPath('/shopping'), 'a prefix is a whole segment');
});

test('preferences are all checked before any is written', async () => {
  const written = [];
  const service = new PreferencesService({
    read: async () => null,
    write: async (next) => written.push(next) > 0,
    file: async (id) => (id === 'svg' ? { url: 'https://x/a.svg', mimeType: 'image/svg+xml' } : null),
    changed: async () => {},
  });
  await assert.rejects(
    service.save({ homeTitle: 'Fine', socialImageFileId: 'elsewhere' }),
    reason('preferences.error.imageMissing'),
  );
  await assert.rejects(
    service.save({ homeTitle: 'Fine', socialImageFileId: 'svg' }),
    reason('preferences.error.imageNotImage'),
  );
  assert.deepEqual(written, []);
});

test('preferences saved from an old page are refused, and so is a lost race', async () => {
  const stored = { homeTitle: 'Theirs', homeDescription: null, socialImageFileId: null, version: 3 };
  const service = (won) =>
    new PreferencesService({
      read: async () => stored,
      write: async () => won,
      file: async () => null,
      changed: async () => {},
    });
  const changed = reason('preferences.error.changed');
  await assert.rejects(service(true).save({ homeTitle: 'Mine', expectedVersion: 2 }), changed);
  await assert.rejects(service(false).save({ homeTitle: 'Mine', expectedVersion: 3 }), changed);
});

test('a store without a catalogue still pages its sitemap and serves its feed', async () => {
  const asked = [];
  const source = {
    sitemapEntries: async (...args) => (asked.push(args), []),
    sitemapSummary: async (kind) => ({ pages: 3, lastmod: kind }),
    feedArticles: async () => ['post'],
  };
  const on = { catalog: true, content: true, cart: true, checkout: true, accounts: true, giftCards: true };

  const shopless = dataForSurface(source, { ...on, catalog: false });
  await shopless.sitemapEntries('article', 2, 'journal.example');
  await shopless.sitemapEntries('product', 1, 'journal.example');
  assert.deepEqual(asked, [['article', 2, 'journal.example']]);
  assert.deepEqual(await shopless.sitemapSummary('article'), { pages: 3, lastmod: 'article' });
  assert.deepEqual(await shopless.sitemapSummary('product'), { pages: 0, lastmod: null });
  assert.deepEqual(await shopless.feedArticles('b', 5), ['post']);

  assert.deepEqual(await dataForSurface(source, { ...on, content: false }).feedArticles('b', 5), []);
  // A draft's signed link outlives the module it was made in.
  const drafts = { ...source, savedContent: async () => ({ kind: 'page' }) };
  assert.equal(await dataForSurface(drafts, { ...on, content: false }).savedContent('page', 'g1'), null);
});

test('a video in a feed has whole addresses and a link for readers without a player', () => {
  const player = '<video src="/files/s1/files/a.mp4" poster="/files/s1/files/c.jpg" title="Tour" controls=""></video>';
  const xml = renderAtomFeed({ ...FEED, entries: [{ ...FEED.entries[0], content: `<p>${player}</p>` }] });
  const origin = new URL(FEED.pageUrl).origin;
  assert.ok(xml.includes(`src=&quot;${origin}/files/s1/files/a.mp4&quot; poster=&quot;${origin}/files/s1/files/c.jpg&quot;`), xml);
  assert.ok(xml.includes(`&lt;a href=&quot;${origin}/files/s1/files/a.mp4&quot;&gt;Tour&lt;/a&gt;&lt;/video&gt;`), xml);
});

test('a blog’s tags are the store’s own, on the tag rows as well as on the posts', async () => {
  const { executor, seen } = guardedRecorder([{ tag: 'summer' }]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  assert.deepEqual(await withRequestContext(storefrontContext('store_1'), () => data.tagsOfBlog('b')), ['summer']);
  assert.match(seen[0].sql, /`t`\.`store_id` = \?/);
  assert.match(seen[0].sql, /`a`\.`store_id` = \?/);
});
