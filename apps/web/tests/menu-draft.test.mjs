/**
 * Web · tests/menu-draft.test.mjs
 * A menu somebody was building is still there after the tab is gone, and never
 * lands in a menu that was saved meanwhile.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { device } from './device.mjs';
import { act, all, api, asked, called, element, given, mount, one, source, text } from './mount.mjs';

const { MenuEditor } = source('components/MenuEditor.tsx');
const { DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');

const item = (id, title, children = []) => ({ id, title, target: 'home', url: '/', subjectId: null, children });
const MENU = { id: 'm1', version: 1, title: 'Main', handle: 'main', isDefault: false, items: [item('a', 'About', [item('b', 'Team')])], links: [] };

let here;
let leave;
beforeEach(() => {
  here = device();
  api(({ path, body }) => (path.startsWith('/content/menu_link_') ? [] : { ...MENU, ...body, version: 2 }));
});
afterEach(async () => { await leave?.(); leave = null; });

const open = async (menu = MENU, rest = {}) => {
  leave = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' },
    element(MenuEditor, { handle: 'shop', menu, canManage: true, ...rest }))));
  await act(() => {});
};
const crash = async () => { await here.crash(leave); leave = null; };
const field = (label) => one('TextField', (props) => props.label === label);
const button = (words) => all('Button', called(words));
const add = async (title) => {
  await act(() => given((props) => props.className === 'df-menutree__add').onClick());
  await act(() => field('menu.field.label').onChange(title));
  await act(() => field('menu.field.link').onChange('https://example.com/contact'));
  await act(() => one('Modal', (props) => props.open && props.title === 'menu.item.add').primaryAction.onAction());
};
const restore = () => act(() => button('unsaved.device.restore')[0].onClick());

test('an item that was added is offered after the tab died, put back, saved and forgotten', async () => {
  await open();
  await add('Contact');
  await crash();
  await open();
  assert.doesNotMatch(text(), /Contact/);
  await restore();
  assert.match(text(), /About.*Team.*Contact/);
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  const sent = asked.findLast(({ method }) => method === 'PATCH').body;
  assert.deepEqual(sent.items.map(({ title }) => title), ['About', 'Contact']);
  assert.deepEqual(sent.items[0].children.map(({ title }) => title), ['Team']);
  await here.written();
  assert.deepEqual([here.drafts(), button('unsaved.device.restore').length], [0, 0]);
});

test('a menu nobody has saved yet is kept as well', async () => {
  await open(null);
  await act(() => field('menu.field.menuTitle').onChange('Footer'));
  await add('Contact');
  await crash();
  await open(null);
  await restore();
  assert.deepEqual([field('menu.field.menuTitle').value, field('menus.column.handle').value], ['Footer', 'footer']);
  assert.match(text(), /Contact/);
});

test('items that somebody else saved meanwhile stay, and mine can be copied as lines', async () => {
  await open();
  await add('Contact');
  await crash();
  await open({ ...MENU, version: 2, items: [item('z', 'Shop')] });
  assert.match(text(), /unsaved\.device\.behind/);
  assert.equal(button('unsaved.device.restore').length, 0);
  let copied;
  navigator.clipboard = { write: async ([clip]) => { copied = clip; } };
  globalThis.ClipboardItem = class { constructor(parts) { Object.assign(this, parts); } };
  await act(() => button('unsaved.device.copy')[0].onClick());
  assert.equal(await copied['text/plain'].text(), 'menu.items\nAbout (/)\n  Team (/)\nContact (https://example.com/contact)');
  assert.match(text(), /Shop/);
  assert.doesNotMatch(text(), /About/);
});

test('discarding deletes it, and somebody who may only read is offered no way back in', async () => {
  await open();
  await add('Contact');
  await here.written();
  assert.equal(here.drafts(), 1);
  await act(() => one('ContextualSaveBar').discardAction.onAction());
  assert.equal(here.drafts(), 0);
  await add('Contact');
  await crash();
  await open(MENU, { canManage: false });
  assert.match(text(), /unsaved\.device\.locked/);
  assert.equal(button('unsaved.device.restore').length, 0);
});

test('a new menu nobody answered for: look in the list, and try again from the message', async () => {
  const made = { ...MENU, id: 'm2', title: 'Side', handle: 'side', items: [] };
  api(({ method }) => { if (method === 'POST') throw new TypeError('fetch failed'); return []; });
  await open(null);
  await act(() => field('menu.field.menuTitle').onChange('Side'));
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.match(text(), /cms\.create\.notKnown/);
  api(() => made);
  await act(() => button('cms.tryAgain')[0].onClick());
  assert.doesNotMatch(text(), /cms\.create\.notKnown/);
  assert.equal(asked.findLast(({ method }) => method === 'POST').body.title, 'Side');
});
