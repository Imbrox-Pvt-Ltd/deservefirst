/**
 * Web · tests/store-elsewhere.test.mjs
 * Another store was opened in another tab: the page of the first one stays, is
 * not drawn with the rights of the second, and never runs in a circle (F20).
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const next = require('next/headers');
const { TextField } = require('@deservefirst/ui');
const { KeepScreen } = source('components/KeepScreen.tsx');
const { EnterAgain, StoreNotOpened } = source('components/EnterAgain.tsx');
const layout = source('app/store/[handle]/layout.tsx').default;

const store = (id, name) => ({ id, handle: id, name, status: 'active', timeZone: 'UTC' });
const session = (storeId, stores = [store('a', 'Shop A'), store('b', 'Shop B')]) => ({
  userId: 'u', storeId, locale: 'en', permissions: ['content.manage', 'content.publish', 'content.definitions.manage'], stores,
});
const PATH = '/store/a/content/articles/r1?tab=x';
const ENTER = `/enter/a?returnPath=${encodeURIComponent(PATH)}`;
const DOCUMENT = { 'sec-fetch-dest': 'document', accept: 'text/html,*/*' };
const kept = { headers: next.headers, cookies: next.cookies };

function request(entries, jar = {}) {
  const set = [];
  next.headers = async () => new Headers({ 'x-df-path': PATH, ...entries });
  next.cookies = async () => ({
    get: (name) => (name in jar ? { name, value: jar[name] } : undefined),
    set: (name, value, options) => { jar[name] = value; set.push({ name, value, options }); },
    delete: (name) => { delete jar[name]; },
  });
  return set;
}
const is = (who) => api(({ path }) => (path === '/auth/session' ? who : []));
const draw = () => layout({ children: 'page', params: Promise.resolve({ handle: 'a' }) });

let leave = async () => {};
beforeEach(() => request({}));
afterEach(async () => { await leave(); leave = async () => {}; Object.assign(next, kept); });

test('drawn again in place: no redirect, the screen is kept, and nothing of either store is read', async () => {
  // What the router sends, with and without the header old browsers lack.
  for (const entries of [{ 'sec-fetch-dest': 'empty', accept: '*/*' }, { accept: '*/*' }]) {
    request(entries, { df_entered: 'a' });
    is(session('b'));
    const drawn = await draw();
    assert.equal(drawn.type, KeepScreen);
    assert.equal(drawn.props.screen, undefined);
    assert.ok(!drawn.props.refused);
    assert.deepEqual(drawn.props.elsewhere, { id: 'a', name: 'Shop A' });
    assert.equal(drawn.props.instead.type, EnterAgain);
    assert.equal(drawn.props.instead.props.to, ENTER);
    assert.deepEqual([...new Set(asked.map(({ path }) => path))], ['/auth/session']);
  }
});

test('opened by its address: through the door once, then a page with a button', async () => {
  for (const entries of [DOCUMENT, { accept: 'text/html' }]) {
    for (const scoped of ['b', null]) {
      request(entries);
      is(session(scoped));
      await assert.rejects(draw(), (error) => error.redirectTo === ENTER);
      request(entries, { df_entered: 'a' });
      const plain = await draw();
      assert.equal(plain.type, StoreNotOpened);
      leave = await mount(plain);
      assert.equal(one('Button').url, ENTER);
      await leave();
      // Entering the other store is no reason to be stopped at this one.
      request(entries, { df_entered: 'b' });
      await assert.rejects(draw(), (error) => error.redirectTo === ENTER);
    }
  }
});

test('the door remembers for a moment which store it opened, and only when it did', async () => {
  const { chooseStore } = source('app/actions/auth.ts');
  let set = request({});
  api(() => ({}));
  assert.equal((await chooseStore('a')).ok, true);
  const mark = set.find(({ name }) => name === 'df_entered');
  assert.equal(mark.value, 'a');
  assert.ok(mark.options.maxAge <= 10 && mark.options.httpOnly);
  set = request({});
  api(() => { throw refuse(403); });
  assert.equal((await chooseStore('a')).ok, false);
  assert.equal(set.find(({ name }) => name === 'df_entered'), undefined);
});

test('somebody who is no longer in the store is sent away as before', async () => {
  for (const entries of [DOCUMENT, { accept: '*/*' }]) {
    request(entries, { df_entered: 'a' });
    is(session('b', [store('b', 'Shop B')]));
    await assert.rejects(draw(), (error) => /^\//.test(error.redirectTo) && !error.redirectTo.startsWith('/enter/'));
  }
});

test('no page with a form is drawn with the rights of the other store', async () => {
  const pages = [
    'content/articles/[id]', 'content/articles/new', 'content/blogs/[id]', 'content/blogs/new', 'content/menus/[id]', 'content/menus/new',
    'content/metaobjects/[id]', 'content/metaobjects/new', 'content/metaobjects/[id]/entries/[entryId]', 'content/metaobjects/[id]/entries/new',
    'pages/[id]', 'pages/new', 'preferences', 'settings/[[...section]]', 'themes/editor', 'content/files',
  ];
  for (const page of pages) {
    is(session('b'));
    const drawn = await source(`app/store/[handle]/${page}/page.tsx`).default({
      params: Promise.resolve({ handle: 'a', id: 'r1', entryId: 'e1', section: ['policies'] }), searchParams: Promise.resolve({}),
    });
    assert.equal(drawn.type, KeepScreen, page);
    assert.equal(drawn.props.screen, undefined, page);
    assert.equal(drawn.props.instead.type, EnterAgain, page);
    assert.deepEqual([...new Set(asked.map(({ path }) => path))], ['/auth/session'], page);
  }
});

test('the store changes while a page is being drawn: kept as well', async () => {
  const { keepOpen } = source('lib/keep-open.tsx');
  const { ErrorState } = source('components/ErrorState.tsx');
  const { apiFetch } = source('lib/api.ts');
  const ask = async () => element('p', null, (await apiFetch('/content/pages')).data);
  for (const page of [() => element(ErrorState, { message: 'error.otherStore' }), ask]) {
    api(({ path }) => {
      if (path === '/auth/session') return session('a');
      throw refuse(409, { code: 'conflict', reason: 'error.otherStore' });
    });
    const drawn = await keepOpen(page)({});
    assert.equal(drawn.type, KeepScreen);
    assert.equal(drawn.props.screen, undefined);
    assert.deepEqual(drawn.props.elsewhere, { id: 'a', name: 'Shop A' });
    assert.equal(drawn.props.instead.props.to, ENTER);
  }
});

test('every page of a store that reads its own data for a form goes through keepOpen', () => {
  const root = new URL('../app/store/[handle]/', import.meta.url);
  const alone = readdirSync(root, { recursive: true }).filter((file) => file.endsWith('page.tsx') && !file.includes('zz-'))
    .filter((file) => /\bKeepScreen\b/.test(readFileSync(new URL(file.split('/').map(encodeURIComponent).join('/'), root), 'utf8')))
    .filter((file) => !/export default keepOpen\(/.test(readFileSync(new URL(file.split('/').map(encodeURIComponent).join('/'), root), 'utf8')));
  assert.deepEqual(alone, []);
});

test('typed text stays under the notice, and going back keeps it', async () => {
  function Form() {
    const [value, setValue] = React.useState('');
    return element(TextField, { label: 'Title', value, onChange: setValue });
  }
  const page = () => element(KeepScreen, { screen: element(Form) });
  let redraw;
  function Open() {
    const [props, setProps] = React.useState({ screen: page() });
    redraw = (following) => act(() => setProps(following));
    return element(KeepScreen, props);
  }
  leave = await mount(element(Open));
  await act(() => one('TextField').onChange('Typed'));
  is(session('b'));
  const away = await draw();
  await redraw(away.props);
  assert.equal(one('TextField').value, 'Typed');
  assert.equal(one('Banner').title, 'session.elsewhere.title');
  assert.equal(all('Spinner').length, 0, 'and it does not leave by itself');

  request({});
  api(() => { throw refuse(403, { reason: 'access.denied.permissionMissing', params: { permission: 'x' } }); });
  await act(() => one('Banner').action.onAction());
  assert.ok(all('Text').some(({ children }) => String(children).startsWith('access.denied.permissionMissing')), 'a refusal is said');
  assert.deepEqual(navigations, []);

  api(() => ({}));
  await act(() => one('Banner').action.onAction());
  assert.deepEqual(asked.map(({ method, path, body }) => [method, path, body]), [['POST', '/auth/switch-store', { storeId: 'a' }]]);
  assert.deepEqual(navigations, ['refresh']);
  await redraw({ screen: page() });
  assert.equal(one('TextField').value, 'Typed');
  assert.equal(all('Banner').length, 0);
});

test('a page with nothing on it enters its store by leaving, once', async () => {
  const went = [];
  const before = globalThis.window.location;
  globalThis.window.location = { ...before, pathname: '/store/a/content/articles/r1', search: '?tab=x', replace: (to) => went.push(to) };
  leave = await mount(element(EnterAgain));
  assert.deepEqual(went, [ENTER]);
  const { ErrorState } = source('components/ErrorState.tsx');
  await leave();
  leave = await mount(element(ErrorState, { pageTitle: 'a', title: 'b', message: 'error.otherStore' }));
  assert.deepEqual(went, [ENTER, ENTER]);
  globalThis.window.location = before;
});
