/**
 * Storefront · tests/redirect-removal.test.mjs
 * Deleting a redirect reports whether it deleted one.
 *
 * **B32-001.** `SqlUrlRedirects.remove` carried this promise in its own doc
 * comment: "Returns whether anything was removed, so the endpoint can 404
 * rather than report success for an id in someone else's store." It did the
 * opposite. It ran the soft-delete, then asked whether the row was still
 * findable, and returned true when it was not:
 *
 *     await writer.execute(update)              // touches 0 rows if not mine
 *     return (await this.findById(id)) === null // not findable → true
 *
 * An id belonging to another store is not findable in mine, so it returned
 * **true**. So did an id that never existed. The service above it does throw
 * `not_found` on false, and the controller does map that to 404 — the wiring
 * was right the whole way up, and this one line at the bottom meant the branch
 * could never be taken. A merchant deleting someone else's redirect, or a
 * mistyped id, got `200 {removed: true}` for a deletion that never happened.
 *
 * The adapter reports affected rows, so the answer is now the write's own
 * result rather than a second query's guess.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { withRequestContext, storefrontContext } from '../../../dist/core/tenant-context/index.js';
import { SqlUrlRedirects } from '../../../dist/storefront/infrastructure/sql-redirects.js';

const STORE = 'store_1';

/** A recorder whose writes report `affectedRows`, as a real driver's do. */
function recorder(affectedRows) {
  const seen = [];
  return {
    seen,
    executor: {
      async query(sql, parameters) {
        seen.push({ sql, parameters });
        return [];
      },
      async execute(sql, parameters) {
        seen.push({ sql, parameters });
        return { affectedRows };
      },
    },
  };
}

const remove = (affectedRows) => {
  const { seen, executor } = recorder(affectedRows);
  const redirects = new SqlUrlRedirects(executor, mysqlDialect);
  return withRequestContext(storefrontContext(STORE), () => redirects.remove('red_1')).then(
    (removed) => ({ removed, seen }),
  );
};

test('removing a redirect that is not there reports false', async () => {
  /**
   * The regression, and the direction that matters: **false**, so the service
   * throws `not_found` and the endpoint answers 404. Reporting success for a
   * deletion that did not happen is worse than an error — the merchant stops
   * looking.
   */
  const { removed } = await remove(0);
  assert.equal(removed, false);
});

test('removing a redirect that is there reports true', async () => {
  const { removed } = await remove(1);
  assert.equal(removed, true);
});

test('the answer comes from the write, not from a second query', async () => {
  /**
   * One statement. The old version issued a second SELECT to decide what the
   * first had done, which is both a round trip and — because the SELECT was
   * scoped to the caller's store — the reason the answer was wrong.
   */
  const { seen } = await remove(1);
  assert.equal(seen.length, 1, seen.map((s) => s.sql).join('\n'));
  assert.match(seen[0].sql, /^UPDATE/);
});

test('the delete is scoped to the caller’s store and to live rows', async () => {
  const { seen } = await remove(1);

  assert.match(seen[0].sql, /`store_id` = \?/, seen[0].sql);
  assert.ok(seen[0].parameters.includes(STORE), JSON.stringify(seen[0].parameters));
  // Already-deleted rows are not deleted again, or a second delete would report
  // success and reset the tombstone's date.
  assert.match(seen[0].sql, /`deleted_at` IS NULL/, seen[0].sql);
});
