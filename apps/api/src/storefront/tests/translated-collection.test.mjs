/**
 * Storefront · tests/translated-collection.test.mjs
 * A collection's ADDRESS in another language (**B59-004**).
 *
 * The product's slice, one entity along. What is pinned here is the router —
 * that both addresses resolve inside a language, that the source lookup runs
 * first so an untranslated shop pays nothing, that a draft translation is not
 * an address, and that the store's own language never acquires a French URL —
 * plus the alternates, which must name the SOURCE handle for any language with
 * no translation of its own rather than the current page's path (**B58-003**).
 *
 * The redirect on a rename is pinned in the catalog's own tests, the sitemap in
 * `sitemap-locales.test.mjs`, and the live proof of all four parts is in
 * BLOCK B.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { translatedData } from '../../../dist/storefront/application/translated-data.js';
import { alternateLocaleLinks } from '../../../dist/storefront/domain/locale-path.js';

const LINEN = {
  id: 'col_1',
  handle: 'linen',
  title: 'Linen',
  description: 'Everything in linen.',
  updatedAt: '2026-08-06',
};

const FRENCH = [
  { ownerId: 'col_1', field: 'title', locale: 'fr-CA', value: 'Lin', status: 'published', outdated: false },
  {
    ownerId: 'col_1',
    field: 'handle',
    locale: 'fr-CA',
    value: 'vetements-en-lin',
    status: 'published',
    outdated: false,
  },
];

function reader(records = FRENCH) {
  const asked = [];
  return {
    asked,
    collectionByHandle: async (handle) => (handle === LINEN.handle ? { ...LINEN } : null),
    /**
     * Models the real join, `status = 'published'` included — a double that is
     * easier to satisfy than the query it stands for is a second
     * implementation. That the SQL actually binds `published` is asserted a
     * layer down, in `sitemap-locales.test.mjs`.
     */
    collectionByTranslatedHandle: async (handle, locales) => {
      asked.push({ handle, locales: [...locales] });
      const match = records.find(
        (record) =>
          record.field === 'handle' &&
          record.value === handle &&
          record.status === 'published' &&
          locales.includes(record.locale),
      );
      return match ? { ...LINEN } : null;
    },
    allCollections: async () => [{ ...LINEN }],
    handlesOfCollection: async () => ({ 'fr-CA': 'vetements-en-lin' }),
    // Present so the decorator installs itself; products are not the subject.
    translationsOfProducts: async () => [],
    translationsOfEntity: async (table, ownerIds, locales) =>
      table === 'collections_translations'
        ? records.filter(
            (record) => ownerIds.includes(record.ownerId) && locales.includes(record.locale),
          )
        : [],
  };
}

const french = (data = reader()) => translatedData(data, 'fr-CA', 'en-US');

test('the translated address resolves', async () => {
  /**
   * The whole gap: this returned null, so `/fr-ca/collections/vetements-en-lin`
   * rendered the theme's 404 on a shop whose merchant had translated it.
   */
  const collection = await french().collectionByHandle('vetements-en-lin');

  assert.equal(collection.id, 'col_1');
  assert.equal(collection.title, 'Lin');
  assert.equal(collection.handle, 'vetements-en-lin', 'and it knows its own address');
});

test('the SOURCE address still resolves inside the language', async () => {
  /**
   * Links already in the world point at `/fr-ca/collections/linen`, and a
   * translation must not break them. The handler 301s this onto the translated
   * address — one page, one URL — but it has to resolve first.
   */
  const collection = await french().collectionByHandle('linen');

  assert.equal(collection.id, 'col_1');
  assert.equal(collection.handle, 'vetements-en-lin', 'which is what tells the handler to redirect');
});

test('the source lookup runs first, so an untranslated shop pays nothing', async () => {
  const data = reader();
  await french(data).collectionByHandle('linen');

  assert.deepEqual(data.asked, [], 'no translated lookup when the source hits');
});

test('a handle nobody translated is still a 404', async () => {
  const collection = await french().collectionByHandle('invente');
  assert.equal(collection, null);
});

test('a draft translation is not an address', async () => {
  const drafted = [{ ...FRENCH[1], status: 'draft' }];
  const collection = await french(reader(drafted)).collectionByHandle('vetements-en-lin');

  assert.equal(collection, null, 'the join serves published rows only');
});

test('the store’s own language never gets a translated address', async () => {
  /**
   * `/collections/vetements-en-lin` is not an address in English. The decorator
   * is not installed for the default language at all, so the source lookup is
   * the only one — and it misses.
   */
  const data = reader();
  const collection = await translatedData(data, 'en-US', 'en-US').collectionByHandle(
    'vetements-en-lin',
  );

  assert.equal(collection, null);
  assert.deepEqual(data.asked, []);
});

test('the directory links to each collection’s French address', async () => {
  /**
   * `/fr-ca/collections` renders every collection as a card. Translating the
   * title and not the handle would give a French page whose every link leaves
   * the language.
   */
  const [collection] = await french().allCollections(50);

  assert.equal(collection.title, 'Lin');
  assert.equal(collection.handle, 'vetements-en-lin');
});

test('every language’s alternate names that language’s own address', () => {
  const store = { locales: ['en-US', 'fr-CA'], defaultLocale: 'en-US' };
  const links = alternateLocaleLinks(
    '/collections/linen',
    store,
    'https://shop.test',
    (locale) => (locale === 'fr-CA' ? '/collections/vetements-en-lin' : '/collections/linen'),
  );

  assert.deepEqual(links, [
    { hreflang: 'en-US', href: 'https://shop.test/collections/linen' },
    { hreflang: 'fr-CA', href: 'https://shop.test/fr-ca/collections/vetements-en-lin' },
    { hreflang: 'x-default', href: 'https://shop.test/collections/linen' },
  ]);
});
