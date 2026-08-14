/**
 * Storefront · tests/translated-article.test.mjs
 * An article's ADDRESS in another language, and the two handles in it (**B61-004**).
 *
 * The fourth entity to get the §37.6 slice and the first whose address carries
 * a handle that is not its own: `/blogs/{blog}/{post}`.
 *
 * **The dual-handle decision, which this file pins.** Only the POST segment
 * translates. The blog segment stays on the blog's SOURCE handle in every
 * language, because a blog offers only `title` for translation — `handle` is
 * not in `BLOG_TRANSLATABLE_FIELDS` and core refuses any field outside that
 * list — so a translated blog handle cannot exist to move to. The three cases
 * the brief asks about therefore resolve as:
 *
 *   1. only the POST translated → `/fr-ca/blogs/news/prendre-soin-du-lin`;
 *   2. only the BLOG translated → cannot arise, closed by construction;
 *   3. BOTH translated → cannot arise today. When blogs get their own address
 *      unit the blog segment starts moving too, and that batch owes a 301 for
 *      every post address underneath it. Written down rather than discovered.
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
function reader(records = FRENCH, { live = true } = {}) {
  const asked = [];
  return {
    asked,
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
    translationsOfEntity: async (table, ownerIds, locales) =>
      table === 'blog_posts_translations'
        ? records.filter(
            (record) => ownerIds.includes(record.ownerId) && locales.includes(record.locale),
          )
        : [],
  };
}

const french = (data = reader()) => translatedData(data, 'fr-CA', 'en-US');

test('case 1 — the translated POST address resolves under the SOURCE blog', async () => {
  /**
   * The decision, as a URL: `/fr-ca/blogs/news/prendre-soin-du-lin`. The blog
   * segment is `news` in both languages.
   */
  const article = await french().articleByHandle('news', 'prendre-soin-du-lin');

  assert.equal(article.id, 'bp_1');
  assert.equal(article.title, 'Prendre soin du lin');
  assert.equal(article.handle, 'prendre-soin-du-lin', 'and it knows its own address');
});

test('the blog segment is matched against the blog’s source handle, in both lookups', async () => {
  /**
   * Case 2 as far as the router can see it: there is no translated blog handle
   * to offer, so a French-looking blog segment is simply not an address.
   */
  const data = reader();
  const wrongBlog = await french(data).articleByHandle('nouvelles', 'prendre-soin-du-lin');

  assert.equal(wrongBlog, null);
  assert.deepEqual(
    data.asked.map((call) => call.blogHandle),
    ['nouvelles'],
    'the translated lookup is asked with the blog handle exactly as given',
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

test('every language’s alternate keeps the blog segment and moves the post', () => {
  const store = { locales: ['en-US', 'fr-CA'], defaultLocale: 'en-US' };
  const links = alternateLocaleLinks(
    '/blogs/news/caring-for-linen',
    store,
    'https://shop.test',
    (locale) =>
      locale === 'fr-CA'
        ? '/blogs/news/prendre-soin-du-lin'
        : '/blogs/news/caring-for-linen',
  );

  assert.deepEqual(links, [
    { hreflang: 'en-US', href: 'https://shop.test/blogs/news/caring-for-linen' },
    { hreflang: 'fr-CA', href: 'https://shop.test/fr-ca/blogs/news/prendre-soin-du-lin' },
    { hreflang: 'x-default', href: 'https://shop.test/blogs/news/caring-for-linen' },
  ]);
});
