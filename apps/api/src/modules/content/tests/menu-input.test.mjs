/**
 * Content · tests/menu-input.test.mjs
 * A malformed menu item is refused by name.
 * Layer: content (tests).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assertMenuValid, readMenuItems } from '../../../../dist/modules/content/domain/index.js';

const item = (over = {}) => ({ id: 'a', title: 'Home', target: 'home', ...over });
const refused = (items, field) =>
  assert.throws(
    () => readMenuItems(items),
    (error) => {
      assert.deepEqual([error.status, error.field, error.reason, error.params], [422, field, 'menu.error.itemInvalid', { field }]);
      return true;
    },
  );

test('the refusal names the item and the field', () => {
  refused([item({ id: undefined })], 'items[0].id');
  refused([item(), item({ id: 7 })], 'items[1].id');
  refused([item({ title: undefined })], 'items[0].title');
  refused([item({ target: 'constructor' })], 'items[0].target');
  refused([item({ url: {} })], 'items[0].url');
  refused([item({ subjectId: 4 })], 'items[0].subjectId');
  refused([item({ children: 'none' })], 'items[0].children');
  refused([item({ children: [item({ id: '' })] })], 'items[0].children[0].id');
  for (const entry of [null, 'text', []]) refused([entry], 'items[0]');
});

test('what may be left out is filled in', () => {
  assert.deepEqual(readMenuItems([item()]), [{ ...item(), url: '', subjectId: null, children: [] }]);
});

test('a menu nested without end is refused as too deep, not followed', () => {
  let nested = item({ id: 'x0', url: '/' });
  for (let depth = 1; depth < 20_000; depth += 1) nested = item({ id: `x${depth}`, url: '/', children: [nested] });
  const items = readMenuItems([nested]);
  assert.throws(() => assertMenuValid({ id: 'm', title: 'M', handle: 'm', items, version: 1 }), (error) => error.status === 422);
});
