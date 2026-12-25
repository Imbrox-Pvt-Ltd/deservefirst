/**
 * Core · list-engine/tests/merged-page.test.mjs
 * Several sources read as one list: every row once, in one order, whichever way
 * the reader goes, and with many rows of the same moment.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mergedPage } from '../../../../dist/core/list-engine/merged-page.js';

/** What `inWindow` asks of a table, on an array. */
const source = (name, rows) => ({
  name,
  async read({ ascending, limit, from }) {
    const sign = ascending ? 1 : -1;
    const compare = (a, b) => sign * (a.at - b.at || (a.id < b.id ? -1 : 1));
    return rows
      .filter((row) => {
        if (!from) return true;
        const further = sign * (row.at - from.at);
        if (further !== 0) return further > 0;
        if (typeof from.ties === 'string') return from.ties === 'all';
        return sign * (row.id < from.ties.id ? -1 : row.id > from.ties.id ? 1 : 0) > 0;
      })
      .sort(compare)
      .slice(0, limit);
  },
});

const row = (id, minute) => ({ id, at: new Date(Date.UTC(2026, 0, 1, 0, minute)) });
const sources = [
  source('a', [row('a1', 1), row('a2', 5), row('a3', 5), row('a4', 9)]),
  source('b', [row('b1', 5), row('b2', 5), row('b3', 7)]),
  source('c', []),
  source('d', [row('d1', 5), row('d2', 0)]),
];

test('forwards and back again, every row once and in the same order', async () => {
  for (const limit of [1, 2, 3, 4, 20]) {
    const pages = [];
    let after = null;
    do {
      const page = await mergedPage(sources, { after, before: null, limit });
      pages.push(page);
      after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (after);
    const seen = pages.flatMap((page) => page.nodes.map(({ id }) => id));
    assert.deepEqual(seen, ['a4', 'b3', 'd1', 'b2', 'b1', 'a3', 'a2', 'a1', 'd2'], `by ${limit}`);
    assert.equal(pages[0].pageInfo.hasPreviousPage, false);

    for (let index = pages.length - 1; index > 0; index -= 1) {
      const back = await mergedPage(sources, { after: null, before: pages[index].pageInfo.startCursor, limit });
      assert.deepEqual(back.nodes, pages[index - 1].nodes, `back to page ${index} by ${limit}`);
      assert.equal(back.pageInfo.hasPreviousPage, index > 1);
      assert.equal(back.pageInfo.hasNextPage, true);
    }
  }
});

test('nothing to read is an empty page, and a cursor nobody made starts at the top', async () => {
  assert.deepEqual((await mergedPage([], { after: null, before: null, limit: 5 })).nodes, []);
  assert.equal((await mergedPage(sources, { after: 'nonsense', before: null, limit: 1 })).nodes[0].id, 'a4');
});
