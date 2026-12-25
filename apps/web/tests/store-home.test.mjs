/**
 * Web · tests/store-home.test.mjs
 * What the first screen of a store shows, by what the modules sent.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { all, element, mount, navigations, source, text } from './mount.mjs';

const { Dashboard } = source('components/Dashboard.tsx');

const card = (id, kind, more) => ({
  id, moduleId: 'm', label: id, description: null, size: 'small', format: 'number', href: null, value: null, unavailable: null, kind, ...more,
});
const step = (id, done = false) => ({ id, label: `step ${id}`, description: null, done, href: `/store/shop/${id}` });
const guide = (...steps) => card('setup', 'checklist', { steps });
const posts = (...titles) => card('recent', 'list', {
  href: '/store/:handle/posts',
  rows: titles.map((title) => ({ id: title, title, status: { label: 'shown', tone: 'success' }, at: null, href: `/store/:handle/posts/${title}` })),
});
const action = card('write', 'action', { href: '/store/:handle/write', icon: 'edit' });

let leave = async () => {};
afterEach(() => leave());
const home = async (widgets) => {
  leave = await mount(element(Dashboard, { handle: 'shop', storeName: 'Shop', widgets }));
};
const buttons = () => all('Button').map(({ url }) => url);

test('a new store is asked where to begin, with at most six steps, and done ones are gone', async () => {
  await home([guide(step('a', true), ...['b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => step(id))), action, posts()]);
  assert.match(text(), /home\.start/);
  assert.deepEqual(buttons(), ['b', 'c', 'd', 'e', 'f', 'g'].map((id) => `/store/shop/${id}`));
  assert.doesNotMatch(text(), /step a|recent/);
});

test('a store with records shows them first, with their way, then what is left to set up', async () => {
  await home([guide(step('a'), step('b')), action, posts('Linen'), card('comments', 'waiting', { value: 2, href: '/store/:handle/comments' }), card('drafts', 'waiting', { value: 0 })]);
  const said = text();
  assert.match(said, /home\.news/);
  assert.ok(said.indexOf('Linen') < said.indexOf('step a'), said);
  assert.match(said, /comments\s*2/);
  assert.doesNotMatch(said, /drafts/, 'nothing waits there');
  assert.ok(buttons().includes('/store/shop/write'));
});

test('a store that is set up has no steps, and says when nothing waits', async () => {
  await home([guide(step('a', true)), posts('Linen'), card('comments', 'waiting', { value: 0 })]);
  assert.doesNotMatch(text(), /home\.left|step a/);
  assert.match(text(), /home\.waiting\.none/);
});

test('a step goes through the application, not by loading the admin again', async () => {
  await home([guide(step('a'))]);
  all('Button')[0].onClick();
  assert.deepEqual(navigations, ['push /store/shop/a']);
});

test('somebody with nothing to see is told so, and a failed read is not called empty', async () => {
  await home([]);
  assert.match(text(), /dashboard\.empty\.title/);
  await leave();
  await home(null);
  assert.match(text(), /dashboard\.failed/);
  assert.doesNotMatch(text(), /dashboard\.empty|home\.news/);
});

test('a card that could not be read says so instead of leaving', async () => {
  await home([card('recent', 'list', { unavailable: 'x' }), card('setup', 'checklist', { unavailable: 'x', steps: null })]);
  assert.equal(text().match(/dashboard\.unavailable/g).length, 2);
});
