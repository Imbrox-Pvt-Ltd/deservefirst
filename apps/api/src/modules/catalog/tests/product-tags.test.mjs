/**
 * Catalog · tests/product-tags.test.mjs
 * Reading and replacing a product's tags through the service the HTTP routes call.
 *
 * The storefront has evaluated tag conditions and counted tag facets against
 * `products_tags` since those drops were written, and the import has written
 * the table since Batch 44. Nothing a merchant could call over HTTP did either,
 * so a Sale collection stayed empty unless somebody imported a CSV, and a
 * product PATCH that included `tags` answered 200 and stored none of them.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { ProductService } from '../../../../dist/modules/catalog/application/index.js';

const PRODUCT = {
  id: 'prd_1',
  handle: 'linen-shirt',
  title: 'Linen Shirt',
  description: '<p>Soft and breathable.</p>',
  status: 'active',
  version: 1,
};

const toolkit = () => ({
  slugify: (value) => value.toLowerCase().replace(/\s+/g, '-'),
  recordTimeline: async () => {},
  emit: async () => {},
});

/** A repository that stores tags in memory, the way the SQL adapter stores rows. */
function taggedRepository() {
  const tags = new Map();
  return {
    tags,
    findById: async (id) => (id === PRODUCT.id ? PRODUCT : null),
    list: async () => ({ nodes: [], pageInfo: {} }),
    setTags: async (productId, next) => {
      tags.set(
        productId,
        [...new Set(next.map((tag) => String(tag).trim()).filter((tag) => tag !== ''))],
      );
    },
    tagsFor: async (productId) => tags.get(productId) ?? [],
  };
}

test('tags written for a product are the tags read back', async () => {
  const repository = taggedRepository();
  const service = new ProductService(repository, toolkit(), 'store_1');

  await service.setTags(PRODUCT.id, ['Sale', ' Winter ', '']);
  assert.deepEqual(await service.tagsFor(PRODUCT.id), ['Sale', 'Winter']);
});

test('replacing tags drops the ones the merchant removed', async () => {
  const repository = taggedRepository();
  const service = new ProductService(repository, toolkit(), 'store_1');

  await service.setTags(PRODUCT.id, ['Sale', 'Winter']);
  await service.setTags(PRODUCT.id, ['Clearance']);
  assert.deepEqual(await service.tagsFor(PRODUCT.id), ['Clearance']);
});

test('a product in another store is refused before its tags are touched', async () => {
  const repository = taggedRepository();
  const service = new ProductService(repository, toolkit(), 'store_1');

  await assert.rejects(() => service.tagsFor('prd_somebody_else'));
  await assert.rejects(() => service.setTags('prd_somebody_else', ['Sale']));
  assert.equal(repository.tags.size, 0, 'nothing was written for a product we do not own');
});

test('a service that cannot store tags REFUSES rather than reporting success', async () => {
  /**
   * The same shape as B42-002. A missing writer that returned quietly would
   * let the route answer 200 with the merchant's list and leave `products_tags`
   * empty — which is exactly how the Sale collection stayed empty.
   */
  const service = new ProductService(
    {
      findById: async (id) => (id === PRODUCT.id ? PRODUCT : null),
      list: async () => ({ nodes: [], pageInfo: {} }),
    },
    toolkit(),
    'store_1',
  );

  await assert.rejects(
    () => service.setTags(PRODUCT.id, ['Sale']),
    (error) => error.status === 500,
  );
  await assert.rejects(
    () => service.tagsFor(PRODUCT.id),
    (error) => error.status === 500,
  );
});
