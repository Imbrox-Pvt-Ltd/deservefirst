/**
 * Catalogs · tests/catalog-adoption.test.mjs
 * A merchant taking a partner's catalog into their own store.
 *
 * Two rules are worth pinning, and they are the same rule twice. Availability
 * is an ACTIVE link plus a PUBLISHED catalog — a merchant who has not said yes
 * to an agency, or an agency still drafting, must not appear — and the adopt
 * call re-asks that question instead of trusting the request. The screen only
 * offers what is available, but the endpoint is reachable without the screen,
 * and "which catalogs may this store take" is exactly what guessing ids is for.
 *
 * The third is provenance: a product that arrived from an agency says so, and
 * arrives as a DRAFT. An import that put unseen items on a live storefront
 * would be the merchant's problem to undo in public.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CatalogAdoptionError,
  CatalogAdoptionService,
} from '../../../../dist/modules/catalogs/application/adoption-service.js';

/** A stand-in for the ports, so the rules are tested and not the SQL. */
const build = (over = {}) => {
  const created = [];
  const ports = {
    linkedPartners: async () => [{ partnerId: 'p1', partnerName: 'Northbound Studio' }],
    publishedCatalogs: async () => [
      { id: 'c1', name: 'Autumn 2026', description: 'The autumn range', status: 'published' },
    ],
    itemsFor: async () => [
      {
        id: 'i1',
        title: 'Linen apron',
        sku: 'AP-01',
        priceAmount: '24.50',
        priceCurrency: 'GBP',
        note: null,
      },
    ],
    storeCurrency: async () => over.currency ?? 'GBP',
    createProduct: async (input) => {
      created.push(input);
      return { id: `prod-${created.length}`, handle: 'linen-apron' };
    },
    ...over,
  };
  return { service: new CatalogAdoptionService(ports), created };
};

test('a linked partner’s published catalog is available, with its line count', async () => {
  const { service } = build();
  const available = await service.available('store-1');

  assert.equal(available.length, 1);
  assert.equal(available[0].partnerName, 'Northbound Studio');
  assert.equal(available[0].lineCount, 1);
});

test('a partner the merchant has not linked offers nothing', async () => {
  const { service } = build({ linkedPartners: async () => [] });
  assert.deepEqual(await service.available('store-1'), []);
});

test('a partner’s unpublished catalogs are not offered', async () => {
  const { service } = build({ publishedCatalogs: async () => [] });
  assert.deepEqual(await service.available('store-1'), []);
});

test('adopting a catalog that is not available is refused, not silently skipped', async () => {
  const { service, created } = build({ linkedPartners: async () => [] });

  await assert.rejects(
    () => service.adopt({ storeId: 'store-1', partnerId: 'p1', catalogId: 'c1' }),
    (error) => error instanceof CatalogAdoptionError && error.status === 422,
  );
  // The refusal must come before any write, or a rejected import still leaves
  // products behind.
  assert.equal(created.length, 0);
});

test('guessing another partner’s catalog id does not import it', async () => {
  const { service } = build();

  await assert.rejects(
    () => service.adopt({ storeId: 'store-1', partnerId: 'p1', catalogId: 'someone-elses' }),
    (error) => error instanceof CatalogAdoptionError,
  );
});

test('an empty catalog is refused rather than reporting a successful import of nothing', async () => {
  const { service } = build({ itemsFor: async () => [] });

  await assert.rejects(
    () => service.adopt({ storeId: 'store-1', partnerId: 'p1', catalogId: 'c1' }),
    (error) => error instanceof CatalogAdoptionError && /no lines/.test(error.message),
  );
});

test('adopted lines become products in the merchant’s store, carrying where they came from', async () => {
  const { service, created } = build();
  const result = await service.adopt({ storeId: 'store-1', partnerId: 'p1', catalogId: 'c1' });

  assert.equal(result.created, 1);
  assert.equal(result.skipped, 0);
  assert.equal(created[0].storeId, 'store-1');
  assert.equal(created[0].title, 'Linen apron');
  assert.equal(created[0].priceAmount, '24.50');
  assert.match(created[0].description, /Northbound Studio/);
  assert.match(created[0].description, /Autumn 2026/);
});

test('a price quoted in another currency is NOT imported as that store’s price', async () => {
  /**
   * Batch 16 copied the line's amount and its currency, so adopting a British
   * agency's catalog put a £24.50 product into a shop that sells in dollars —
   * a price no checkout here can take, sitting among dollar prices and looking
   * finished. Converting would be worse: there is no rate in this platform, so
   * any number produced would be invented, and an invented price is one
   * somebody sells at.
   */
  const { service, created } = build({ currency: 'USD' });
  const result = await service.adopt({ storeId: 'store-1', partnerId: 'p1', catalogId: 'c1' });

  assert.equal(result.created, 1);
  assert.equal(result.repriced, 1);
  assert.equal(created[0].priceAmount, null, 'a £ amount must not become a $ price');
  assert.equal(created[0].priceCurrency, null);
  // The original quote is kept where the merchant will read it.
  assert.match(created[0].description, /Quoted at 24\.50 GBP/);
  assert.match(created[0].description, /set a price in USD/);
});

test('a price already in the store’s own currency is imported unchanged', async () => {
  const { service, created } = build({ currency: 'GBP' });
  const result = await service.adopt({ storeId: 'store-1', partnerId: 'p1', catalogId: 'c1' });

  assert.equal(result.repriced, 0);
  assert.equal(created[0].priceAmount, '24.50');
  assert.equal(created[0].priceCurrency, 'GBP');
});

test('a line with no title is skipped and counted, not written as an untitled product', async () => {
  const { service, created } = build({
    itemsFor: async () => [
      { id: 'i1', title: '   ', sku: null, priceAmount: null, priceCurrency: null, note: null },
      { id: 'i2', title: 'Linen apron', sku: null, priceAmount: null, priceCurrency: null, note: null },
    ],
  });

  const result = await service.adopt({ storeId: 'store-1', partnerId: 'p1', catalogId: 'c1' });
  assert.equal(result.created, 1);
  assert.equal(result.skipped, 1);
  assert.equal(created.length, 1);
});
