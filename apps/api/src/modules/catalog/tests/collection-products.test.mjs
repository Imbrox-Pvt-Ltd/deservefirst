/**
 * Catalog · tests/collection-products.test.mjs
 * Replacing a manual collection's members through the service the HTTP route calls.
 *
 * The storefront has listed a manual collection from `product_ids` since those
 * drops were written, and the import has written that column since Batch 44.
 * Nothing a merchant could call over HTTP did either, so Staff picks stayed
 * empty unless somebody imported a CSV, and `PUT /collections/:id/products`
 * answered 404. A write that named a product this store does not have used to
 * succeed, and the storefront then listed a member it could not load.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { CollectionService } from '../../../../dist/modules/catalog/application/index.js';

const COLLECTION = {
  id: 'col_1',
  handle: 'staff-picks',
  title: 'Staff picks',
  description: '',
  type: 'manual',
  match: 'all',
  conditions: [],
  exclusions: [],
  productIds: [],
  sortOrder: 'manual',
  version: 1,
};

const toolkit = (emitted = []) => ({
  slugify: (value) => value.toLowerCase().replace(/\s+/g, '-'),
  disambiguate: (base) => base,
  newId: () => 'col_new',
  recordTimeline: async () => {},
  emit: async (type, payload) => {
    emitted.push({ type, payload });
  },
});

/** Live products in this store, the way the product repository answers `existingIds`. */
const liveProducts = (...ids) => ({
  existingIds: async (wanted) => new Set(wanted.filter((id) => ids.includes(id))),
});

const STORE_PRODUCTS = liveProducts('prd_1', 'prd_2', 'prd_3');

function serviceFor(repository, emitted = [], products = STORE_PRODUCTS) {
  return new CollectionService(
    repository,
    toolkit(emitted),
    'store_1',
    undefined,
    undefined,
    undefined,
    products,
  );
}

/** A repository that stores the collection in memory, the way the SQL adapter stores a row. */
function memberRepository(seed = COLLECTION) {
  let current = { ...seed, productIds: [...seed.productIds] };
  return {
    current: () => current,
    findById: async (id) => (id === current.id ? current : null),
    list: async () => ({ nodes: [], pageInfo: {} }),
    takenHandles: async () => new Set(),
    update: async (collection, expectedVersion) => {
      if (current.version !== expectedVersion) {
        throw Object.assign(new Error('stale'), { name: 'StaleWriteError', status: 409 });
      }
      current = { ...collection, productIds: [...collection.productIds] };
      return current;
    },
  };
}

test('members written for a collection are the members read back', async () => {
  const repository = memberRepository();
  const emitted = [];
  const service = serviceFor(repository, emitted);

  const saved = await service.setProducts({
    id: COLLECTION.id,
    expectedVersion: 1,
    productIds: ['prd_1', 'prd_2', 'prd_1'],
  });

  assert.deepEqual(saved.productIds, ['prd_1', 'prd_2']);
  assert.deepEqual((await service.get(COLLECTION.id)).productIds, ['prd_1', 'prd_2']);
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].type, 'catalog.collection.updated');
  assert.equal(emitted[0].payload.collectionId, COLLECTION.id);
  assert.equal(emitted[0].payload.handle, 'staff-picks');
});

test('replacing members drops the ones the merchant removed', async () => {
  const repository = memberRepository({ ...COLLECTION, productIds: ['prd_1', 'prd_2'], version: 2 });
  const service = serviceFor(repository);

  const saved = await service.setProducts({
    id: COLLECTION.id,
    expectedVersion: 2,
    productIds: ['prd_3'],
  });

  assert.deepEqual(saved.productIds, ['prd_3']);
  assert.deepEqual(repository.current().productIds, ['prd_3']);
});

test('an automated collection refuses manual members', async () => {
  const repository = memberRepository({
    ...COLLECTION,
    type: 'automated',
    conditions: [{ field: 'tag', operator: 'equals', value: 'Sale' }],
  });
  const service = serviceFor(repository);

  await assert.rejects(
    () =>
      service.setProducts({
        id: COLLECTION.id,
        expectedVersion: 1,
        productIds: ['prd_1'],
      }),
    /automated/,
  );
  assert.deepEqual(repository.current().productIds, []);
});

test('a collection in another store is refused before its members are touched', async () => {
  const repository = memberRepository();
  const service = serviceFor(repository);

  await assert.rejects(() =>
    service.setProducts({
      id: 'col_somebody_else',
      expectedVersion: 1,
      productIds: ['prd_1'],
    }),
  );
  assert.deepEqual(repository.current().productIds, []);
});

test('a product that is not in this store is refused, and the members stay as they were', async () => {
  const repository = memberRepository({ ...COLLECTION, productIds: ['prd_1'], version: 2 });
  const service = serviceFor(repository);

  await assert.rejects(
    () =>
      service.setProducts({
        id: COLLECTION.id,
        expectedVersion: 2,
        productIds: ['prd_1', 'prd_not_in_this_store'],
      }),
    /not in this store/,
  );
  assert.deepEqual(repository.current().productIds, ['prd_1']);
  assert.equal(repository.current().version, 2);
});

test('a member whose product was deleted is dropped, and does not block the save', async () => {
  const repository = memberRepository({ ...COLLECTION, productIds: ['prd_gone', 'prd_1'], version: 2 });
  const saved = await serviceFor(repository).setProducts({
    id: COLLECTION.id,
    expectedVersion: 2,
    productIds: ['prd_gone', 'prd_1', 'prd_2'],
  });
  assert.deepEqual(saved.productIds, ['prd_1', 'prd_2']);
});

test('a service that cannot store members REFUSES rather than reporting success', async () => {
  /**
   * The same shape as B42-002. A missing writer that returned quietly would
   * let the route answer 200 with the merchant's list and leave `product_ids`
   * empty — which is exactly how Staff picks stayed empty.
   */
  const service = new CollectionService(
    {
      findById: async (id) => (id === COLLECTION.id ? COLLECTION : null),
      list: async () => ({ nodes: [], pageInfo: {} }),
      takenHandles: async () => new Set(),
    },
    toolkit(),
    'store_1',
    undefined,
    undefined,
    undefined,
    STORE_PRODUCTS,
  );

  await assert.rejects(() =>
    service.setProducts({
      id: COLLECTION.id,
      expectedVersion: 1,
      productIds: ['prd_1'],
    }),
  );
});

test('a service that cannot verify members REFUSES rather than storing unchecked ids', async () => {
  /**
   * **B42-002, membership.** A missing lookup that stored the ids anyway
   * would let `PUT /collections/:id/products` answer 200 with a product this
   * store does not have.
   */
  const repository = memberRepository();
  const service = new CollectionService(repository, toolkit(), 'store_1');

  await assert.rejects(
    () =>
      service.setProducts({
        id: COLLECTION.id,
        expectedVersion: 1,
        productIds: ['prd_1'],
      }),
    (error) => error.status === 500,
  );
  assert.deepEqual(repository.current().productIds, []);
});
