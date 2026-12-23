/**
 * Storefront · tests/support/guarded-recorder.mjs
 * A recording executor that is subject to the same QueryGuard the server runs.
 *
 * **B31-002 is why this exists.** The storefront's test doubles were bare
 * objects with a `query` method, so every statement they saw was executed no
 * matter what it said. The server's executor is wrapped by `guardExecutor`,
 * which refuses a read of a store-scoped table that carries no tenant
 * predicate. The two disagreed, and the gap between them was wide enough to
 * hold a whole broken release: 1917 tests passed green while every path on the
 * demo storefront answered 500.
 *
 * A double that is easier to satisfy than production is not a simplification —
 * it is a second implementation with different rules, and tests written against
 * it are describing software nobody ships. So the guard comes from the same
 * place the server's does: the module manifests, via `registry.storeScopedTables()`.
 * Nothing here restates which tables carry a `store_id`, because a restated
 * list is the thing that was wrong in the first place.
 * Layer: tests.
 */

import { ModuleRegistry } from '../../../../dist/core/module-registry/registry.js';
import { QueryGuard, guardExecutor } from '../../../../dist/core/tenant-context/query-guard.js';
import { catalogManifest } from '../../../../dist/modules/catalog/catalog.manifest.js';
import { customersManifest } from '../../../../dist/modules/customers/customers.manifest.js';
import { contentManifest } from '../../../../dist/modules/content/content.manifest.js';
import { filesManifest } from '../../../../dist/modules/files/files.manifest.js';
import { inventoryManifest } from '../../../../dist/modules/inventory/inventory.manifest.js';
import { ordersManifest } from '../../../../dist/modules/orders/orders.manifest.js';
import { storefrontManifest } from '../../../../dist/storefront/storefront.manifest.js';

/**
 * The manifests owning the tables a storefront reads. Not every module — a
 * storefront does not read billing — but every one this file's subject touches,
 * so a missing declaration surfaces here rather than in production.
 */
const registry = new ModuleRegistry();
for (const manifest of [
  catalogManifest,
  contentManifest,
  filesManifest,
  // Registered because `orders` declares a dependency on it, and the registry
  // refuses to seal with an unmet one — the same refusal the server makes.
  customersManifest,
  inventoryManifest,
  ordersManifest,
  storefrontManifest,
]) {
  registry.register(manifest);
}
registry.seal();

/** Exposed so a test can assert about the list rather than assume it. */
export const storeScopedTables = registry.storeScopedTables();

const guard = new QueryGuard({ storeScopedTables, enforce: true });

/**
 * Records every statement, and refuses the ones the server would refuse.
 *
 * `rows` is either an array returned for every call, or a function of the call
 * index for the multi-statement paths.
 */
export function guardedRecorder(rows = []) {
  const seen = [];
  let call = 0;

  const executor = {
    async query(sql, parameters) {
      seen.push({ sql, parameters });
      const index = call;
      call += 1;
      return typeof rows === 'function' ? (rows(index) ?? []) : rows;
    },
    async execute(sql, parameters) {
      seen.push({ sql, parameters });
      call += 1;
      return { affectedRows: 1 };
    },
  };

  return { seen, executor: guardExecutor(executor, guard) };
}
