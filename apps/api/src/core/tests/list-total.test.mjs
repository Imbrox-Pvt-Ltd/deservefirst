/**
 * Core · tests/list-total.test.mjs
 * A list says how many there are, not how many fitted on the page.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseListQuery } from '@deservefirst/contracts';

import { ListEngine } from '../../../dist/core/list-engine/list-engine.js';

const resource = {
  entity: 'Page',
  module: 'content',
  fields: [
    { name: 'title', type: 'string', sortable: true, searchable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
};

/** A table of `stored` rows. Counts come back as Postgres sends them. */
function table(stored) {
  const asked = [];
  const executor = {
    query: async (sql) => {
      const counting = /count\(/i.test(sql);
      asked.push(counting ? 'count' : 'page');
      if (counting) return [{ total: String(stored) }];
      return Array.from({ length: Math.min(stored, 3) }, (_, index) => ({ id: `p${index}`, created_at: index }));
    },
  };
  const total = async (search) => {
    asked.length = 0;
    const query = parseListQuery(new URLSearchParams(search));
    const list = await new ListEngine(executor).listForStore('s1', { resource, tableName: 'pages', query });
    return [list.totalCount, asked.join(' ')];
  };
  return total;
}

test('the total is every page’s, and is counted only when asked for and not already known', async () => {
  const many = table(61);
  assert.deepEqual(await many('limit=2&total=true'), [61, 'page count']);
  assert.deepEqual(await many('limit=2'), [undefined, 'page']);
  assert.deepEqual(await table(2)('limit=50&total=true'), [2, 'page']);
});
