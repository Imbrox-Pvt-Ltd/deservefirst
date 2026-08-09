/**
 * Catalogs · tests/catalog-items.test.mjs
 * A line in a partner's catalog, and the half-filled price.
 *
 * The interesting rule is the price pair. An amount with no currency is a
 * number nobody can act on — 40 of what? — and a currency with no amount says
 * nothing at all. Both halves stored happily and read as complete, which is why
 * the pair is refused rather than accepted and puzzled over later.
 *
 * Worth recording alongside it: a line is the partner's OWN description rather
 * than a pointer at a merchant's product. That is a tenant boundary, not a
 * modelling preference — `products` are store-scoped and a catalog belongs to
 * the organisation.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertCatalogItemValid,
  CatalogRuleError,
} from '../../../../dist/modules/catalogs/domain/index.js';

const item = (over = {}) => ({
  id: 'i1',
  catalogId: 'c1',
  title: 'Linen apron',
  sku: 'AP-01',
  priceAmount: '24.50',
  priceCurrency: 'GBP',
  note: null,
  ...over,
});

test('an ordinary line is accepted', () => {
  assert.doesNotThrow(() => assertCatalogItemValid(item()));
});

test('a line needs a name', () => {
  assert.throws(() => assertCatalogItemValid(item({ title: '   ' })), CatalogRuleError);
});

test('no price at all is fine — some things are quoted on request', () => {
  assert.doesNotThrow(() =>
    assertCatalogItemValid(item({ priceAmount: null, priceCurrency: null })),
  );
});

test('half a price is refused, in both directions', () => {
  assert.throws(() => assertCatalogItemValid(item({ priceCurrency: null })), CatalogRuleError);
  assert.throws(() => assertCatalogItemValid(item({ priceAmount: null })), CatalogRuleError);
});

test('an amount is a plain decimal', () => {
  for (const amount of ['ten', '24,50', '£24.50', '24.50000', '-5']) {
    assert.throws(
      () => assertCatalogItemValid(item({ priceAmount: amount })),
      CatalogRuleError,
      `"${amount}" should be refused`,
    );
  }
  for (const amount of ['0', '24', '24.5', '24.50', '1999.9999']) {
    assert.doesNotThrow(() => assertCatalogItemValid(item({ priceAmount: amount })));
  }
});

test('a currency is a three-letter code', () => {
  assert.throws(() => assertCatalogItemValid(item({ priceCurrency: 'gbp' })), CatalogRuleError);
  assert.throws(() => assertCatalogItemValid(item({ priceCurrency: 'POUNDS' })), CatalogRuleError);
  assert.doesNotThrow(() => assertCatalogItemValid(item({ priceCurrency: 'USD' })));
});

test('a code is optional — not everything a partner offers has one', () => {
  assert.doesNotThrow(() => assertCatalogItemValid(item({ sku: null })));
});
