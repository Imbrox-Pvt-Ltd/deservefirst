/**
 * Core · query/tests/support/module-recorder.mjs
 * A recording runner for MODULE tests, holding the rules production holds.
 *
 * **B31-004**, generalised. The storefront's doubles were bare objects with a
 * `query` method while the server's executor is wrapped by the QueryGuard, and
 * the gap between them was wide enough to hold a broken release: 1917 tests
 * passed green while every path on the demo storefront answered 500. A double
 * that is easier to satisfy than production is not a simplification — it is a
 * second implementation with different rules, and tests written against it
 * describe software nobody ships.
 *
 * Two rules, both taken from the same place the server takes them:
 *
 *   1. the scoped-table list comes from the module MANIFESTS, so a test cannot
 *      pass against a list that has drifted from the schema; and
 *   2. every statement goes through a real `QueryGuard`, so a read that loses
 *      its tenant predicate fails here rather than in production.
 *
 * Nothing here restates which tables carry a `store_id`. A restated list is
 * exactly what was wrong in B31-002, and repeating it in the tests would mean
 * the tests agreed with the bug.
 * Layer: tests.
 */

import { ModuleRegistry } from '../../../../../dist/core/module-registry/registry.js';
import { Query } from '../../../../../dist/core/query/index.js';
import {
  QueryGuard,
  guardExecutor,
} from '../../../../../dist/core/tenant-context/query-guard.js';

/**
 * A registry over the manifests a test names, plus anything they depend on.
 *
 * Dependencies are resolved by the caller passing them: `seal()` refuses an
 * unmet one, which is the same refusal the server makes at boot and worth
 * keeping rather than working around.
 */
function registryOf(manifests) {
  const registry = new ModuleRegistry();
  for (const manifest of manifests) registry.register(manifest);
  registry.seal();
  return registry;
}

/**
 * A runner that records statements, refuses unscoped ones, and hands back a
 * `Query` built the way the composition root builds it.
 *
 * `rows` is either an array returned for every read, or a function of the call
 * index for the multi-statement paths. `affectedRows` is what writes report.
 */
export function moduleRecorder(manifests, dialect, { rows = [], affectedRows = 1 } = {}) {
  const registry = registryOf(manifests);
  const storeScopedTables = registry.storeScopedTables();
  const organizationScopedTables = registry.organizationScopedTables?.() ?? [];

  const guard = new QueryGuard({ storeScopedTables, enforce: true });

  const calls = [];
  let index = 0;

  const recorder = {
    async query(sql, parameters) {
      calls.push({ sql, parameters });
      const at = index;
      index += 1;
      return typeof rows === 'function' ? (rows(at) ?? []) : rows;
    },
    async execute(sql, parameters) {
      calls.push({ sql, parameters });
      index += 1;
      /**
       * How many rows the write touched, which several callers need to control:
       * 0 is how an optimistic lock loses, how a single-use claim loses, and
       * how a delete reports that there was nothing of yours to delete.
       */
      return { affectedRows };
    },
  };

  const runner = guardExecutor(recorder, guard);
  const query = new Query(runner, dialect, { storeScopedTables, organizationScopedTables });

  return { calls, runner, query, storeScopedTables };
}
