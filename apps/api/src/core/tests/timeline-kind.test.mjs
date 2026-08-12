/**
 * Core · tests/timeline-kind.test.mjs
 * The toolkit records the kind of entry it was ASKED for (**B51-001**).
 *
 * This test exists because of how the last one failed. The service test asserts
 * that `ProductService.comment` passes `kind: 'comment'` to the toolkit — which
 * it does, and which proves nothing about whether the toolkit uses it.
 * Reverting `recordTimeline` to derive the kind from the change count left all
 * sixty-five tests green while every comment was written to the table as
 * `system`, and the panel would have shown a merchant's own note as something
 * the platform did.
 *
 * That is the third time in six batches that a falsification passed because the
 * test sat one layer above the defect (B46-003, B47-003). So this one is at the
 * layer that writes the row: a real `createToolkitPorts` over a recording
 * executor, asserting the value that reaches the INSERT.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { createToolkitPorts } from '../../../dist/core/entity-toolkit/index.js';
import { EventBus } from '../../../dist/core/event-bus/event-bus.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import {
  storefrontContext,
  withRequestContext,
} from '../../../dist/core/tenant-context/index.js';

/** Records every statement, so the test can read what would have been written. */
function recorder() {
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
        return { affectedRows: 1 };
      },
    },
  };
}

const record = async (input) => {
  const { seen, executor } = recorder();
  const ports = createToolkitPorts({
    executor,
    events: new EventBus(),
    dialect: mysqlDialect,
    ownerEntity: 'Product',
  });

  await withRequestContext(storefrontContext('store_1'), () => ports.recordTimeline(input));
  return seen[seen.length - 1];
};

test('an explicit kind is the kind that is written', async () => {
  /**
   * **The falsification this file exists for.** With the caller's kind ignored,
   * a merchant's note lands as `system` and the screen shows their own words as
   * something the platform did.
   */
  const statement = await record({
    ownerId: 'prd_1',
    message: 'Checked against the sample.',
    changes: [],
    kind: 'comment',
  });

  assert.ok(
    statement.parameters.includes('comment'),
    `expected "comment" among ${JSON.stringify(statement.parameters)}`,
  );
  assert.ok(!statement.parameters.includes('system'));
});

test('with no kind asked for, the old rule still decides', async () => {
  /**
   * The compatibility half: everything the platform records about itself passes
   * no kind, and `change` when fields moved / `system` otherwise is right for
   * all of it.
   */
  const system = await record({ ownerId: 'prd_1', message: 'created this product', changes: [] });
  assert.ok(system.parameters.includes('system'));

  const change = await record({
    ownerId: 'prd_1',
    message: 'made 1 change',
    changes: [{ field: 'title', from: 'a', to: 'b' }],
  });
  assert.ok(change.parameters.includes('change'));
});
