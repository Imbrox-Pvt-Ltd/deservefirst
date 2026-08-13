/**
 * Storefront · tests/translated-handle.test.mjs
 * A product's ADDRESS in another language (**B57-004**).
 *
 * The merchant has been able to translate a handle since Batch 52 — the panel
 * offers it because the entity declares it translatable — and nothing read one
 * back. So a French shopper typing the address their merchant had carefully
 * written got a 404, and the field was a form that stored text nothing served.
 *
 * §37.6 says a second address per record per language needs three things
 * together, and any two of them is worse than none:
 *
 *   1. a **router** that resolves the translated handle AND the source one, so
 *      links already in the world keep working;
 *   2. a **redirect** when the merchant edits either, so the links they wrote
 *      last month keep working too;
 *   3. **canonicals and alternates** that pick one address per language, or the
 *      shop competes with itself in search.
 *
 * What is pinned here is (1) and the overlay (3) depends on; the redirect (2) is
 * pinned in the catalog's own tests, and the live proof of all three is in
 * BLOCK B.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { translatedData } from '../../../dist/storefront/application/translated-data.js';
import { alternateLocaleLinks } from '../../../dist/storefront/domain/locale-path.js';

const SHIRT = {
  id: 'prd_1',
  handle: 'linen-shirt',
  title: 'Linen Shirt',
  description: 'Soft and breathable.',
};

const FRENCH = [
  { ownerId: 'prd_1', field: 'title', locale: 'fr-CA', value: 'Chemise en lin', status: 'published', outdated: false },
  { ownerId: 'prd_1', field: 'handle', locale: 'fr-CA', value: 'chemise-en-lin', status: 'published', outdated: false },
];

function reader(records = FRENCH) {
  const asked = [];
  return {
    asked,
    productByHandle: async (handle) => (handle === SHIRT.handle ? { ...SHIRT } : null),
    productByTranslatedHandle: async (handle, locales) => {
      asked.push({ handle, locales: [...locales] });
      const match = records.find(
        (record) =>
          record.field === 'handle' && record.value === handle && locales.includes(record.locale),
      );
      return match ? { ...SHIRT } : null;
    },
    handlesOfProduct: async () => ({ 'fr-CA': 'chemise-en-lin' }),
    translationsOfProducts: async (ownerIds, locales) =>
      records.filter(
        (record) => ownerIds.includes(record.ownerId) && locales.includes(record.locale),
      ),
  };
}

test('the translated address resolves', async () => {
  /**
   * The whole gap: this returned null, so `/fr-ca/products/chemise-en-lin`
   * rendered the theme's 404 on a shop whose merchant had translated it.
   */
  const product = await translatedData(reader(), 'fr-CA', 'en-US').productByHandle(
    'chemise-en-lin',
  );

  assert.equal(product.id, 'prd_1');
  assert.equal(product.title, 'Chemise en lin');
  assert.equal(product.handle, 'chemise-en-lin', 'and it knows its own address');
});

test('the SOURCE address still resolves inside the language', async () => {
  /**
   * Links already in the world point at `/fr-ca/products/linen-shirt`, and a
   * translation must not break them. The handler 301s this onto the translated
   * address — one page, one URL — but it has to resolve first.
   */
  const product = await translatedData(reader(), 'fr-CA', 'en-US').productByHandle('linen-shirt');

  assert.equal(product.id, 'prd_1');
  assert.equal(product.handle, 'chemise-en-lin', 'which is what tells the handler to redirect');
});

test('the source lookup runs first, so an untranslated shop pays nothing', async () => {
  const data = reader();
  await translatedData(data, 'fr-CA', 'en-US').productByHandle('linen-shirt');

  assert.deepEqual(data.asked, [], 'no translated lookup when the source hits');
});

test('a handle nobody translated is still a 404', async () => {
  const product = await translatedData(reader(), 'fr-CA', 'en-US').productByHandle('invente');
  assert.equal(product, null);
});

test('a draft translation is not an address', async () => {
  /**
   * `resolveTranslation` serves published records only, and an address is the
   * one field where the difference is a live URL rather than a rendered word.
   */
  const drafted = [{ ...FRENCH[1], status: 'draft' }];
  const product = await translatedData(reader(drafted), 'fr-CA', 'en-US').productByHandle(
    'chemise-en-lin',
  );

  assert.equal(product.handle, 'linen-shirt', 'falls back to the source address');
});

test('the store’s own language never gets a translated address', async () => {
  /**
   * `/products/chemise-en-lin` is not an address in English. The decorator is
   * not even installed for the default language, so the source lookup is the
   * only one — and it misses.
   */
  const data = reader();
  const product = await translatedData(data, 'en-US', 'en-US').productByHandle('chemise-en-lin');

  assert.equal(product, null);
  assert.deepEqual(data.asked, []);
});

test('every language’s alternate names that language’s own address', () => {
  /**
   * With a translated handle the French page is not the English path with a
   * prefix. An `hreflang` pointing at a URL that 404s is worse than none.
   */
  const store = { locales: ['en-US', 'fr-CA'], defaultLocale: 'en-US' };
  const links = alternateLocaleLinks('/products/linen-shirt', store, 'https://shop.test', (locale) =>
    locale === 'fr-CA' ? '/products/chemise-en-lin' : '/products/linen-shirt',
  );

  assert.deepEqual(links, [
    { hreflang: 'en-US', href: 'https://shop.test/products/linen-shirt' },
    { hreflang: 'fr-CA', href: 'https://shop.test/fr-ca/products/chemise-en-lin' },
    { hreflang: 'x-default', href: 'https://shop.test/products/linen-shirt' },
  ]);
});

test('and a page with no translated handle keeps the one path it has', () => {
  const store = { locales: ['en-US', 'fr-CA'], defaultLocale: 'en-US' };
  const links = alternateLocaleLinks('/pages/about', store, 'https://shop.test');

  assert.equal(links[1].href, 'https://shop.test/fr-ca/pages/about');
});
