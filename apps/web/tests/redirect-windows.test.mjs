/**
 * Web · tests/redirect-windows.test.mjs
 * A file of redirects is reviewed before it is imported, and a menu link is
 * chosen by its kind first.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, api, asked, element, mount, one, source, text } from './mount.mjs';

const { RedirectImport } = source('components/RedirectImport.tsx');
const { MenuItemDialog } = source('components/MenuItemDialog.tsx');

globalThis.requestAnimationFrame ??= (run) => setTimeout(run, 0);

const pause = (ms) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const primary = () => one('Modal', (props) => props.open).primaryAction;
/** The page's own elements, with what React holds for them. */
const elements = (name, node = document.body) =>
  node.childNodes.flatMap((child) => [
    ...(child.nodeName === name ? [{ said: child.textContent, props: child[Object.keys(child).find((key) => key.startsWith('__reactProps'))] }] : []),
    ...elements(name, child),
  ]);

test('nothing is written before the review has been seen', async () => {
  api(({ body }) => ({
    created: 1, updated: 0, refused: 1,
    rows: [{ line: 2, from: '/a', to: '/b', status: 'created' }, { line: 3, from: '', to: '/c', status: 'refused', reason: 'redirect.rule.homePage' }],
    checked: body.check,
  }));
  const leave = await mount(element(RedirectImport, { handle: 'shop', explain: () => 'no', onClose: () => {} }));
  assert.equal(primary().disabled, true, 'no file yet');

  const file = { name: 'map.csv', text: async () => 'Redirect from,Redirect to\n/a,/b\n,/c\n' };
  await act(() => elements('INPUT')[0].props.onChange({ target: { files: [file], value: '' } }));
  await act(() => primary().onAction());
  const sent = () => asked.filter(({ path }) => path.endsWith('/import')).map(({ body }) => body.check);
  assert.deepEqual(sent(), [true]);
  assert.match(text(), /redirect\.import\.review\.body.*redirect\.import\.count\.refused.*redirect\.rule\.homePage/);

  await act(() => primary().onAction());
  assert.deepEqual(sent(), [true, false]);
  assert.match(text(), /redirect\.import\.finished\.body/);
  await leave();
});

test('a link is a kind first and then one of that kind, and can be taken away', async () => {
  api(({ path }) =>
    path.startsWith('/content/menu_link_kinds')
      ? ['page', 'blog']
      : [{ type: 'page', id: 'p1', title: 'About', url: '/pages/about', visible: true }]);
  const applied = [];
  const leave = await mount(element(MenuItemDialog, { item: null, link: undefined, onApply: (item) => applied.push(item), onClose: () => {} }));
  await pause(0);
  assert.match(text(), /menu\.target\.home.*menu\.target\.search.*menu\.kind\.page.*menu\.kind\.blog/);
  assert.equal(asked.some(({ path }) => path.includes('menu_link_targets')), false, 'no record is read before a kind is chosen');

  const row = (words) => elements('BUTTON').find(({ said }) => said.includes(words)).props;
  await act(() => row('menu.kind.page').onClick());
  await pause(250);
  assert.match(asked.at(-1).path, /type=page/);
  await act(() => row('About').onClick());
  await act(() => primary().onAction());
  assert.deepEqual([applied[0].title, applied[0].subjectId, applied[0].url], ['About', 'p1', '/pages/about']);

  await act(() => one('TextField', (props) => props.label === 'menu.field.link').connectedRight.props.onClick());
  assert.equal(primary().disabled, true);
  await leave();
});
