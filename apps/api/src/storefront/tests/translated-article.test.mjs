/**
 * Storefront · tests/translated-article.test.mjs
 * An article's ADDRESS in another language, and the two handles in it (**B61-004**).
 *
 * The fourth entity to get the §37.6 slice and the first whose address carries
 * a handle that is not its own: `/blogs/{blog}/{post}`.
 *
 * **The dual-handle rule, as Batch 63 left it.** Batch 62 could keep the blog
 * segment on its source handle in every language, because a blog had no
 * translated address; that stopped being true the moment `handle` joined
 * `BLOG_TRANSLATABLE_FIELDS`. Both segments now resolve INDEPENDENTLY, each
 * falling back to its own source handle, so all four combinations are
 * addressable and exactly one of them is canonical per language:
 *
 *   1. post translated, blog not  → `/fr-ca/blogs/news/prendre-soin-du-lin`;
 *   2. blog translated, post not  → `/fr-ca/blogs/nouvelles/caring-for-linen`;
 *   3. both translated            → `/fr-ca/blogs/nouvelles/prendre-soin-du-lin`;
 *   4. neither                    → `/fr-ca/blogs/news/caring-for-linen`.
 *
 * Every non-canonical reading still RESOLVES — links written before either
 * translation point at them — and the handler 301s each onto the canonical
 * one. The fan-out that keeps those old post addresses alive after a blog
 * rename is pinned in the content module's own tests.
 *
 * The other thing pinned here is the visibility rule. An article can be
 * SCHEDULED — published with a future `published_at` — so the translated
 * reader repeats `LIVE_ARTICLE` as well as `status` and both `deleted_at`
 * checks (**B61-002**). That the SQL binds them is asserted in
 * `sitemap-locales.test.mjs`; what is here is the router on top.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { translatedData } from '../../../dist/storefront/application/translated-data.js';
import { alternateLocaleLinks } from '../../../dist/storefront/domain/locale-path.js';

const POST = {
  id: 'bp_1',
  handle: 'caring-for-linen',
  title: 'Caring for linen',
  body: '<p>Wash cool.</p>',
  excerpt: 'Wash cool.',
  blogId: 'blg_1',
  publishedAt: '2026-08-01',
  updatedAt: '2026-08-06',
};

const FRENCH = [
  { ownerId: 'bp_1', field: 'title', locale: 'fr-CA', value: 'Prendre soin du lin', status: 'published', outdated: false },
  { ownerId: 'bp_1', field: 'handle', locale: 'fr-CA', value: 'prendre-soin-du-lin', status: 'published', outdated: false },
];

/**
 * Models both real lookups, `live` included — a double that is easier to
 * satisfy than the query it stands for is a second implementation.
 */
const BLOG = { id: 'blg_1', handle: 'news', title: 'News', commentPolicy: 'moderated' };

/** A blog whose own handle may or may not be translated (**B62-004**). */
const BLOG_FRENCH = [
  { ownerId: 'blg_1', field: 'handle', locale: 'fr-CA', value: 'nouvelles', status: 'published', outdated: false },
];

function reader(records = FRENCH, { live = true, blogRecords = [] } = {}) {
  const asked = [];
  return {
    asked,
    blogByHandle: async (handle) => (handle === BLOG.handle ? { ...BLOG } : null),
    blogByTranslatedHandle: async (handle, locales) => {
      const match = blogRecords.find(
        (record) =>
          record.field === 'handle' &&
          record.value === handle &&
          record.status === 'published' &&
          locales.includes(record.locale),
      );
      return match ? { ...BLOG } : null;
    },
    handlesOfBlog: async () =>
      blogRecords.length > 0 ? { 'fr-CA': 'nouvelles' } : {},
    articleByHandle: async (blogHandle, handle) =>
      blogHandle === 'news' && handle === POST.handle && live ? { ...POST } : null,
    articleByTranslatedHandle: async (blogHandle, handle, locales) => {
      asked.push({ blogHandle, handle, locales: [...locales] });
      if (blogHandle !== 'news' || !live) return null;
      const match = records.find(
        (record) =>
          record.field === 'handle' &&
          record.value === handle &&
          record.status === 'published' &&
          locales.includes(record.locale),
      );
      return match ? { ...POST } : null;
    },
    articlesOfBlog: () => Promise.resolve([{ ...POST }]),
    handlesOfArticle: async () => ({ 'fr-CA': 'prendre-soin-du-lin' }),
    translationsOfProducts: async () => [],
    translationsOfEntity: async (table, ownerIds, locales) => {
      const rows = table === 'blog_posts_translations' ? records : blogRecords;
      return rows.filter(
        (record) => ownerIds.includes(record.ownerId) && locales.includes(record.locale),
      );
    },
  };
}

const french = (data = reader()) => translatedData(data, 'fr-CA', 'en-US');

test('case 1 — the translated POST address resolves under the source blog', async () => {
  /**
   * The decision, as a URL: `/fr-ca/blogs/news/prendre-soin-du-lin`. The blog
   * segment is `news` in both languages.
   */
  const article = await french().articleByHandle('news', 'prendre-soin-du-lin');

  assert.equal(article.id, 'bp_1');
  assert.equal(article.title, 'Prendre soin du lin');
  assert.equal(article.handle, 'prendre-soin-du-lin', 'and it knows its own address');
});

test('cases 2 and 3 — a translated BLOG segment resolves, with either post handle', async () => {
  /**
   * What Batch 63 changed. The blog segment is an address of its own now, so
   * `/fr-ca/blogs/nouvelles/…` resolves — with the post's translated handle
   * (case 3) or its source handle (case 2), because the two segments are
   * independent and each falls back on its own.
   */
  const withBlog = () => french(reader(FRENCH, { blogRecords: BLOG_FRENCH }));

  const both = await withBlog().articleByHandle('nouvelles', 'prendre-soin-du-lin');
  assert.equal(both?.id, 'bp_1', 'both segments translated');

  const blogOnly = await withBlog().articleByHandle('nouvelles', 'caring-for-linen');
  assert.equal(blogOnly?.id, 'bp_1', 'blog translated, post not');
});

test('a blog segment that is neither handle is still a 404', async () => {
  const data = reader(FRENCH, { blogRecords: BLOG_FRENCH });
  assert.equal(await french(data).articleByHandle('inventé', 'prendre-soin-du-lin'), null);
});

test('the post is looked up under the blog’s SOURCE handle, whichever segment was used', async () => {
  /**
   * The blog is resolved first and the post is then found WITHIN it. Asking
   * the post reader with a translated blog segment would find nothing, because
   * `blog_posts` joins `blogs` on the source handle.
   */
  const data = reader(FRENCH, { blogRecords: BLOG_FRENCH });
  await french(data).articleByHandle('nouvelles', 'prendre-soin-du-lin');

  assert.deepEqual(
    data.asked.map((call) => call.blogHandle),
    ['news'],
    'the translated post lookup is asked with the blog’s source handle',
  );
});

test('the SOURCE post address still resolves inside the language', async () => {
  const article = await french().articleByHandle('news', 'caring-for-linen');

  assert.equal(article.id, 'bp_1');
  assert.equal(article.handle, 'prendre-soin-du-lin', 'which is what tells the handler to redirect');
});

test('the source lookup runs first, so an untranslated shop pays nothing', async () => {
  const data = reader();
  await french(data).articleByHandle('news', 'caring-for-linen');

  assert.deepEqual(data.asked, [], 'no translated lookup when the source hits');
});

test('a SCHEDULED post has no address in any language', async () => {
  /**
   * **B61-002**, one entity along and sharper: a post published with a future
   * `published_at` 404s until that moment. A translated address that skipped
   * `LIVE_ARTICLE` would publish an embargoed post early — in French, on a URL
   * the merchant never saw.
   */
  const data = reader(FRENCH, { live: false });
  const scheduled = translatedData(data, 'fr-CA', 'en-US');

  assert.equal(await scheduled.articleByHandle('news', 'prendre-soin-du-lin'), null);
  assert.equal(await scheduled.articleByHandle('news', 'caring-for-linen'), null);
  assert.equal(data.asked.length, 2, 'and the translated door was tried, and also refused');
});

test('a draft TRANSLATION is not an address either', async () => {
  const drafted = [{ ...FRENCH[1], status: 'draft' }];
  const article = await french(reader(drafted)).articleByHandle('news', 'prendre-soin-du-lin');

  assert.equal(article, null, 'the join serves published rows only');
});

test('a handle nobody translated is still a 404', async () => {
  assert.equal(await french().articleByHandle('news', 'inconnu'), null);
});

test('the store’s own language never gets a translated address', async () => {
  const data = reader();
  const article = await translatedData(data, 'en-US', 'en-US').articleByHandle(
    'news',
    'prendre-soin-du-lin',
  );

  assert.equal(article, null);
  assert.deepEqual(data.asked, []);
});

test('the blog index links to each post’s French address', async () => {
  /**
   * `/fr-ca/blogs/news` renders every post as a card. A translated title over
   * an English link is a French page that leaves the language when clicked.
   */
  const [article] = await french().articlesOfBlog('blg_1');

  assert.equal(article.title, 'Prendre soin du lin');
  assert.equal(article.handle, 'prendre-soin-du-lin');
});

test('every language’s alternate moves BOTH segments (B62-004)', () => {
  const store = { locales: ['en-US', 'fr-CA'], defaultLocale: 'en-US' };
  const links = alternateLocaleLinks(
    '/blogs/news/caring-for-linen',
    store,
    'https://shop.test',
    (locale) =>
      locale === 'fr-CA'
        ? '/blogs/nouvelles/prendre-soin-du-lin'
        : '/blogs/news/caring-for-linen',
  );

  assert.deepEqual(links, [
    { hreflang: 'en-US', href: 'https://shop.test/blogs/news/caring-for-linen' },
    { hreflang: 'fr-CA', href: 'https://shop.test/fr-ca/blogs/nouvelles/prendre-soin-du-lin' },
    { hreflang: 'x-default', href: 'https://shop.test/blogs/news/caring-for-linen' },
  ]);
});
