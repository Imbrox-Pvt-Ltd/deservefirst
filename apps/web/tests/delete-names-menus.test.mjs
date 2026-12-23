/**
 * Web · tests/delete-names-menus.test.mjs
 * A delete says which menus lead to what is being deleted.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, api, asked, element, mount, refuse, source, text } from './mount.mjs';

const { ConfirmDelete } = source('components/content/ConfirmDelete.tsx');
const item = (target, subjectId, children = []) => ({ target, subjectId, children });
const menus = [
  { title: 'Main menu', items: [item('home', null), item('blog', 'b1', [item('page', 'g1'), item('page', 'g2')])] },
  { title: 'Footer menu', items: [item('page', 'g1'), item('blog', 'g1')] },
  { title: 'Sale', items: [item('page', 'g2')] },
];

const dialog = async (target, id, answer) => {
  api(answer);
  const props = { open: true, title: '', body: 'body', linked: { target, id }, run() {}, onClose() {}, onDone() {} };
  const leave = await mount(element(ConfirmDelete, props));
  await act(() => {});
  const said = text();
  await leave();
  return said;
};

test('the items are counted at every level, and the menus named', async () => {
  assert.equal(await dialog('page', 'g1', () => menus), 'bodycms.delete.menuItems {"count":2,"menus":"Main menu, Footer menu"}');
  assert.equal(await dialog('blog', 'b1', () => menus), 'bodycms.delete.menuItem {"count":1,"menus":"Main menu"}');
  assert.equal(await dialog('article', 'g1', () => menus), 'body');
});

test('menus that cannot be read are not taken for no menus', async () => {
  assert.equal(await dialog('page', 'g1', () => { throw refuse(403); }), 'bodycms.delete.menuItems.unknown');
});

test('nothing is asked before the dialog opens', async () => {
  api(() => menus);
  const leave = await mount(element(ConfirmDelete, { open: false, title: '', body: '', linked: { target: 'page', id: 'g1' }, run() {}, onClose() {}, onDone() {} }));
  await act(() => {});
  assert.deepEqual(asked, []);
  await leave();
});
