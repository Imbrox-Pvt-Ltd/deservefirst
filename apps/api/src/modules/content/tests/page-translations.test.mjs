/**
 * Content · tests/page-translations.test.mjs
 * A page's ADDRESS in the store's other languages (**B59-004**).
 *
 * Pages have been translatable since Batch 53 — an About page IS the copy, so
 * it is the entity a merchant is most likely to want in two languages — and
 * `handle` was withheld from Batch 57 to Batch 60 because the panel offering it
 * meant a merchant could type an address the storefront never served.
 *
 * It is offered again only now that a translated page address has all four
 * parts §37.6 asks for. Two of them are reachable from here: the field is on
 * the panel, and moving it records a 301 through the writer products and
 * collections share, so the rule lands marked as the platform's own work. The
 * router and the sitemap are pinned in the storefront's tests, and the live
 * proof of all four is in BLOCK B.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PAGE_TRANSLATABLE_FIELDS,
  PageService,
} from '../../../../dist/modules/content/application/index.js';
import { contentManifest } from '../../../../dist/modules/content/content.manifest.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

const PAGE = {
  id: 'pg_1',
  handle: 'about',
  title: 'About us',
  body: '<p>We make linen.</p>',
  status: 'published',
  templateSuffix: null,
  scheduledAt: null,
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
      const held = { ...(rows[locale] ?? {}) };
      delete held[field];
      rows[locale] = held;
    },
    markOutdated: async (_ownerId, fields) => {
      outdated.push(...fields);
    },
  };
}

const pageWith = (port, locales = ['en-US', 'fr-CA'], recordRedirect) =>
  new PageService(
    {
      findById: async (id) => (id === 'pg_1' ? { ...PAGE } : null),
      findByHandle: async () => null,
      takenHandles: async () => new Set(),
      list: async () => ({ nodes: [], pageInfo: {} }),
      insert: async (page) => page,
      update: async (page) => page,
      softDelete: async () => {},
      dueForPublish: async () => [],
    },
    {
      newId: () => 'x',
      slugify: (value) => value,
      disambiguate: (base) => base,
      recordTimeline: async () => {},
      emit: async () => {},
      now: () => new Date('2026-08-14T00:00:00Z'),
    },
    undefined,
    undefined,
    () => new Date('2026-08-14T00:00:00Z'),
    undefined,
    undefined,
    port,
    async () => locales,
    recordRedirect,
  );

// --- what the panel offers ---------------------------------------------------

test('the panel offers the ADDRESS again, alongside the copy', async () => {
  /**
   * Batch 57 removed `handle` from this list on purpose — the field stored
   * text nothing served. It is back because the storefront serves it now, and
   * this assertion is the one that would have to change if the router were
   * ever removed: the panel and the router are enabled together or neither.
   */
  const answer = await pageWith(translationPort()).translationsFor('pg_1');

  assert.deepEqual(
    answer.entries.map((entry) => entry.field),
    // The resource's own order, as the product and collection panels use.
    ['title', 'handle', 'body'],
  );
  assert.equal(answer.locale, 'fr-CA');
});

test('the fields offered are the ones the manifest declares', async () => {
  /**
   * `pages_translations` is provisioned from the manifest, so a field this
   * accepted and the manifest did not declare would be written to a table
   * whose existence depends on the other list. Nothing is filtered out now, so
   * the two must match exactly.
   */
  const declared = contentManifest.entities.find((entity) => entity.name === 'Page')
    .translatableFields;

  assert.deepEqual([...PAGE_TRANSLATABLE_FIELDS].sort(), [...declared].sort());
});

test('the source column is the PAGE’s own words', async () => {
  const answer = await pageWith(translationPort()).translationsFor('pg_1');
  const source = Object.fromEntries(answer.entries.map((entry) => [entry.field, entry.source]));

  assert.deepEqual(source, {
    title: 'About us',
    handle: 'about',
    body: '<p>We make linen.</p>',
  });
});

test('a store with one language gets the honest empty answer', async () => {
  const answer = await pageWith(translationPort(), ['en-US']).translationsFor('pg_1');

  assert.equal(answer.locale, null);
  assert.deepEqual(answer.entries, []);
});

test('a page in another store is a 404 before its satellite is read', async () => {
  const port = translationPort();
  await assert.rejects(() => pageWith(port).translationsFor('pg_elsewhere'), { status: 404 });
  assert.deepEqual(port.rows, {}, 'nothing was read or written for a guessed id');
});

// --- a translated address moves like an address (B59-004) --------------------

test('correcting a translated handle leaves a redirect behind', async () => {
  const port = translationPort({
    'fr-CA': { handle: { value: 'a-propos-ancien', outdated: false } },
  });
  const recorded = [];
  await pageWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  }).saveTranslations('pg_1', 'fr-CA', { handle: 'a-propos' }, PUBLISHER);

  assert.deepEqual(recorded, [{ from: '/fr-ca/pages/a-propos-ancien', to: '/fr-ca/pages/a-propos' }]);
});

test('translating a handle for the FIRST time records nothing', async () => {
  /**
   * There is no old address to keep alive: the source handle keeps working
   * under the prefix by the router's own rule, and a redirect from a URL that
   * never existed is a rule the merchant reads past forever.
   */
  const recorded = [];
  await pageWith(translationPort(), ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  }).saveTranslations('pg_1', 'fr-CA', { handle: 'a-propos' }, PUBLISHER);

  assert.deepEqual(recorded, []);
});

test('clearing a translated handle records nothing either', async () => {
  const port = translationPort({
    'fr-CA': { handle: { value: 'a-propos', outdated: false } },
  });
  const recorded = [];
  await pageWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  }).saveTranslations('pg_1', 'fr-CA', { handle: '   ' }, PUBLISHER);

  assert.deepEqual(recorded, []);
  assert.equal(port.rows['fr-CA'].handle, undefined, 'cleared, not stored as an empty string');
});

test('translating only the body leaves the address alone', async () => {
  /**
   * The common case, and the one that would be most annoying to get wrong: a
   * merchant fixing a typo in French copy must not acquire a redirect.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'a-propos', outdated: false } },
  });
  const recorded = [];
  await pageWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  }).saveTranslations('pg_1', 'fr-CA', { body: '<p>Nous faisons du lin.</p>' }, PUBLISHER);

  assert.deepEqual(recorded, []);
  assert.equal(port.rows['fr-CA'].handle.value, 'a-propos', 'and the address is untouched');
});

test('the prefix is the one lowercase spelling the storefront serves', async () => {
  /**
   * `/fr-CA/pages/…` 301s onto `/fr-ca/pages/…` (B52-005), so a rule written
   * in the other case would point at a URL that redirects again.
   */
  const port = translationPort({
    'fr-CA': { handle: { value: 'ancien', outdated: false } },
  });
  const recorded = [];
  await pageWith(port, ['en-US', 'fr-CA'], async (from, to) => {
    recorded.push({ from, to });
  }).saveTranslations('pg_1', 'fr-CA', { handle: 'nouveau' }, PUBLISHER);

  assert.ok(
    recorded.every((rule) => rule.from.startsWith('/fr-ca/') && rule.to.startsWith('/fr-ca/')),
    JSON.stringify(recorded),
  );
});

test('a store with no redirect writer still saves the translation', async () => {
  const port = translationPort({
    'fr-CA': { handle: { value: 'ancien', outdated: false } },
  });
  const saved = await pageWith(port).saveTranslations('pg_1', 'fr-CA', { handle: 'nouveau' }, PUBLISHER);

  assert.equal(saved.entries.find((entry) => entry.field === 'handle').value, 'nouveau');
});

test('a language the store does not publish in is refused, and writes nothing', async () => {
  const port = translationPort();

  await assert.rejects(
    () => pageWith(port).saveTranslations('pg_1', 'de-DE', { handle: 'ueber-uns' }, PUBLISHER),
    (error) => error.status === 422 && error.reason === 'translation.locale.notPublished',
  );
  assert.deepEqual(port.rows, {}, 'refused before anything was stored');
});
