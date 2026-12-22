/**
 * Auth · tests/generic-resource-scope.test.mjs
 * Identity's entities do not all live on the store boundary, and the generic
 * read surface only knows how to scope ones that do.
 *
 * **B82-018.** `GET /auth/users` and `GET /auth/users/:id` answered 500 —
 * `Unknown column 'store_id' in 'WHERE'` — from the day they were declared.
 * `bindResources` gave every resource declaring `rest: true` a list and a get
 * endpoint, and `GenericReader` injects `store_id = ?` into every statement it
 * builds. `users` is `scope: 'platform'` and has never had a `store_id`: a user
 * is one global row per email, reached through `memberships`. Three siblings
 * answered 500 for the same reason — `/auth/partners` (platform) and
 * `/auth/stores` and `/auth/business-entities` (organization).
 *
 * These tests are about the SCOPE being read, not about those four URLs. The
 * last one proves it by flipping one entity's declared scope and nothing else:
 * if the binding stopped depending on scope, that test fails while an
 * assertion naming `users` would still pass.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { bindResources } from '../../../dist/core/http/generic-list.js';
import { authManifest } from '../../../dist/auth/auth.manifest.js';

/** The smallest thing `bindResources` reads: one enabled module. */
const registryOf = (manifest) => ({ enabled: () => [{ manifest, enabled: true }] });

const scopeOf = (manifest, entityName) =>
  manifest.entities.find((entity) => entity.name === entityName)?.scope ?? 'store';

test('no identity resource off the store boundary is given a generic endpoint', () => {
  const bound = bindResources(registryOf(authManifest));

  const offBoundary = authManifest.resources
    .filter((resource) => resource.api.rest)
    .filter((resource) => scopeOf(authManifest, resource.entity) !== 'store')
    .map((resource) => resource.urlSegment);

  // If this is empty the test proves nothing, so say so rather than pass.
  assert.ok(
    offBoundary.length > 0,
    'the auth manifest should still declare REST resources off the store boundary',
  );

  for (const segment of offBoundary) {
    assert.equal(
      bound.has(`auth:${segment}`),
      false,
      `/auth/${segment} is bound to the store-scoped generic reader, which would ` +
        'ask its table for a store_id it does not have',
    );
  }
});

test('the store-scoped identity resources are still bound', () => {
  const bound = bindResources(registryOf(authManifest));

  const onBoundary = authManifest.resources
    .filter((resource) => resource.api.rest)
    .filter((resource) => scopeOf(authManifest, resource.entity) === 'store')
    .map((resource) => resource.urlSegment);

  for (const segment of onBoundary) {
    assert.equal(bound.has(`auth:${segment}`), true, `/auth/${segment} should still be served`);
  }
});

test('every binding names a table the reader can actually scope', () => {
  const bound = bindResources(registryOf(authManifest));
  const byTable = new Map(authManifest.entities.map((entity) => [entity.tableName, entity]));

  for (const binding of bound.values()) {
    const entity = byTable.get(binding.tableName);
    assert.ok(entity, `${binding.tableName} is not declared by the module that bound it`);
    assert.equal(
      entity.scope ?? 'store',
      'store',
      `${binding.tableName} is bound but is not store-scoped`,
    );
  }
});

/**
 * The falsifier: scope is what decides, not the entity's name.
 *
 * `User` is the entity the defect was found on, so it is the one moved — and
 * moving it to the store boundary is the ONLY change. If the binding went back
 * to ignoring scope, the first test here would fail; if it instead grew a list
 * of segment names to exclude, this one would.
 */
test('the same resource binds once its entity declares the store boundary', () => {
  const asStoreScoped = {
    ...authManifest,
    entities: authManifest.entities.map((entity) =>
      entity.name === 'User' ? { ...entity, scope: 'store' } : entity,
    ),
  };

  assert.equal(bindResources(registryOf(authManifest)).has('auth:users'), false);
  assert.equal(bindResources(registryOf(asStoreScoped)).has('auth:users'), true);
});
