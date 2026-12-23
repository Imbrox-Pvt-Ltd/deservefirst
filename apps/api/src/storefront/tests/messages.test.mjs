/**
 * Storefront · tests/messages.test.mjs
 * Triaging a contact message, and the write that could not be verified.
 *
 * The test that earns its place is the last one. A cross-tenant status change
 * never touched the row — the `store_id` in the WHERE clause saw to that — but
 * it REPORTED SUCCESS, because `query` returns rows and MySQL answers an UPDATE
 * with a header. Reading `affectedRows` off an array is `undefined`, so the
 * zero-row check never fired.
 *
 * Nothing leaked. The answer was simply a lie, which is its own kind of bug: a
 * caller marks a message spam, is told it worked, and it is still in the inbox.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SqlMessageStatus } from '../../../dist/storefront/infrastructure/index.js';
import { Query } from '../../../dist/core/query/index.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { storefrontManifest } from '../../../dist/storefront/storefront.manifest.js';
import { catalogManifest } from '../../../dist/modules/catalog/catalog.manifest.js';
import { contentManifest } from '../../../dist/modules/content/content.manifest.js';
import { filesManifest } from '../../../dist/modules/files/files.manifest.js';
import { moduleRecorder } from '../../core/query/tests/support/module-recorder.mjs';
import { storefrontContext, withRequestContext } from '../../../dist/core/tenant-context/index.js';

/**
 * The service takes the Query Adapter, and the adapter is built the way the
 * server builds it.
 *
 * `contact_messages` is store-scoped, and this file used to say so itself —
 * `storeScopedTables: ['contact_messages']` written beside the double. That is
 * a restated list, which cannot disagree with the schema because it never
 * consults it, and it is half of what let B31-002 reach a running server.
 * `moduleRecorder` derives the list from the storefront MANIFEST and runs every
 * statement through the real QueryGuard, so the tenant predicate this file
 * asserts on is now a property of the declaration rather than of the test
 * agreeing with itself (B31-004 / B32-006).
 */
const statusService = (recorder) => new SqlMessageStatus(recorder.query);

/** A recorder whose writes report the affected count the test wants. */
function executor({ affectedRows }) {
  /**
   * Catalog and content are registered because the storefront manifest declares
   * them as dependencies and `seal()` refuses an unmet one — the same refusal
   * the server makes at boot, kept rather than worked around.
   */
  const recorder = moduleRecorder(
    [storefrontManifest, catalogManifest, contentManifest, filesManifest],
    mysqlDialect,
    { affectedRows },
  );
  // `calls` keeps the shape the assertions below already use: `params`, not
  // `parameters`. Renaming them would have been churn for its own sake.
  return {
    query: recorder.query,
    get calls() {
      return recorder.calls.map((call) => ({ sql: call.sql, params: call.parameters }));
    },
  };
}

const inStore = (storeId, work) => withRequestContext(storefrontContext(storeId), work);

test('a status change scopes to the store from the context', async () => {
  /**
   * An id arrives straight from a URL and is not a permission. The store comes
   * from the context, which the transport set from the resolved host.
   */
  const db = executor({ affectedRows: 1 });
  const service = statusService(db);

  const result = await inStore('store_1', () => service.setStatus('msg_1', 'read'));

  assert.deepEqual(result, { id: 'msg_1', status: 'read' });
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].sql, /store_id/, 'the update must be store-scoped');
  // The tenant is bound because the ADAPTER added it — nothing in the service
  // names a store any more.
  assert.ok(db.calls[0].params.includes('store_1'), db.calls[0].params);
  assert.ok(db.calls[0].params.includes('msg_1'), db.calls[0].params);
});

test('a change that matched nothing is reported, not swallowed', async () => {
  /**
   * The bug this pins. Zero rows means either no such message or one belonging
   * to another store — and reporting success for either tells a merchant they
   * filed something they did not.
   */
  const service = statusService(executor({ affectedRows: 0 }));

  await assert.rejects(
    () => inStore('store_1', () => service.setStatus('msg_from_elsewhere', 'spam')),
    /**
     * `status`, not `statusCode`.
     *
     * This assertion used to read `statusCode`, which pinned the wrong
     * contract: the transport decides a response code from `.status`, so an
     * error carrying only `statusCode` was served as a 500 with its message
     * replaced. The test passed and the API answered wrongly — which is why
     * `errors-carry-status` is now a fitness rule rather than a habit.
     */
    (error) => error.status === 404 && /No message with that id/.test(error.message),
  );
});

test('the refusal does not say which of the two reasons it was', async () => {
  // Distinguishing them would let a caller probe for ids that exist elsewhere.
  const service = statusService(executor({ affectedRows: 0 }));
  const error = await inStore('store_1', () => service.setStatus('x', 'read')).catch((e) => e);

  assert.ok(!/other store|another/i.test(error.message), error.message);
});

test('an executor that cannot count is refused outright', async () => {
  /**
   * The same stance the aggregate repository takes: a write you cannot count is
   * a write you cannot verify, so it does not run at all rather than running
   * and guessing.
   */
  /**
   * Built directly rather than through `moduleRecorder`, and that is the point
   * of this one test: it needs a runner that CANNOT count, which the guarded
   * recorder deliberately never produces. The refusal under test comes from
   * `writerFor` inside the adapter, not from scoping.
   */
  const service = new SqlMessageStatus(
    new Query({ query: async () => [] }, mysqlDialect, {
      storeScopedTables: ['contact_messages'],
    }),
  );

  await assert.rejects(
    () => inStore('store_1', () => service.setStatus('msg_1', 'read')),
    /cannot report affected rows/,
  );
});

test('a status change outside a store context is refused by the guard', async () => {
  // There is no storeId to fall back on, and inventing one would be the whole
  // tenant boundary undone.
  const service = statusService(executor({ affectedRows: 1 }));
  await assert.rejects(() => service.setStatus('msg_1', 'read'));
});
