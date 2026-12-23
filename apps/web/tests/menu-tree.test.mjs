/**
 * Web · tests/menu-tree.test.mjs
 * Moving menu items never loses one, and never makes a fourth level.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MENU_MAX_DEPTH, landing, moveRow, stepRow, toRows, toTree, typedAddress,
} from '../lib/menu-tree.ts';

const item = (id, ...children) => ({ id, title: id, target: 'home', url: '/', subjectId: null, children });
const TREE = [item('a', item('a1', item('a1x')), item('a2')), item('b'), item('c', item('c1'))];
const shape = (rows) => rows.map((row) => `${row.depth}${row.item.id}`).join(' ');
const step = (id, direction, tree = TREE) => {
  const rows = toRows(tree);
  const next = stepRow(rows, rows.findIndex((row) => row.item.id === id), direction);
  return next && shape(next);
};

test('a tree survives being flattened and rebuilt', () => {
  assert.deepEqual(toTree(toRows(TREE)), TREE);
});

test('up and down pass a whole neighbour and stay inside the parent', () => {
  assert.equal(step('b', 'up'), '1b 1a 2a1 3a1x 2a2 1c 2c1');
  assert.equal(step('a', 'down'), '1b 1a 2a1 3a1x 2a2 1c 2c1');
  assert.equal(step('b', 'down'), '1a 2a1 3a1x 2a2 1c 2c1 1b');
  assert.equal(step('a1', 'down'), '1a 2a2 2a1 3a1x 1b 1c 2c1');
  assert.equal(step('a2', 'down'), null);
  assert.equal(step('a1', 'up'), null);
});

test('right nests under the item above, left moves out after the parent', () => {
  assert.equal(step('b', 'in'), '1a 2a1 3a1x 2a2 2b 1c 2c1');
  assert.equal(step('a2', 'in'), '1a 2a1 3a1x 3a2 1b 1c 2c1');
  assert.equal(step('a', 'in'), null);
  assert.equal(step('a1', 'out'), '1a 2a2 1a1 2a1x 1b 1c 2c1');
  assert.equal(step('b', 'out'), null);
});

test('a fourth level is refused, counting what the item carries', () => {
  assert.equal(step('a1x', 'in'), null);
  assert.equal(step('b', 'in', [item('a'), item('b', item('b1', item('b1x')))]), null);
});

test('every possible drop keeps every item and the depth limit', () => {
  const rows = toRows(TREE);
  const ids = rows.map((row) => row.item.id).sort();
  for (let from = 0; from < rows.length; from += 1) {
    for (let to = 0; to <= rows.length; to += 1) {
      for (let depth = -1; depth <= 5; depth += 1) {
        const next = moveRow(rows, from, to, depth);
        if (!next) continue;
        const rebuilt = toRows(toTree(next));
        assert.equal(shape(rebuilt), shape(next), 'the list is a real tree');
        assert.deepEqual(rebuilt.map((row) => row.item.id).sort(), ids);
        assert.ok(Math.max(...rebuilt.map((row) => row.depth)) <= MENU_MAX_DEPTH);
      }
    }
  }
});

test('a drop between a parent and its child joins that parent', () => {
  assert.deepEqual(landing(toRows(TREE), 4, 1, 1), { to: 1, depth: 2 });
});

test('only addresses that are safe to follow can be typed', () => {
  for (const good of ['#', 'https://example.com/a', 'mailto:hi@example.com']) assert.equal(typedAddress(good), good);
  for (const bad of ['javascript:alert(1)', 'about us', 'mailto:', '//x', '']) assert.equal(typedAddress(bad), null);
});
