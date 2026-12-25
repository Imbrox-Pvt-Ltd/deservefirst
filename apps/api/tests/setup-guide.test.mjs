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

/** Answers each count by the table and the condition it is asked with. */
const guide = (count) =>
  withRequestContext({ storeId: 's1', organizationId: 'o1' }, async () => {
    const executor = {
      query: async (sql, params = []) => {
        const n = sql.toLowerCase().includes('count(') ? count(sql, params) : 0;
        return sql.toLowerCase().includes('count(') ? [{ count: n, total: n, n, aggregate: n }] : [];
      },
    };
    return setupSteps(executor, mysqlDialect, 'shop', async (id) => ['content', 'storefront'].includes(id));
  });
const doneOf = (steps, id) => steps.find((step) => step.id === id)?.done;
const isAbout = (sql, table) => new RegExp(`\\b${table}\\b`).test(sql);

test('the theme and the menus every store starts with are nobody\'s choice', async () => {
  const fresh = await guide((sql) => (isAbout(sql, 'themes') && !sql.includes('version') ? 1 : 0));
  assert.equal(doneOf(fresh, 'choose-design'), false);
  assert.equal(doneOf(fresh, 'add-menu'), false);

  const second = await guide((sql) => (isAbout(sql, 'themes') && !sql.includes('version') ? 2 : 0));
  assert.equal(doneOf(second, 'choose-design'), true, 'a second theme was brought here by somebody');
  const edited = await guide((sql) => (isAbout(sql, 'themes') ? 1 : isAbout(sql, 'menus') ? 1 : 0));
  assert.equal(doneOf(edited, 'choose-design'), true);
  assert.equal(doneOf(edited, 'add-menu'), true);
});

test('a blog begins with a post, its design and its name, and every step says who may take it', async () => {
  const steps = await guide(() => 0);
  assert.deepEqual(steps.slice(0, 5).map((step) => step.id), ['write-post', 'choose-design', 'name-store', 'add-menu', 'add-domain']);
  for (const step of steps) {
    assert.ok(step.permission, `${step.id} is offered to everybody`);
    assert.ok(step.action && step.art, `${step.id} has no button or no picture`);
  }
});
