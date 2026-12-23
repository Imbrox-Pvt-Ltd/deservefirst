/**
 * Core · http/tests/resource-body.test.mjs
 * Writable fields + enum/money coercion from a ResourceDefinition — the binder
 * controllers use so PATCH/create bodies are not hand-spread per field.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseResourceBody, ResourceBodyError } from '../../../../dist/core/http/resource-body.js';

const productLike = {
  name: 'Product',
  entity: 'Product',
  pluralName: 'Products',
  urlSegment: 'products',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'title', type: 'string', required: true, writable: true },
    { name: 'handle', type: 'handle', writable: true },
    { name: 'status', type: 'enum', values: ['draft', 'active', 'archived'], writable: true },
    { name: 'vendor', type: 'string', writable: true },
    { name: 'price', type: 'money', required: true, writable: true },
    { name: 'inventoryQuantity', type: 'integer', filterable: true },
    { name: 'createdAt', type: 'datetime' },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list'],
  permissions: { read: 'catalog.read', write: 'catalog.write' },
};

const parseMoney = (value) => {
  const candidate = value;
  if (!candidate || typeof candidate.amount !== 'string') {
    throw new ResourceBodyError('price', 'bad money');
  }
  return { amount: candidate.amount, currency: candidate.currency };
};

test('patch omits undefined writable fields and ignores non-writable keys', () => {
  const patch = parseResourceBody(
    productLike,
    {
      title: 'Hat',
      status: 'active',
      inventoryQuantity: 99,
      createdAt: '2020-01-01',
      id: 'smuggle',
    },
    { mode: 'patch', parseMoney },
  );

  assert.deepEqual(patch, { title: 'Hat', status: 'active' });
});

test('patch coerces null on optional strings and validates enums', () => {
  const patch = parseResourceBody(
    productLike,
    { vendor: null, status: 'draft' },
    { mode: 'patch', parseMoney },
  );
  assert.deepEqual(patch, { vendor: null, status: 'draft' });

  assert.throws(
    () => parseResourceBody(productLike, { status: 'published' }, { mode: 'patch', parseMoney }),
    (err) => err instanceof ResourceBodyError && /must be one of/.test(err.message),
  );
});

test('create requires money, defaults missing required title to empty string', () => {
  assert.throws(
    () => parseResourceBody(productLike, {}, { mode: 'create', parseMoney }),
    (err) => err instanceof ResourceBodyError && err.field === 'price',
  );

  const created = parseResourceBody(
    productLike,
    { price: { amount: '10.00', currency: 'USD' }, status: 'draft' },
    { mode: 'create', parseMoney },
  );
  assert.equal(created.title, '');
  assert.deepEqual(created.price, { amount: '10.00', currency: 'USD' });
  assert.equal(created.status, 'draft');
  assert.equal('vendor' in created, false);
});
