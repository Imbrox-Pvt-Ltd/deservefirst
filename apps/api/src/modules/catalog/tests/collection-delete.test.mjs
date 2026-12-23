/**
 * Catalog · tests/collection-delete.test.mjs
 * Soft-deleting a collection through the service the HTTP route calls.
 *
 * `CollectionService.delete` has existed since collections were built, and
 * products already expose the same write as `DELETE /products/:id`. Nothing a
 * merchant could call over HTTP deleted a collection, so
 * `DELETE /collections/:id` answered 404 for the route rather than for the
 * record. Soft delete is safe to close: `get` hides a deleted row, the
 * storefront already requires `deleted_at IS NULL`, and the handle stays taken.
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
  productIds: ['prd_1'],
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

function deleteRepository(seed = COLLECTION) {
  let current = { ...seed, productIds: [...seed.productIds] };
  let deleted = false;
  return {
    deleted: () => deleted,
    current: () => current,
    findById: async (id) => (id === current.id && !deleted ? current : null),
    list: async () => ({ nodes: [], pageInfo: {} }),
    takenHandles: async () => new Set(),
    softDelete: async (id) => {
      if (id === current.id) deleted = true;
    },
  };
}

test('a deleted collection is no longer readable', async () => {
  const repository = deleteRepository();
  const emitted = [];
  const service = new CollectionService(repository, toolkit(emitted), 'store_1');

  await service.delete(COLLECTION.id);

  assert.equal(repository.deleted(), true);
  await assert.rejects(() => service.get(COLLECTION.id), /No collection/);
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].type, 'catalog.collection.updated');
  assert.equal(emitted[0].payload.collectionId, COLLECTION.id);
  assert.equal(emitted[0].payload.handle, 'staff-picks');
});

test('a collection in another store is refused before it is deleted', async () => {
  const repository = deleteRepository();
  const service = new CollectionService(repository, toolkit(), 'store_1');

  await assert.rejects(() => service.delete('col_somebody_else'), /No collection/);
  assert.equal(repository.deleted(), false);
  assert.equal((await service.get(COLLECTION.id)).id, COLLECTION.id);
});

test('a service that cannot delete REFUSES rather than reporting success', async () => {
  const service = new CollectionService(
    {
      findById: async (id) => (id === COLLECTION.id ? COLLECTION : null),
      list: async () => ({ nodes: [], pageInfo: {} }),
      takenHandles: async () => new Set(),
    },
    toolkit(),
    'store_1',
  );

  await assert.rejects(() => service.delete(COLLECTION.id));
});
