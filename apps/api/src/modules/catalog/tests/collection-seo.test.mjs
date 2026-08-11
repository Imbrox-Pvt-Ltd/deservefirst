/**
 * Catalog · tests/collection-seo.test.mjs
 * A collection's search listing, and the boundary it must not cross.
 *
 * **B42-003.** `Collection` has declared `seo: true` since it was written, so
 * the toolkit provisioned `collections_seo` and the storefront has read it
 * since Batch 41 — and nothing on the platform could put a row in it. Unlike
 * B41-005 there was no dead control here: the feature was simply absent, which
 * is why Batch 42 dated it rather than half-building it.
 *
 * What is worth testing is not that the two methods exist. It is that reaching
 * a satellite table keyed by a guessable owner id still requires owning the
 * collection, and that a service with nowhere to save says so.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { EMPTY_SEO } from '../../../../dist/core/entity-toolkit/index.js';
import { CollectionService } from '../../../../dist/modules/catalog/application/index.js';

const COLLECTION = {
  id: 'col_1',
  handle: 'linen',
  title: 'Linen',
  description: 'Everything we make in linen.',
  type: 'manual',
  match: 'all',
  conditions: [],
  exclusions: [],
  productIds: [],
  sortOrder: 'manual',
  version: 1,
};

const repository = () => ({
  findById: async (id) => (id === COLLECTION.id ? COLLECTION : null),
  list: async () => ({ nodes: [], pageInfo: {} }),
  takenHandles: async () => new Set(),
});

const toolkit = () => ({
  slugify: (value) => value.toLowerCase().replace(/\s+/g, '-'),
  disambiguate: (base) => base,
  newId: () => 'col_new',
  recordTimeline: async () => {},
  emit: async () => {},
});

function seoPort() {
  const rows = new Map();
  return {
    rows,
    get: async (ownerId) => rows.get(ownerId) ?? EMPTY_SEO,
    put: async (ownerId, fields) => {
      rows.set(ownerId, fields);
    },
  };
}

const fields = (over = {}) => ({
  title: 'Linen clothing, made in Portland',
  description: 'Shirts and trousers cut from Belgian linen.',
  canonicalUrl: null,
  ogImageUrl: null,
  noIndex: false,
  noFollow: false,
  ...over,
});

test('a saved listing is stored against the collection', async () => {
  const port = seoPort();
  const service = new CollectionService(repository(), toolkit(), 'store_1', port);

  const saved = await service.saveSeo(COLLECTION.id, fields());

  assert.equal(saved.title, 'Linen clothing, made in Portland');
  assert.equal(port.rows.get(COLLECTION.id)?.description, 'Shirts and trousers cut from Belgian linen.');
});

test('a collection with no listing reads as empty, not as null', async () => {
  const service = new CollectionService(repository(), toolkit(), 'store_1', seoPort());
  assert.deepEqual(await service.seoFor(COLLECTION.id), EMPTY_SEO);
});

test('a collection in another store is refused before its listing is touched', async () => {
  /**
   * `get` first, deliberately — the same order the product and page services
   * use. `collections_seo` is keyed by owner id with no other guard, so a read
   * or a write that skipped the collection would be a way across the store
   * boundary through the satellite table.
   */
  const port = seoPort();
  const service = new CollectionService(repository(), toolkit(), 'store_1', port);

  await assert.rejects(() => service.seoFor('col_somebody_else'));
  await assert.rejects(() => service.saveSeo('col_somebody_else', fields()));
  assert.equal(port.rows.size, 0, 'nothing was written for a collection we do not own');
});

test('a service with nowhere to save REFUSES rather than reporting success', async () => {
  /**
   * **B42-002, third writer.** The rule lives in `core/entity-toolkit/seo.ts`
   * now precisely so this assertion is the same one for products, pages,
   * collections and posts — the page service still had the forgiving version
   * when this batch started, because Batch 42 fixed the instance rather than
   * the rule.
   */
  const service = new CollectionService(repository(), toolkit(), 'store_1');

  await assert.rejects(
    () => service.saveSeo(COLLECTION.id, fields()),
    (error) => error.status === 500,
  );
});
