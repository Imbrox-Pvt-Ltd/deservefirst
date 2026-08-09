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
