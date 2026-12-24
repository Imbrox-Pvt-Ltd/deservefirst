/**
 * Storefront · tests/editor-names.test.mjs
 * Names given to sections and blocks, and a second copy of a block.
 *
 * A theme brought from elsewhere may carry names already. They were dropped by
 * the first save, whatever had been changed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyEdit, openDocument, serialiseDocument } from '../../../dist/storefront/domain/index.js';

const schemas = {
  schemaFor: (type) =>
    type === 'columns'
      ? { name: 'Columns', settings: [], blocks: [{ type: 'column', limit: 2, settings: [{ type: 'text', id: 'title' }] }] }
      : undefined,
};
const PATH = 'templates/index.json';
const file = JSON.stringify({
  sections: {
    one: {
      type: 'columns',
      name: 'Our promises',
      settings: {},
      blocks: { a: { type: 'column', name: 'Delivery', settings: { title: 'Fast' } } },
      block_order: ['a'],
    },
  },
  order: ['one'],
});
let id = 0;
const opened = () => ({ templatePath: PATH, version: 1, ...openDocument(PATH, file) });
const edit = (document, action) =>
  applyEdit(document, { action, expectedVersion: document.version }, schemas, () => `new${(id += 1)}`);
const saved = (document) => JSON.parse(serialiseDocument(document)).sections.one;

test('names a theme came with survive an edit of something else', () => {
  const now = saved(edit(opened(), { kind: 'toggle_section', sectionId: 'one', disabled: true }));
  assert.equal(now.name, 'Our promises');
  assert.equal(now.blocks.a.name, 'Delivery');
});

test('a section and a block are renamed, on one line, and never to nothing', () => {
  const section = edit(opened(), { kind: 'rename', sectionId: 'one', name: '  Why\nus ' });
  assert.equal(saved(section).name, 'Why us');
  const block = edit(section, { kind: 'rename', sectionId: 'one', blockId: 'a', name: 'Shipping' });
  assert.equal(saved(block).blocks.a.name, 'Shipping');
  assert.equal(saved(block).name, 'Why us');
  assert.throws(() => edit(opened(), { kind: 'rename', sectionId: 'one', name: '  ' }), { code: 'invalid' });
  assert.throws(() => edit(opened(), { kind: 'rename', sectionId: 'one', blockId: 'x', name: 'A' }), { code: 'not_found' });
});

test('undo brings names back', () => {
  const before = opened();
  const renamed = edit(before, { kind: 'rename', sectionId: 'one', name: 'Other' });
  const back = edit(renamed, { kind: 'restore', sections: JSON.parse(JSON.stringify(before.sections)) });
  assert.equal(saved(back).name, 'Our promises');
  assert.equal(saved(back).blocks.a.name, 'Delivery');
});

test('a copy of a block stands after it with an id of its own, within the limit', () => {
  const twice = edit(opened(), { kind: 'duplicate_block', sectionId: 'one', blockId: 'a' });
  const now = saved(twice);
  assert.equal(now.block_order.length, 2);
  assert.equal(now.block_order[0], 'a');
  assert.deepEqual(now.blocks[now.block_order[1]], now.blocks.a);
  assert.throws(() => edit(twice, { kind: 'duplicate_block', sectionId: 'one', blockId: 'a' }), { code: 'limit_reached' });
});
