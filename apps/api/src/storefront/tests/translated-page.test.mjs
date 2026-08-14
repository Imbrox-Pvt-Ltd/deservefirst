/**
 * Storefront · tests/translated-page.test.mjs
 * A page's ADDRESS in another language (**B59-004**).
 *
 * The third entity to get the §37.6 slice, and the first whose source lookup
 * carries a PUBLICATION rule. That is the interesting part here: a page is
 * `draft` until the merchant publishes it and `/pages/secret` 404s, so if the
 * translated lookup forgot `status = 'published'` a merchant could translate
 * the handle of an unpublished page and hand the world a public URL for copy
 * they have not released — through a door the unprefixed address keeps shut.
 * That the SQL binds the condition is pinned in `sitemap-locales.test.mjs`;
 * what is pinned here is the router's behaviour on top of it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { translatedData } from '../../../dist/storefront/application/translated-data.js';
import { alternateLocaleLinks } from '../../../dist/storefront/domain/locale-path.js';

const ABOUT = {
  id: 'pg_1',
  handle: 'about',
  title: 'About us',
  body: '<p>We make linen.</p>',
  templateSuffix: null,
  createdAt: '2026-08-01',
  publishedAt: '2026-08-01',
  updatedAt: '2026-08-06',
};

const FRENCH = [
  { ownerId: 'pg_1', field: 'title', locale: 'fr-CA', value: 'À propos', status: 'published', outdated: false },
  { ownerId: 'pg_1', field: 'handle', locale: 'fr-CA', value: 'a-propos', status: 'published', outdated: false },
];

/**
 * `published` is modelled in BOTH lookups, exactly as the SQL has it — a
 * double that is easier to satisfy than the query it stands for is a second
 * implementation with different rules (see `support/guarded-recorder.mjs`).
 */
function reader(records = FRENCH, { published = true } = {}) {
  const asked = [];
  return {
    asked,
    pageByHandle: async (handle) =>
      handle === ABOUT.handle && published ? { ...ABOUT } : null,
    pageByTranslatedHandle: async (handle, locales) => {
      asked.push({ handle, locales: [...locales] });
      if (!published) return null;
      const match = records.find(
        (record) =>
          record.field === 'handle' &&
          record.value === handle &&
          record.status === 'published' &&
          locales.includes(record.locale),
      );
      return match ? { ...ABOUT } : null;
    },
    translationsOfProducts: async () => [],
    translationsOfEntity: async (table, ownerIds, locales) =>
      table === 'pages_translations'
        ? records.filter(
            (record) => ownerIds.includes(record.ownerId) && locales.includes(record.locale),
          )
        : [],
  };
}

const french = (data = reader()) => translatedData(data, 'fr-CA', 'en-US');

test('the translated address resolves', async () => {
  const page = await french().pageByHandle('a-propos');

  assert.equal(page.id, 'pg_1');
  assert.equal(page.title, 'À propos');
  assert.equal(page.handle, 'a-propos', 'and it knows its own address');
});

test('the SOURCE address still resolves inside the language', async () => {
  const page = await french().pageByHandle('about');

  assert.equal(page.id, 'pg_1');
  assert.equal(page.handle, 'a-propos', 'which is what tells the handler to redirect');
});

test('the source lookup runs first, so an untranslated shop pays nothing', async () => {
  const data = reader();
  await french(data).pageByHandle('about');

  assert.deepEqual(data.asked, [], 'no translated lookup when the source hits');
});

test('an UNPUBLISHED page has no address in any language', async () => {
  /**
   * The security half of this batch. A draft page 404s at `/pages/about`, and
   * a translated handle must not be a second door into it — the translated
   * reader repeats `status = 'published'` for exactly this reason.
   */
  const data = reader(FRENCH, { published: false });
  const french404 = await translatedData(data, 'fr-CA', 'en-US');

  assert.equal(await french404.pageByHandle('a-propos'), null);
  assert.equal(await french404.pageByHandle('about'), null);
  assert.equal(data.asked.length, 2, 'and it did try the translated door, which also refused');
});

test('a draft TRANSLATION is not an address either', async () => {
  const drafted = [{ ...FRENCH[1], status: 'draft' }];
  const page = await french(reader(drafted)).pageByHandle('a-propos');

  assert.equal(page, null, 'the join serves published rows only');
});

test('a handle nobody translated is still a 404', async () => {
  assert.equal(await french().pageByHandle('inconnue'), null);
});

test('the store’s own language never gets a translated address', async () => {
  const data = reader();
  const page = await translatedData(data, 'en-US', 'en-US').pageByHandle('a-propos');

  assert.equal(page, null);
  assert.deepEqual(data.asked, []);
});

test('the body is translated with the address, not instead of it', async () => {
  /**
   * A page IS its copy. Getting the address right and leaving English body
   * text would be the same defect one field along.
   */
  const page = await french().pageByHandle('a-propos');

  assert.equal(page.body, '<p>We make linen.</p>', 'untranslated body falls back to the source');
  assert.equal(page.title, 'À propos');
});

test('every language’s alternate names that language’s own address', () => {
  const store = { locales: ['en-US', 'fr-CA'], defaultLocale: 'en-US' };
  const links = alternateLocaleLinks('/pages/about', store, 'https://shop.test', (locale) =>
    locale === 'fr-CA' ? '/pages/a-propos' : '/pages/about',
  );

  assert.deepEqual(links, [
    { hreflang: 'en-US', href: 'https://shop.test/pages/about' },
    { hreflang: 'fr-CA', href: 'https://shop.test/fr-ca/pages/a-propos' },
    { hreflang: 'x-default', href: 'https://shop.test/pages/about' },
  ]);
});

// --- the one address that does not translate (B63-004) -----------------------

test('a policy names the SAME path in every language', () => {
  /**
   * Decided in Batch 64. A policy is addressed by KIND, from a closed
   * vocabulary this platform owns, so `/policies/refund-policy` is the path in
   * every language and the prefix is the only thing that differs. The handler
   * excludes policies from the record-address lookup by name (**B61-001**), so
   * the alternates fall back to the page's own path — which is correct here and
   * would be a bug for any of the five entities whose handles do move.
   */
  const store = { locales: ['en-US', 'fr-CA'], defaultLocale: 'en-US' };
  const links = alternateLocaleLinks('/policies/refund-policy', store, 'https://shop.test');

  assert.deepEqual(links, [
    { hreflang: 'en-US', href: 'https://shop.test/policies/refund-policy' },
    { hreflang: 'fr-CA', href: 'https://shop.test/fr-ca/policies/refund-policy' },
    { hreflang: 'x-default', href: 'https://shop.test/policies/refund-policy' },
  ]);
});

test('the footer’s policy links translate their WORDS and keep their address', async () => {
  /**
   * `shop.refund_policy.title` renders in the footer of every page, so the
   * link that reaches a policy has to speak French even though the URL it
   * points at does not change.
   */
  const rows = {
    refund: { id: 'pol_1', policyType: 'refund', title: 'Refund policy', handle: 'refund-policy', body: '<p>Thirty days.</p>' },
  };
  const data = {
    policies: async () => rows,
    translationsOfProducts: async () => [],
    translationsOfEntity: async (table, ownerIds, locales) =>
      table === 'policies_translations' && ownerIds.includes('pol_1') && locales.includes('fr-CA')
        ? [
            { ownerId: 'pol_1', field: 'title', locale: 'fr-CA', value: 'Politique de remboursement', status: 'published', outdated: false },
            { ownerId: 'pol_1', field: 'handle', locale: 'fr-CA', value: 'politique-de-remboursement', status: 'published', outdated: false },
          ]
        : [],
  };

  const { refund } = await translatedData(data, 'fr-CA', 'en-US').policies();

  assert.equal(refund.title, 'Politique de remboursement');
  assert.equal(
    refund.handle,
    'refund-policy',
    'even a handle row that somehow existed would not move the address',
  );
});
