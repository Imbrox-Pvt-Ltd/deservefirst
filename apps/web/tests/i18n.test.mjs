/**
 * Web · tests/i18n.test.mjs
 * The admin's translation path, and the three ways it must not fail.
 *
 * `B18-006` was standing debt for two batches: every user-visible string in
 * this admin was an English literal in a component, so changing a locale could
 * not change a screen. These pin the behaviour that makes the fix real rather
 * than decorative.
 *
 * The fallback chain is the whole point. A half-translated locale must show the
 * English sentence, not a hole — which is what makes it safe to ship a partial
 * catalogue instead of waiting for a complete one. And a key nobody wrote must
 * render AS the key: a screen showing `orders.filters.payment` is visibly
 * broken, and a screen showing nothing looks finished.
 *
 * The second half of this file tests the CATALOGUES rather than the engine,
 * because the engine cannot be asked about a missing translation — hiding one
 * is its job. Those assertions read `EN` and `FR` directly and never call
 * `createTranslator`, which is the shape **B71-002** had to be rewritten into.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BASE_LOCALE,
  createTranslator,
  interpolate,
  localeChain,
} from '../../../packages/ui/src/i18n/translate.ts';
import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';

const CATALOGUES = {
  en: {
    'list.filters.clear': 'Clear filters',
    'orders.filters.payment': 'Payment status',
    'organization.users.removed.body': '{name} no longer has access.',
  },
  fr: {
    'list.filters.clear': 'Effacer les filtres',
  },
  'fr-CA': {
    'orders.filters.payment': 'État du paiement',
  },
};

test('a translated key resolves in the requested locale', () => {
  const t = createTranslator(CATALOGUES, 'fr');
  assert.equal(t('list.filters.clear'), 'Effacer les filtres');
});

test('a region falls back to its language, then to English', () => {
  const t = createTranslator(CATALOGUES, 'fr-CA');

  assert.equal(t('orders.filters.payment'), 'État du paiement', 'the region has this one');
  assert.equal(t('list.filters.clear'), 'Effacer les filtres', 'falls back to fr');
  assert.equal(
    t('organization.users.removed.body', { name: 'Ada' }),
    'Ada no longer has access.',
    'falls back to English rather than showing a hole',
  );
});

test('a key nobody wrote renders as the key, not as nothing', () => {
  /**
   * A visible `orders.filters.mystery` is a bug somebody fixes. An empty string
   * is a screen that looks finished and is missing a label.
   */
  const t = createTranslator(CATALOGUES, 'en');
  assert.equal(t('orders.filters.mystery'), 'orders.filters.mystery');
});

test('changing the locale changes the sentence without touching a component', () => {
  // The property §4.9.1 actually asks for.
  const english = createTranslator(CATALOGUES, 'en');
  const french = createTranslator(CATALOGUES, 'fr');
  assert.notEqual(english('list.filters.clear'), french('list.filters.clear'));
});

test('values are interpolated, and a missing one is left visible', () => {
  assert.equal(interpolate('{name} was removed', { name: 'Ada' }), 'Ada was removed');
  assert.equal(
    interpolate('{name} was removed'),
    '{name} was removed',
    '"undefined was removed" is a bug somebody ships; the placeholder is one they see',
  );
  assert.equal(interpolate('{a} and {b}', { a: 1, b: 2 }), '1 and 2');
});

test('the chain always ends at the base locale', () => {
  assert.deepEqual(localeChain('fr-CA'), ['fr-CA', 'fr', BASE_LOCALE]);
  assert.deepEqual(localeChain('en'), ['en']);
  assert.deepEqual(localeChain(''), [BASE_LOCALE], 'an absent locale is not a broken screen');
});

test('an unknown locale still renders English rather than keys', () => {
  const t = createTranslator(CATALOGUES, 'xx-YY');
  assert.equal(t('list.filters.clear'), 'Clear filters');
});

/**
 * The catalogues themselves (**B82-00X**).
 *
 * Everything above tests the ENGINE. None of it can see a missing translation,
 * because the engine's whole job is to hide one: a French merchant hitting an
 * English-only key reads English and nothing is logged. That is **B71-002**
 * reproduced one layer up — a test written through the fallback is blind to the
 * only defect it exists to catch — so these assert `Object.hasOwn` against the
 * catalogues directly and never call the translator.
 */

/**
 * Empty. `page.versions.note` was the one entry, excused because nothing asked
 * for it and so nothing said what `{visibility}` carried. The page editor asks
 * for it now, and hands over a word already in the reader's language.
 */
const ENGLISH_ONLY = new Set([]);

test('every English key has a French entry, and the exceptions are named', () => {
  const missing = Object.keys(EN).filter(
    (key) => !Object.hasOwn(FR, key) && !ENGLISH_ONLY.has(key),
  );

  assert.deepEqual(
    missing,
    [],
    `English-only keys a French merchant reads in English with nothing logged: ${missing.join(', ')}`,
  );
});

test('the English-only list does not quietly grow', () => {
  /**
   * The allow-list above is the dangerous part of this file: anything added to
   * it disappears from the test above. Pinned by count AND by membership, so a
   * key cannot be parked here to make a red suite green.
   */
  assert.equal(ENGLISH_ONLY.size, 0, 'a new English-only key needs a recorded reason, not an entry');

  for (const key of ENGLISH_ONLY) {
    assert.ok(Object.hasOwn(EN, key), `${key} is excused from French but has no English entry either`);
    assert.ok(!Object.hasOwn(FR, key), `${key} is translated now — take it off the list`);
  }
});

test('no key exists in French without an English base', () => {
  /**
   * The chain ends at English. A French-only key resolves for a French reader
   * and renders AS THE KEY for everybody else — the louder half of the same bug.
   */
  const orphans = Object.keys(FR).filter((key) => !Object.hasOwn(EN, key));
  assert.deepEqual(orphans, [], `French keys with no English base: ${orphans.join(', ')}`);
});

test('a translated sentence keeps every placeholder its English carries', () => {
  /**
   * The failure this catches is silent in exactly the way the fallback is: a
   * French sentence that dropped `{count}` renders a grammatical sentence with
   * the merchant's number missing from it, and no test that calls `t()` with
   * values can tell. Compared as SETS, because word order moves between
   * languages and a reordered `{done}`/`{total}` is correct.
   */
  const placeholders = (template) => new Set(template.match(/\{(\w+)\}/g) ?? []);

  for (const [key, english] of Object.entries(EN)) {
    if (!Object.hasOwn(FR, key)) continue;

    assert.deepEqual(
      [...placeholders(FR[key])].sort(),
      [...placeholders(english)].sort(),
      `${key} — the French sentence does not carry the same values as the English one`,
    );
  }
});

test('a sentence agrees with its own noun, not with a formula', () => {
  /**
   * **B77-002**: « tous les {plural} » applied to every noun regardless of
   * gender. The same English word reaching two different nouns must not reach
   * one French word — which is why these are four keys and not one.
   */
  assert.equal(EN['pages.views.all'], EN['customers.views.all'], 'both are "All" in English');
  assert.equal(FR['pages.views.all'], 'Toutes', 'une page est féminine');
  assert.equal(FR['customers.views.all'], 'Tous', 'un client est masculin');

  assert.equal(
    EN['pages.status.published'],
    EN['articles.status.published'],
    'both are "Published" in English',
  );
  assert.equal(FR['pages.status.published'], 'Publiée');
  assert.equal(FR['articles.status.published'], 'Publié');

  assert.equal(EN['organization.entities.archived'], EN['products.status.archived']);
  assert.equal(FR['organization.entities.archived'], 'Archivée', 'une entité est féminine');
  assert.equal(FR['products.status.archived'], 'Archivé', 'un produit est masculin');
});

test('a badge beside a person’s name does not pick a gender for them', () => {
  /**
   * `organization.invitations.invited` renders next to `invitation.name`. Both
   * « Invité » and « Invitée » assume something about somebody; the French
   * agrees with the invitation instead.
   */
  for (const key of ['organization.invitations.invited', 'organization.invitations.withdrawn']) {
    assert.doesNotMatch(FR[key], /^Invité(e)?$/, `${key} must not gender the person it labels`);
  }

  assert.doesNotMatch(
    FR['organization.users.removed.body'],
    /retiré|supprimé/i,
    'the removal sentence carries no participle that has to agree with a person',
  );
});

test('a tenant’s sample values are not translated', () => {
  /**
   * **B67-003**: a platform catalogue translates the platform's words and never
   * the tenant's. The legal forms in this hint are values a company holds.
   */
  for (const sample of ['Corporation', 'GmbH', 'Private company']) {
    assert.ok(
      FR['organization.entities.type.help'].includes(sample),
      `${sample} is a company's own value, not copy to translate`,
    );
  }
});

test('a French mark never starts a line of its own', () => {
  // With an ordinary space before it, a narrow screen breaks the line there.
  const loose = Object.keys(FR).filter((key) => / [?!:;]/.test(FR[key]));
  assert.deepEqual(loose, []);
});
