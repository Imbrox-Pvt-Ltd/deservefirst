/**
 * Catalog · tests/collection-translations.test.mjs
 * A collection's ADDRESS in the store's other languages (**B59-004**).
 *
 * Collections have been translatable since Batch 53 and had no test of their
 * own: the rules live in core and are pinned there, so what is left per entity
 * is the part core cannot know — which fields this entity offers, and what its
 * handle means. That second part is the whole of this batch.
 *
 * `handle` was withheld from Batch 57 to Batch 59, because the panel offering
 * it meant a merchant could type an address the storefront never served. It is
 * offered again only now that a translated collection address has all four
 * parts §37.6 asks for, and the two this file can reach are here: the field is
 * on the panel, and moving it records a 301. The router and the sitemap are
 * pinned in the storefront's own tests, and the live proof of all four is in
 * BLOCK B.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  COLLECTION_TRANSLATABLE_FIELDS,
  CollectionService,
} from '../../../../dist/modules/catalog/application/index.js';
import { catalogManifest } from '../../../../dist/modules/catalog/catalog.manifest.js';

const COLLECTION = {
  id: 'col_1',
  handle: 'linen',
  title: 'Linen',
  description: 'Everything in linen.',
  match: 'all',
  conditions: [],
  productIds: [],
  version: 1,
};

/** A translation port that keeps rows the way the table does: per field, per locale. */
function translationPort(initial = {}) {
  const rows = { ...initial };
  const outdated = [];
  return {
    rows,
    outdated,
    forOwner: async (_ownerId, locale) => ({ ...(rows[locale] ?? {}) }),
    save: async (_ownerId, locale, field, value) => {
      rows[locale] = { ...(rows[locale] ?? {}), [field]: { value, outdated: false } };
    },
    clear: async (_ownerId, locale, field) => {
      const forLocale = { ...(rows[locale] ?? {}) };
      delete forLocale[field];
      rows[locale] = forLocale;
    },
    markOutdated: async (_ownerId, fields) => {
      outdated.push(...fields);
    },
  };
}

const collectionWith = (port, locales = ['en-US', 'fr-CA'], recordRedirect) =>
  new CollectionService(
    {
      findById: async (id) => (id === 'col_1' ? { ...COLLECTION } : null),
      findByHandle: async () => null,
      takenHandles: async () => new Set(),
      list: async () => ({ nodes: [], pageInfo: {} }),
      insert: async (collection) => collection,
      update: async (collection) => collection,
      softDelete: async () => {},
      translations: port,
    },
    {
      slugify: (value) => value,
      newId: () => 'x',
      disambiguate: (base) => base,
      recordTimeline: async () => {},
      emit: async () => {},
    },
    'store_1',
    undefined,
    async () => locales,
    recordRedirect,
  );

// --- what the panel offers ---------------------------------------------------

test('the panel offers the ADDRESS again, alongside the text', async () => {
  /**
   * Batch 57 removed `handle` from this list on purpose — the field stored
   * text nothing served. It is back because the storefront serves it now, and
   * this assertion is the one that would have to change if a future batch
   * broke the router: the panel and the router must be enabled together or
   * neither.
   */
  const answer = await collectionWith(translationPort()).translationsFor('col_1');

  assert.deepEqual(
    answer.entries.map((entry) => entry.field),
    // The resource's own order, which is the order the product panel shows too.
    ['title', 'handle', 'description'],
  );
  assert.equal(answer.locale, 'fr-CA');
});

test('the fields offered are the ones the manifest declares', async () => {
  /**
   * `collections_translations` is provisioned from the manifest, so a field
   * this accepted and the manifest did not declare would be written to a table
   * whose existence depends on the other list. Now that nothing is filtered
   * out, the two lists must match exactly.
   */
  const declared = catalogManifest.entities.find((entity) => entity.name === 'Collection')
    .translatableFields;

  assert.deepEqual([...COLLECTION_TRANSLATABLE_FIELDS].sort(), [...declared].sort());
});

test('the source column is the COLLECTION’s own words', async () => {
  const answer = await collectionWith(translationPort()).translationsFor('col_1');
  const source = Object.fromEntries(answer.entries.map((entry) => [entry.field, entry.source]));

  assert.deepEqual(source, {
    title: 'Linen',
    description: 'Everything in linen.',
    handle: 'linen',
  });
});

test('a store with one language gets the honest empty answer', async () => {
  const answer = await collectionWith(translationPort(), ['en-US']).translationsFor('col_1');

  assert.equal(answer.locale, null);
  assert.deepEqual(answer.entries, []);
});

test('a collection in another store is a 404 before its satellite is read', async () => {
  const port = translationPort();
  await assert.rejects(() => collectionWith(port).translationsFor('col_elsewhere'), {
    status: 404,
  });
  assert.deepEqual(port.rows, {}, 'nothing was read or written for a guessed id');
});

// --- a translated address moves like an address (B59-004) --------------------

test('correcting a translated handle leaves a redirect behind', async () => {
  /**
   * The rule a source rename has followed since Batch 44 and a translated
   * product handle since Batch 58, one entity along. Every link a French
   * customer holds to the collection — a share, a newsletter, an ad — points
   * at the handle the merchant is about to correct.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'lin-ancien', outdated: false } },
  });
  const recorded = [];
  const collections = collectionWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  });

  await collections.saveTranslations('col_1', 'fr-CA', { handle: 'vetements-en-lin' });

  assert.deepEqual(recorded, [
    { from: '/fr-ca/collections/lin-ancien', to: '/fr-ca/collections/vetements-en-lin' },
  ]);
});

test('translating a handle for the FIRST time records nothing', async () => {
  /**
   * There is no old address to keep alive: the source handle keeps working
   * under the prefix by the router's own rule, and a redirect from a URL that
   * never existed is a rule the merchant has to read past forever.
   */
  const recorded = [];
  const collections = collectionWith(translationPort(), ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  });

  await collections.saveTranslations('col_1', 'fr-CA', { handle: 'vetements-en-lin' });

  assert.deepEqual(recorded, []);
});

test('clearing a translated handle records nothing either', async () => {
  /**
   * Clearing means "this collection has no French address" — the prefix falls
   * back to the source handle, which already resolves. A redirect pointing at
   * an address that no longer exists would be worse than none.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'vetements-en-lin', outdated: false } },
  });
  const recorded = [];
  const collections = collectionWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  });

  await collections.saveTranslations('col_1', 'fr-CA', { handle: '   ' });

  assert.deepEqual(recorded, []);
  assert.equal(port.rows['fr-CA'].handle, undefined, 'cleared, not stored as an empty string');
});

test('the prefix is the one lowercase spelling the storefront serves', async () => {
  /**
   * `/fr-CA/collections/…` 301s onto `/fr-ca/collections/…` (B52-005), so a
   * rule written in the other case would point at a URL that redirects again —
   * a hop a shopper pays for and a crawler counts against the page.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'lin-ancien', outdated: false } },
  });
  const recorded = [];
  await collectionWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  }).saveTranslations('col_1', 'fr-CA', { handle: 'lin-nouveau' });

  assert.ok(
    recorded.every((rule) => rule.from.startsWith('/fr-ca/') && rule.to.startsWith('/fr-ca/')),
    JSON.stringify(recorded),
  );
});

test('a store with no redirect writer still saves the translation', async () => {
  /**
   * The port is optional, and a service built without it must not refuse the
   * save — the address still works under the source handle, which is the state
   * every store was in before this batch.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'lin-ancien', outdated: false } },
  });
  const saved = await collectionWith(port).saveTranslations('col_1', 'fr-CA', {
    handle: 'lin-nouveau',
  });

  assert.equal(saved.entries.find((entry) => entry.field === 'handle').value, 'lin-nouveau');
});

test('the redirect is recorded only after the translation is written', async () => {
  /**
   * B52-002's lesson from the other direction: a rule pointing at an address
   * the write refused would be a redirect to a 404. The port sees the saved
   * value, so if the write throws nothing is recorded.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'lin-ancien', outdated: false } },
  });
  const seen = [];
  await collectionWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    seen.push({ from, to, stored: port.rows['fr-CA'].handle?.value });
  }).saveTranslations('col_1', 'fr-CA', { handle: 'lin-nouveau' });

  assert.deepEqual(seen, [
    {
      from: '/fr-ca/collections/lin-ancien',
      to: '/fr-ca/collections/lin-nouveau',
      stored: 'lin-nouveau',
    },
  ]);
});

test('a language the store does not publish in is refused, and writes nothing', async () => {
  const port = translationPort();

  await assert.rejects(
    () => collectionWith(port).saveTranslations('col_1', 'de-DE', { handle: 'leinen' }),
    (error) => error.status === 422 && error.reason === 'translation.locale.notPublished',
  );
  assert.deepEqual(port.rows, {}, 'refused before anything was stored');
});
