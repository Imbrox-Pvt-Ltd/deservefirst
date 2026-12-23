/**
 * Storefront · tests/linklists.test.mjs
 * A merchant's menu reaches a theme three levels deep, and never as a dead link.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { linklistsScope, loadLinklists } from '../../../dist/storefront/application/linklists.js';
import { createDropContext } from '../../../dist/storefront/domain/index.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';

const item = (title, target, subjectId, children = [], url = '/stored') => ({ title, target, subjectId, url, children });
const reader = (items, targets) => ({
  menus: async () => [{ handle: 'main-menu', title: 'Main', items }],
  offered: async () => ['page'],
  resolve: async (refs) =>
    new Map(refs.flatMap(({ type, id }) => (targets[id] ? [[`${type}:${id}`, targets[id]]] : []))),
});
const THEME = `{% for a in linklists['main-menu'].links %}[{{ a.title }} {{ a.url }}{% if a.current %}!{% endif %}{% for b in a.links %}({{ b.title }} {{ b.url }}{% for c in b.links %}<{{ c.title }} {{ c.url }}>{% endfor %}){% endfor %}]{% endfor %}`;

async function render(items, targets, path = '/', rootPath = '') {
  const context = createDropContext({ currency: 'USD', locale: 'en', baseUrl: 'https://shop.test', rootPath, load: {} });
  const rows = await loadLinklists(reader(items, targets), path);
  return createThemeEngine(defaultContext()).render(THEME, { linklists: linklistsScope(rows, context) });
}

const live = (url) => ({ url, visible: true });
const NESTED = [item('About', 'page', 'p1', [item('Team', 'page', 'p2', [item('Ann', 'page', 'p3')])])];

test('three levels render, at the address each record has now', async () => {
  const out = await render(NESTED, { p1: live('/pages/about'), p2: live('/pages/team'), p3: live('/pages/ann') }, '/pages/about');
  assert.equal(out, '[About /pages/about!(Team /pages/team<Ann /pages/ann>)]');
});

test('an unpublished or deleted page leaves the menu; its live children stay', async () => {
  const targets = { p1: live('/pages/about'), p2: { url: '/pages/team', visible: false }, p3: live('/pages/ann') };
  assert.equal(await render(NESTED, targets), '[About /pages/about(Team #<Ann /pages/ann>)]');
  assert.equal(await render(NESTED, { p1: live('/pages/about') }), '[About /pages/about]');
  assert.equal(await render(NESTED, {}), '');
});

test('a second language keeps its prefix', async () => {
  assert.equal(await render([item('About', 'page', 'p1')], { p1: live('/pages/about') }, '/', '/fr'), '[About /fr/pages/about]');
});

test('a link into a module the store lacks is not drawn', async () => {
  assert.equal(await render([item('Shop', 'collection', 'c1'), item('Home', 'home', null, [], '/')], {}), '[Home /!]');
});

test('an address a merchant typed is safe, and only this site\'s own takes the language', async () => {
  const typed = (url) => render([item('X', 'http', null, [], url)], {}, '/', '/fr');
  assert.equal(await typed('/pages/a'), '[X /fr/pages/a]');
  assert.equal(await typed('https://other.test/a'), '[X https://other.test/a]');
  assert.doesNotMatch(await typed('//other.test/a'), /\/fr/);
  assert.doesNotMatch(await typed('javascript:alert(1)'), /javascript/);
});
