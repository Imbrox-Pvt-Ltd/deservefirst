/**
 * Web · tests/theme-editor-list.test.mjs
 * The editor's list and keys: where a dragged row lands, what is offered when
 * a section is full, and which key does what on which keyboard.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { source } from './mount.mjs';

const { placeAt } = source('components/theme-editor/use-reorder.ts');
const { SHORTCUTS, shortcutFor, shortcutKeys } = source('components/theme-editor/shortcuts.ts');
const { hasRoom } = source('components/theme-editor/SectionTree.tsx');
const { partLabel } = source('components/theme-editor/types.ts');
const { isThemeEditor } = source('components/theme-editor/EditorFrame.tsx');

const press = (key, held = {}, inText = false) =>
  shortcutFor({ key, code: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...held }, inText);

test('a dragged row lands between the middles of the others', () => {
  const others = [20, 60, 100];
  assert.deepEqual([0, 30, 70, 500].map((y) => placeAt(others, y)), [0, 1, 2, 3]);
});

test('the keys work with either command key, and redo has both of its ways', () => {
  assert.equal(press('z', { metaKey: true }), 'undo');
  assert.equal(press('z', { ctrlKey: true }), 'undo');
  assert.equal(press('Z', { metaKey: true, shiftKey: true }), 'redo');
  assert.equal(press('y', { ctrlKey: true }), 'redo');
  assert.equal(press('ArrowDown', { shiftKey: true }), 'next');
  assert.equal(press('ArrowDown'), null);
  assert.equal(press('Delete', { shiftKey: true }), 'remove');
});

test('a French keyboard writes slash and digits with Shift, and they still work', () => {
  assert.equal(press('/', { ctrlKey: true, shiftKey: true }), 'help');
  assert.equal(press('&', { ctrlKey: true, metaKey: true, code: 'Digit1' }), 'sections');
});

test('while a text is written only Save and the list of keys are heard', () => {
  assert.equal(press('s', { metaKey: true }, true), 'save');
  assert.equal(press('/', { metaKey: true }, true), 'help');
  for (const [key, held] of [['z', { metaKey: true }], ['Z', { metaKey: true, shiftKey: true }], ['Backspace', { shiftKey: true }], ['ArrowUp', { shiftKey: true }]]) {
    assert.equal(press(key, held, true), null, key);
  }
});

test('no two actions share a key', () => {
  const written = SHORTCUTS.flatMap(({ keys }) => keys.map(([, keysOf]) => shortcutKeys(keysOf, true).join('')));
  assert.equal(new Set(written).size, written.length);
});

test('a full section, or a block at its limit, offers no more', () => {
  const schema = { name: 'S', max_blocks: 3, blocks: [{ type: 'price', limit: 1 }, { type: 'text' }] };
  assert.equal(hasRoom(schema, [], 'price'), true);
  assert.equal(hasRoom(schema, [{ id: 'a', type: 'price', settings: {} }], 'price'), false);
  assert.equal(hasRoom(schema, [{ id: 'a', type: 'price', settings: {} }], 'text'), true);
  assert.equal(hasRoom(schema, ['a', 'b', 'c'].map((id) => ({ id, type: 'text', settings: {} })), 'text'), false);
});

test('a given name comes first, and a key of the theme’s is no name', () => {
  assert.equal(partLabel({ type: 'x', name: 'Ours' }, 'Theirs'), 'Ours');
  assert.equal(partLabel({ type: 'x', name: 't:sections.x' }, 'Theirs'), 'Theirs');
  assert.equal(partLabel({ type: 'x' }), 'x');
});

test('only the editor has the window to itself', () => {
  assert.equal(isThemeEditor('/store/shop/themes/t1/editor'), true);
  assert.equal(isThemeEditor('/store/shop/themes'), false);
});

test('a text for inside a heading is kept without its paragraph, and nothing written is nothing', () => {
  const { toInline } = source('components/theme-editor/RichSetting.tsx');
  assert.equal(toInline('<p>Hello <em>you</em></p>'), 'Hello <em>you</em>');
  assert.equal(toInline('<p>One</p>\n<p>Two</p>'), 'One<br>Two');
  assert.equal(toInline('<p><br></p>'), '');
});
