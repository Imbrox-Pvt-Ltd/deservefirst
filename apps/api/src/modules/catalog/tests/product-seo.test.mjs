/**
 * Catalog · tests/product-seo.test.mjs
 * Saving a product's search listing, and refusing to pretend.
 *
 * **B41-005.** The product screen has shown a SEO panel since it was written —
 * with a live preview built by the server from core's own fallback rules — and
 * it saved nowhere. A merchant typed, watched the preview update, pressed save,
 * and lost it. Batch 41 made the storefront READ `products_seo`; this is the
 * other half.
 *
 * The test worth reading first is the last one. Writing this batch, the first
 * version of `saveSeo` did `if (this.seo) await this.seo.put(…)` and returned
 * the fields either way — so a service built without a satellite table answered
 * **200 with the merchant's text and stored nothing**. That is the same defect
 * one layer down, and it survived a live PATCH returning 200: only checking the
 * database found it. A service that cannot do the thing must say so.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { EMPTY_SEO } from '../../../../dist/core/entity-toolkit/index.js';
import { ProductService } from '../../../../dist/modules/catalog/application/index.js';

const PRODUCT = {
  id: 'prd_1',
  handle: 'linen-shirt',
  title: 'Linen Shirt',
  description: '<p>Soft and breathable.</p>',
  status: 'active',
  version: 1,
};

/** A repository that knows one product, and a toolkit that does nothing. */
const repository = () => ({
  findById: async (id) => (id === PRODUCT.id ? PRODUCT : null),
  list: async () => ({ nodes: [], pageInfo: {} }),
});

const toolkit = () => ({
  slugify: (value) => value.toLowerCase().replace(/\s+/g, '-'),
  recordTimeline: async () => {},
  emit: async () => {},
});

/** A SEO port that records what it was asked to store. */
function seoPort(initial = EMPTY_SEO) {
  const rows = new Map();
  if (initial !== EMPTY_SEO) rows.set(PRODUCT.id, initial);
  return {
    rows,
    get: async (ownerId) => rows.get(ownerId) ?? EMPTY_SEO,
    put: async (ownerId, fields) => {
      rows.set(ownerId, fields);
    },
  };
}

const fields = (over = {}) => ({
  title: 'Linen Shirt — Portland-made',
  description: 'A lightweight linen shirt cut in Portland.',
  canonicalUrl: null,
  ogImageUrl: null,
  noIndex: false,
  noFollow: false,
  ...over,
});

test('a saved listing is stored against the product', async () => {
  const port = seoPort();
  const service = new ProductService(repository(), toolkit(), 'store_1', port);

  const saved = await service.saveSeo(PRODUCT.id, fields());

  assert.equal(saved.title, 'Linen Shirt — Portland-made');
  assert.equal(port.rows.get(PRODUCT.id)?.description, 'A lightweight linen shirt cut in Portland.');
});

test('a product with no listing reads as empty, not as null', async () => {
  const service = new ProductService(repository(), toolkit(), 'store_1', seoPort());
  assert.deepEqual(await service.seoFor(PRODUCT.id), EMPTY_SEO);
});

test('a product in another store is refused before its listing is touched', async () => {
  /**
   * `get` first, deliberately. The satellite table is keyed by owner id and an
   * id is guessable, so reading or writing one without proving the product is
   * this store's would be a way to reach across the boundary through a table
   * that has no other guard.
   */
  const port = seoPort();
  const service = new ProductService(repository(), toolkit(), 'store_1', port);

  await assert.rejects(() => service.seoFor('prd_somebody_else'));
  await assert.rejects(() => service.saveSeo('prd_somebody_else', fields()));
  assert.equal(port.rows.size, 0, 'nothing was written for a product we do not own');
});

test('a canonical URL that is not a URL is refused', async () => {
  const port = seoPort();
  const service = new ProductService(repository(), toolkit(), 'store_1', port);

  await assert.rejects(
    () => service.saveSeo(PRODUCT.id, fields({ canonicalUrl: 'not a url' })),
    (error) => error.status === 422 && error.pointer === 'canonicalUrl',
  );
  assert.equal(port.rows.size, 0, 'a refused save writes nothing');
});

test('a long title is allowed, because a search engine truncates rather than errors', async () => {
  /**
   * The advisory limit is what `buildSeoPreview` warns about; it is not a
   * refusal. Blocking it would be the platform overruling a merchant about
   * their own copy. What IS refused is an amount of text that means something
   * pasted a document into the field.
   */
  const port = seoPort();
  const service = new ProductService(repository(), toolkit(), 'store_1', port);

  await assert.doesNotReject(() => service.saveSeo(PRODUCT.id, fields({ title: 'x'.repeat(120) })));
  await assert.rejects(
    () => service.saveSeo(PRODUCT.id, fields({ title: 'x'.repeat(601) })),
    (error) => error.status === 422,
  );
});

test('a service with nowhere to save REFUSES rather than reporting success', async () => {
  /**
   * **B42-002**, and the reason this file exists in the shape it does.
   *
   * `productServiceFor` is constructed in two places; wiring only one left the
   * ROUTES without a satellite table. The first version of `saveSeo` treated a
   * missing port as "nothing to do" and returned the fields, so the PATCH
   * answered **200 with the merchant's text** and the table stayed empty. The
   * live response looked correct — only the database disagreed.
   *
   * A 500 is the honest answer: the merchant's edit did not happen, and a
   * surface that says otherwise is B41-005 all over again.
   */
  const service = new ProductService(repository(), toolkit(), 'store_1');

  await assert.rejects(
    () => service.saveSeo(PRODUCT.id, fields()),
    (error) => error.status === 500,
  );
});
