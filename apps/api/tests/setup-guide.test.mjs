/**
 * apps/api · tests/setup-guide.test.mjs
 * The guide on Home leads to opening the store, and ticks it when it is open.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mysqlDialect } from '../dist/core/list-engine/dialect.js';
import { setupSteps } from '../dist/core/platform/setup-guide.js';
import { withRequestContext } from '../dist/core/tenant-context/index.js';

const steps = (state, modules) => {
  const asked = [];
  const executor = {
    query: async (sql, params = []) => {
      asked.push([sql, params]);
      const rows = sql.includes('storefront_access') && params.includes(state) ? 1 : 0;
      return sql.toLowerCase().includes('count(') ? [{ count: rows, total: rows, n: rows, aggregate: rows }] : [];
    },
  };
  return withRequestContext({ storeId: 's1', organizationId: 'o1' }, async () => ({
    steps: await setupSteps(executor, mysqlDialect, 'shop', async (id) => modules.includes(id)),
    asked: asked.filter(([sql]) => sql.includes('storefront_access')),
  }));
};
const opening = (found) => found.steps.find((step) => step.id === 'open-store');

test('a private store is asked, last, to open, where that is done', async () => {
  const found = await steps('private', ['content', 'storefront']);
  assert.equal(found.steps.at(-1).id, 'open-store');
  assert.equal(opening(found).done, false);
  assert.equal(opening(found).href, '/store/shop/online_store/preferences#store-access');
  assert.ok(found.asked[0][1].includes('s1'), 'only this store is asked about');
});

test('an open store has done it, and one with no storefront is not asked', async () => {
  assert.equal(opening(await steps('open', ['storefront'])).done, true);
  assert.equal(opening(await steps('private', ['content'])), undefined);
});
