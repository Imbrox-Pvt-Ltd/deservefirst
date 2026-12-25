/**
 * Web · tests/links-and-menus.test.mjs
 * What leads somewhere is a link, an open menu can be left, and Settings has a
 * frame of its own.
 *
 * The frame, the list and the settings rail here are the kit's own, drawn to
 * markup for the links and mounted for the menu.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { act, element, mount, one, source, text } from './mount.mjs';

const require = createRequire(import.meta.url);
const kit = (path) => source(`../../packages/ui/src/${path}`);
const { renderToStaticMarkup } = require('react-dom/server');
const { AdminFrame } = kit('components/AdminFrame');
const { ListScreen } = kit('templates/ListScreen');
const { SettingsScreen, SettingsRow } = kit('templates/SettingsScreen');
const { isPlainClick } = kit('components/app-link');

const went = [];
const frame = () =>
  element(AdminFrame, {
    brandName: 'Brand', pathname: '/store/shop/pages', settingsPath: '/store/shop/settings', settingsSelected: false,
    sections: [{ id: 'primary', items: [
      { id: 'pages', label: 'Pages', path: '/store/shop/pages', children: [{ id: 'menus', label: 'Menus', path: '/store/shop/content/menus' }] },
    ] }],
    createOptions: [{ id: 'page', label: 'New page', path: '/store/shop/pages/new' }],
    store: { handle: 'shop', name: 'Shop' }, stores: [{ handle: 'shop', name: 'Shop' }],
    onNavigate: (path) => went.push(path), onSearch() {}, onSwitchStore() {}, onSignOut() {},
  });

const hrefs = (markup) => [...markup.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href);

test('every row of the rail is a link to where it goes', () => {
  const [rail, below] = renderToStaticMarkup(frame()).split('<main');
  assert.deepEqual(hrefs(rail), [
    '#df-content', '/store/shop', '/store/shop/pages', '/store/shop/content/menus', '/store/shop/settings',
  ]);
  assert.deepEqual(hrefs(below), ['/store/shop'], 'Home, in the bar of a phone');
});

test('the first stop of the Tab key leads past the rail to the page', () => {
  const markup = renderToStaticMarkup(frame());
  assert.match(/<(?:a|button|input)\b[^>]*>/.exec(markup)[0], /class="df-skip" href="#df-content"/);
  assert.match(markup, /<main [^>]*id="df-content" tabindex="-1"/);
});

test('a list row is a link in its first cell, and settings rows are links', () => {
  const state = { query: require('@deservefirst/contracts').parseListQuery(new URLSearchParams()) };
  const list = renderToStaticMarkup(element(ListScreen, {
    title: 'Menus', resourceName: { singular: 'menu', plural: 'menus' }, views: [], state,
    connection: { nodes: [{ id: 'm1', title: 'Main menu' }], pageInfo: {} },
    columns: [{ id: 'title', title: 'Title', render: (row) => row.title }, { id: 'id', title: 'Id', render: (row) => row.id }],
    rowHref: (row) => `/menus/${row.id}`, onRowClick() {},
  }));
  assert.deepEqual(hrefs(list), ['/menus/m1']);
  assert.match(list, /href="\/menus\/m1">Main menu<\/a>/);

  const settings = renderToStaticMarkup(element(SettingsScreen, {
    activeSection: 'general', title: 'General', storeName: 'Shop', storeCount: 1, organizationName: 'Org',
    hiddenSections: ['organization-details'], sectionHref: (id) => `/settings/${id}`, listHref: '/settings', onNavigate() {}, onList() {},
  }));
  assert.ok(hrefs(settings).includes('/settings/policies'));
  assert.ok(!hrefs(settings).includes('/settings/organization-details'));
});

test('on a phone the settings list is a screen of its own, and a section leads back to it', () => {
  const at = (listFirst) => renderToStaticMarkup(element(SettingsScreen, {
    activeSection: 'general', title: 'General', storeName: 'Shop', storeCount: 1, organizationName: 'Org', listFirst,
    sectionHref: (id) => `/settings/${id}`, listHref: '/settings', onNavigate() {}, onList() {},
  }));
  assert.match(at(true), /class="df-settings df-settings--list"/);
  assert.match(at(false), /class="df-settings"/);
  assert.match(at(false), /<a (?=[^>]*df-settings__up--narrow)[^>]*href="\/settings"/);
  const css = readFileSync(new URL('../../../packages/ui/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.df-settings--list \.df-settings__body \{ display: none; \}/);
});

test('a list whose rows have no screen offers no link, and one reached from elsewhere leads back', () => {
  const markup = renderToStaticMarkup(element(ListScreen, {
    title: 'Messages', resourceName: { singular: 'message', plural: 'messages' }, views: [],
    state: { query: require('@deservefirst/contracts').parseListQuery(new URLSearchParams()) },
    connection: { nodes: [{ id: 'm1' }], pageInfo: {} }, columns: [{ id: 'id', title: 'Id', render: (row) => row.id }],
    backAction: { content: 'Posts', url: '/posts' },
  }));
  assert.deepEqual(hrefs(markup), ['/posts']);
});

test('a screen that draws its own cells keeps its own link; the others are given one', async () => {
  const { EntityList } = source('components/EntityList.tsx');
  const list = (more) => element(EntityList, {
    title: 'x', handle: 'shop', urlSegment: 'things', resourceName: { singular: 'a', plural: 'b' }, views: [],
    columns: [{ field: 'title', label: 'Title' }], connection: { nodes: [], pageInfo: {} }, ...more,
  });
  const href = async (more) => {
    unmount = await mount(list(more));
    const { rowHref, onRowClick } = one('ListScreen');
    await unmount();
    return [rowHref?.({ id: '1' }), typeof onRowClick];
  };
  assert.deepEqual(await href({}), ['/store/shop/things/1', 'function']);
  assert.deepEqual(await href({ renderers: { title: () => null } }), [undefined, 'function']);
  assert.deepEqual(await href({ rowsOpen: false }), [undefined, 'undefined']);
});

test('the buttons of a menu item take a second line rather than leave the screen', () => {
  const styles = readFileSync(new URL('../../../packages/ui/styles.css', import.meta.url), 'utf8');
  const rule = /\.df-menutree__actions \{([^}]*)\}/.exec(styles)[1];
  assert.match(rule, /flex-wrap: wrap/);
  assert.match(rule, /flex: 0 1 auto/, 'and it may be narrower than its words');
});

test('only a plain click is the application’s; the rest are the browser’s', () => {
  const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  assert.equal(isPlainClick(click), true);
  for (const other of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) {
    assert.equal(isPlainClick({ ...click, ...other }), false);
  }
});

test('a row that names nobody to follow its link leaves it to the browser, as the store list does', () => {
  const click = (props) => {
    const link = SettingsRow({ href: '/enter/shop', name: 'Shop', ...props }).props.children[0];
    let kept = false;
    link.props.onClick({ button: 0, stopPropagation() {}, preventDefault() { kept = true; } });
    return [link.props.href, kept];
  };
  const gone = [];
  assert.deepEqual(click({}), ['/enter/shop', false]);
  assert.deepEqual(click({ onGo: (href) => gone.push(href) }), ['/enter/shop', true]);
  assert.deepEqual(gone, ['/enter/shop']);
});

// --- the menu, with the few parts of an element it needs -----------------------

const proto = Object.getPrototypeOf(document.createElement('div'));
const under = (node) => node.childNodes.flatMap((child) => [child, ...under(child)]);
const reactProps = (node) => node[Object.keys(node).find((key) => key.startsWith('__reactProps'))] ?? {};
const matches = (node, selector) => {
  if (/^\w+$/.test(selector)) return node.nodeName === selector.toUpperCase();
  const [, name, how, value] = /^\[([\w-]+)(\^?=)"(.+)"\]$/.exec(selector);
  const own = String(reactProps(node)[name] ?? '');
  return how === '=' ? own === value : own.startsWith(value);
};
Object.assign(proto, {
  querySelectorAll(selector) { return under(this).filter((node) => node.nodeType === 1 && matches(node, selector)); },
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
  contains(node) { return node === this || under(this).includes(node); },
  focus() { document.activeElement = this; },
  showModal() { this.open = true; },
  close() { this.open = false; },
  select() {},
});

let unmount = async () => {};
afterEach(() => unmount());
const className = (node) => String(reactProps(node).className ?? '');
const storeButton = () => under(document.body).find((node) => className(node) === 'df-store');
const openStores = async () => {
  unmount = await mount(frame());
  await act(() => reactProps(storeButton()).onClick());
  assert.ok(text().includes('All stores'));
};

test('Escape closes the store menu and gives the focus back to its button', async () => {
  await openStores();
  assert.equal(reactProps(document.activeElement).role, 'menuitem', 'the menu took the focus');
  await act(() => document.emit('keydown', { key: 'Escape' }));
  assert.ok(!text().includes('All stores'));
  assert.equal(document.activeElement, storeButton());
});

test('a press outside closes it, and one inside does not', async () => {
  await openStores();
  await act(() => document.emit('pointerdown', { target: document.activeElement }));
  assert.ok(text().includes('All stores'));
  await act(() => document.emit('pointerdown', { target: document.body }));
  assert.ok(!text().includes('All stores'));
});

test('a heading puts its rows away, except the one somebody is on', async () => {
  const items = ['one', 'two'].map((id) => ({ id, label: `Row ${id}`, path: `/store/shop/${id}` }));
  const at = (pathname) => element(AdminFrame, {
    ...frame().props, pathname, sections: [{ id: 'channels', label: 'Channels', items }],
  });
  unmount = await mount(at('/store/shop/two'));
  const heading = () => under(document.body).find((node) => className(node) === 'df-nav__toggle');
  assert.equal(reactProps(heading())['aria-expanded'], true);
  await act(() => reactProps(heading()).onClick());
  assert.equal(reactProps(heading())['aria-expanded'], false);
  assert.ok(!text().includes('Row one'));
  assert.ok(text().includes('Row two'), 'where they are stays in sight');
  await act(() => reactProps(heading()).onClick());
  assert.ok(text().includes('Row one'));
});

// --- Settings in the frame -----------------------------------------------------

test('Settings folds the navigation and opens a column with a way out and the person', () => {
  const person = { name: 'Ada Example', email: 'ada@shop.test', path: '/account' };
  const inside = renderToStaticMarkup(element(AdminFrame, { ...frame().props, settingsSelected: true, pathname: '/store/shop/settings/general', person }));
  assert.match(inside, /^<div class="df-shell df-shell--folded df-shell--settings">/);
  const column = inside.slice(inside.indexOf('df-setcol'), inside.indexOf('<main'));
  assert.deepEqual(hrefs(column), ['/store/shop', '/account']);
  assert.match(column, /Ada Example.*ada@shop\.test/);
  assert.ok(!renderToStaticMarkup(frame()).includes('df-setcol'));
});

test('General is headed by the store itself; a page inside a section leads back to that section', () => {
  const draw = (more) => renderToStaticMarkup(element(SettingsScreen, {
    activeSection: 'general', title: 'General', storeName: 'Shop', storeCount: 1, organizationName: 'Org',
    sectionHref: (id) => `/settings/${id}`, listHref: '/settings', onNavigate() {}, onList() {}, ...more,
  }));
  assert.match(draw({ storeHeading: true }), /<h1 class="df-settings__title">Shop<\/h1>/);
  assert.match(
    draw({ title: 'Contact', parent: { title: 'General', href: '/settings/general', onGo() {} } }),
    /<a (?=[^>]*class="df-settings__up")[^>]*href="\/settings\/general".*<h1 class="df-settings__title">Contact/,
  );
});

test('what can be created is found in the search', async () => {
  unmount = await mount(frame());
  const at = (match) => under(document.body).find((node) => className(node).split(' ').includes(match) || node.nodeName === match);
  await act(() => reactProps(at('df-find-button')).onClick());
  const input = under(document.body).find((node) => node.nodeName === 'INPUT');
  await act(() => reactProps(input).onChange({ target: { value: 'new pa' }, currentTarget: { value: 'new pa' } }));
  assert.ok(text().includes('New page'), text());
});

test('of two rows one inside the other, only the nearer is current', async () => {
  const { composeNavigation } = await import('@deservefirst/contracts');
  const type = { section: 'primary', parentId: 'content', position: -1, item: { id: 'recipes', label: 'Recipes', path: `/store/shop/content/metaobjects/r1`, permission: 'content.read' } };
  const currentAt = (pathname) =>
    [...renderToStaticMarkup(element(AdminFrame, {
      brandName: 'B', sections: composeNavigation('shop', [type], new Set(['store.read', 'content.read'])), pathname, store: { handle: 'shop', name: 'Acme' }, stores: [], createOptions: [],
      searchTerm: '', onNavigate() {}, onSearch() {}, onSwitchStore() {}, onSignOut() {}, children: null,
    })).matchAll(/<a[^>]*href="([^"]*)"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="([^"]*)"/g)].map(([, a, b]) => a ?? b);
  const list = `/store/shop/content/metaobjects`;
  assert.deepEqual(currentAt(`${list}/r1/entries/e1`), [`${list}/r1`]);
  assert.deepEqual(currentAt(`${list}/other`), [list]);
});
