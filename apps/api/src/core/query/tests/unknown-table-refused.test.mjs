/**
 * Core · query/tests/unknown-table-refused.test.mjs
 * A table the adapter has never heard of is refused, not quietly unscoped.
 *
 * **B32-002**, and it exists because of **B31-002**. The adapter injects a
 * tenant predicate for tables listed as scoped and, until now, treated every
 * other table as needing none. That made two very different things look
 * identical in the source:
 *
 *   - `table('sessions')` — platform-wide on purpose, no tenant exists; and
 *   - `table('products')` — store-scoped, and somebody forgot the list.
 *
 * The second is a cross-tenant read. It reached a running server in Batch 31
 * across twelve tables at once, and what stopped it was the QueryGuard one
 * layer down: every storefront page answered 500 rather than leaking. The
 * boundary held, but the adapter should never have produced those statements,
 * and "something below will catch it" is not a design — the guard only knows
 * the tables the manifests declare, so a table nobody declared anywhere is
 * unscoped in both layers at once.
 *
 * The fix is an asymmetry rather than a check. Opting out is a word a reviewer
 * can see and argue with; omission is invisible and reads as correct. So one
 * compiles and the other does not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Query, QueryAdapterError } from '../../../../dist/core/query/index.js';
import { mysqlDialect } from '../../../../dist/core/list-engine/dialect.js';
import {
  withRequestContext,
  storefrontContext,
} from '../../../../dist/core/tenant-context/index.js';

const STORE = 'store_1';

const adapter = () =>
  new Query({ query: async () => [], execute: async () => ({ affectedRows: 1 }) }, mysqlDialect, {
    storeScopedTables: ['gift_cards'],
    organizationScopedTables: ['business_entities'],
  });

const inStore = (body) => withRequestContext(storefrontContext(STORE), body);

test('an undeclared table is refused', async () => {
  await inStore(async () => {
    assert.throws(() => adapter().table('products'), QueryAdapterError);
  });
});

test('the refusal names the table and both ways out', async () => {
  /**
   * The message is the whole value of failing here rather than at the database.
   * Whoever hits it is one line from either answer, and choosing wrong is a
   * tenant boundary — so it must not be a bare "unknown table".
   */
  await inStore(async () => {
    try {
      adapter().table('products');
      assert.fail('expected a refusal');
    } catch (error) {
      assert.match(error.message, /"products"/, error.message);
      assert.match(error.message, /scoped-table list/, error.message);
      assert.match(error.message, /scope: "none"/, error.message);
    }
  });
});

test('a declared store-scoped table is injected, as before', async () => {
  await inStore(async () => {
    const statement = adapter().table('gift_cards').toSelect();
    assert.match(statement.sql, /`store_id` = \?/, statement.sql);
    assert.deepEqual(statement.parameters, [STORE]);
  });
});

test('a declared organisation-scoped table is injected too', async () => {
  /**
   * Both lists count as "declared". An org-scoped table refused for want of a
   * STORE would be the same bug wearing a different column name.
   */
  await withRequestContext({ organizationId: 'org_1' }, async () => {
    const statement = adapter().table('business_entities').toSelect();
    assert.match(statement.sql, /`organization_id` = \?/, statement.sql);
    assert.deepEqual(statement.parameters, ['org_1']);
  });
});

test('`scope: none` still works, and is the only way through', async () => {
  await inStore(async () => {
    const statement = adapter().table('products', { scope: 'none' }).toSelect();
    assert.ok(!statement.sql.includes('store_id'), statement.sql);
  });
});

test('a declared table with no tenant in context still refuses, differently', async () => {
  /**
   * Two distinct refusals, and they must not be confused. "I do not know if
   * this table is tenanted" is a bug in the repository; "this table IS tenanted
   * and nothing said which tenant" is a bug in the caller. Collapsing them into
   * one message would send the next reader to the wrong file.
   */
  assert.throws(() => adapter().table('gift_cards'), /nothing in this request said which one/);
  assert.throws(() => adapter().table('products'), /not declared scoped/);
});

test('the refusal happens at construction, before any statement runs', async () => {
  /**
   * `table()` throws rather than `get()`. A builder that could be constructed
   * and then refused would let the mistake travel — assigned to a field, passed
   * to a helper — and surface far from the line that made it.
   */
  await inStore(async () => {
    let ran = false;
    const runner = {
      query: async () => {
        ran = true;
        return [];
      },
      execute: async () => ({ affectedRows: 1 }),
    };
    const query = new Query(runner, mysqlDialect, { storeScopedTables: ['gift_cards'] });

    assert.throws(() => query.table('products'));
    assert.equal(ran, false, 'nothing reached the database');
  });
});
