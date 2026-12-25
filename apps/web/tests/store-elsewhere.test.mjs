/**
 * Web · tests/store-elsewhere.test.mjs
 * Another store was opened in another tab: the page of the first one stays, is
 * not drawn with the rights of the second, and never runs in a circle (F20).
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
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
  userId: 'u', storeId, locale: 'en', permissions: ['content.read', 'store.messages.read', 'content.manage', 'content.publish', 'content.definitions.manage'], stores,
});
const { SETTINGS_NAV } = source('../../packages/contracts/src/index.ts');
const { SCREENS } = source('lib/screen-rights.ts');
const ALL_RIGHTS = [...new Set([...SETTINGS_NAV.flatMap((row) => row.permissions), ...Object.values(SCREENS).flatMap((rule) => rule.right ?? []), 'content.publish', 'store.staff.manage'])];
const PATH = '/store/a/content/articles/r1?tab=x';
const ENTER = `/enter/a?returnPath=${encodeURIComponent(PATH)}`;
const DOCUMENT = { 'sec-fetch-dest': 'document', accept: 'text/html,*/*' };
const kept = { headers: next.headers, cookies: next.cookies };

function request(entries, jar = {}) {
  const set = [];
  const one = new Headers({ 'x-df-path': PATH, ...entries });
  next.headers = async () => one;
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
    'settings/custom_data/metaobjects/[type]', 'settings/custom_data/metaobjects/create', 'content/metaobjects/entries/[type]/[id]', 'content/metaobjects/entries/[type]/new',
    'pages/[id]', 'pages/new', 'online_store/preferences', 'settings/[[...section]]', 'themes/[id]/editor', 'content/files',
  ];
  for (const page of pages) {
    is(session('b'));
    const drawn = await source(`app/store/[handle]/${page}/page.tsx`).default({
      params: Promise.resolve({ handle: 'a', id: 'r1', type: 'recipe', section: ['policies'] }), searchParams: Promise.resolve({}),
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
  const { apiFetch, refusal } = source('lib/api.ts');
  const ask = async () => element('p', null, (await apiFetch('/content/pages')).data);
  for (const page of [() => ask().catch((error) => element(ErrorState, refusal(error))), ask]) {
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
    .filter((file) => !/export default (adminScreen\('[^']+', )?keepOpen\(/.test(readFileSync(new URL(file.split('/').map(encodeURIComponent).join('/'), root), 'utf8')));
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

const root = new URL('../app/store/[handle]/', import.meta.url);
const text = (file) => readFileSync(new URL(file.split('/').map(encodeURIComponent).join('/'), root), 'utf8');
const PAGES = readdirSync(root, { recursive: true }).filter((file) => file.endsWith('page.tsx') && !file.includes('zz-'));
const props = (section = ['policies']) => ({
  params: Promise.resolve({ handle: 'a', id: 'r1', type: 'recipe', section }), searchParams: Promise.resolve({}),
});
const other = () => refuse(409, { code: 'conflict', reason: 'error.otherStore' });
const outcome = (drawing) => drawing.then((drawn) => ({ drawn }), (error) => ({ error }));

test('every page, however it meets the refusal: the form stays when the store is taken away while it is drawn', async (t) => {
  t.mock.method(console, 'error', () => {});
  const kept = PAGES.filter((file) => /export default (adminScreen\('[^']+', )?keepOpen\(/.test(text(file)));
  assert.ok(kept.length > 20);
  const wrong = [];
  for (const file of kept) {
    const sections = file.includes('[[...section]]') ? [['general'], ['policies'], ['custom_data', 'article', 'metafields', 'create'], ['organization-account'], ['domains']] : [undefined];
    for (const section of sections) {
      request({});
      const everything = { ...session('a'), permissions: ALL_RIGHTS };
      api(({ path }) => { if (path === '/auth/session') return everything; throw other(); });
      const { drawn, error } = await outcome(source(`app/store/[handle]/${file}`).default(props(section)));
      const read = asked.some(({ path }) => path !== '/auth/session');
      if (read && (error || drawn.type !== KeepScreen || drawn.props.elsewhere?.id !== 'a' || drawn.props.refused || drawn.props.screen)) {
        wrong.push(`${file} ${section ?? ''} ${error?.redirectTo ?? error ?? ''}`);
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test('a part left out because of it counts too', async () => {
  const { keepOpen } = source('lib/keep-open.tsx');
  const { apiFetch } = source('lib/api.ts');
  api(({ path }) => { if (path === '/auth/session') return session('a'); throw other(); });
  const drawn = await keepOpen(async () => element('form', null, await apiFetch('/content/tags').catch(() => 'none')))({});
  assert.deepEqual(drawn.props.elsewhere, { id: 'a', name: 'Shop A' });
});

test('a real refusal in the same drawing still takes the place of the form', async () => {
  const { keepOpen } = source('lib/keep-open.tsx');
  const { apiFetch, refusal } = source('lib/api.ts');
  const { ErrorState } = source('components/ErrorState.tsx');
  const { SectionNotAvailable } = source('components/SectionNotAvailable.tsx');
  const { SessionUnreadable } = source('components/SessionUnreadable.tsx');
  const no = refuse(403, { code: 'forbidden', reason: 'access.denied.permissionMissing' });
  api(({ path }) => {
    if (path === '/auth/session') return session('a');
    throw path === '/content/pages' ? no : other();
  });
  const failed = async () => refusal(await apiFetch('/content/pages').catch((error) => error));
  const both = (answer) => keepOpen(async () => { await apiFetch('/content/tags').catch(() => null); return answer(); })({});

  const state = await both(async () => element(ErrorState, { pageTitle: 'a', title: 'b', ...(await failed()) }));
  assert.equal(state.props.screen.type, ErrorState);
  assert.equal(state.props.elsewhere, undefined);
  const own = await both(async () => element(KeepScreen, { refused: true, instead: element(ErrorState, { pageTitle: 'a', title: 'b', ...(await failed()) }) }));
  assert.equal(own.props.refused, true);
  assert.equal(own.props.elsewhere, undefined);
  assert.equal((await both(() => element(SectionNotAvailable, { titleKey: 'a' }))).props.screen.type, SectionNotAvailable);
  for (const digest of ['NEXT_HTTP_ERROR_FALLBACK;404', 'NEXT_REDIRECT;replace;/lookup;307;']) {
    await assert.rejects(both(() => { throw Object.assign(new Error('next'), { digest }); }), (error) => error.digest === digest);
  }
  await assert.rejects(both(() => apiFetch('/content/pages')), (error) => error.status === 403);
  // Nobody answered is not a refusal, and the other store is the better sentence.
  const busy = Object.assign(new Error('busy'), { status: 503 });
  assert.equal((await both(() => element(SessionUnreadable, { error: busy }))).props.elsewhere.id, 'a');
});

test('two requests answered at the same moment never see each other\u2019s note', async () => {
  const { keepOpen } = source('lib/keep-open.tsx');
  const { apiFetch } = source('lib/api.ts');
  const own = new AsyncLocalStorage();
  next.headers = async () => own.getStore();
  const tick = (n) => new Promise((done) => setTimeout(done, n));
  api(({ path }) => { if (path === '/auth/session') return session('a'); if (path.startsWith('/taken')) throw other(); return []; });
  // The same headers in each, as two tabs of one person send them.
  const ask = (path, before, after) => own.run(new Headers({ 'x-df-path': PATH }), () => keepOpen(async () => {
    await tick(before);
    await apiFetch(path).catch(() => null);
    await tick(after);
    return element('form');
  })({}));
  const drawn = await Promise.all(Array.from({ length: 24 }, (_, n) => ask(n % 2 ? '/taken' : '/fine', n % 5, (n * 3) % 7)));
  drawn.forEach(({ props: said }, n) => {
    assert.equal(said.elsewhere?.id, n % 2 ? 'a' : undefined, `request ${n}`);
    assert.equal(said.screen?.type, n % 2 ? undefined : 'form', `request ${n}`);
  });
  const { noteStoreTaken, wasStoreTaken } = source('lib/store-taken.ts');
  next.headers = async () => { throw new Error('outside a request'); };
  await noteStoreTaken();
  assert.equal(await wasStoreTaken(), false);
});

test('a tab in the background never takes the store back; the person coming back decides (S-1)', async () => {
  const router = require('next/navigation').useRouter();
  const before = { location: window.location, refresh: router.refresh };
  const went = [];
  window.location = { ...before.location, pathname: '/store/a/content/comments', search: '', replace: (to) => went.push(to) };
  const see = (state) => act(() => { document.visibilityState = state; document.emit('visibilitychange'); });
  let answer;
  function Tab() {
    const [right, setRight] = React.useState(false);
    // The page is drawn again, and the store is right by now or it is not.
    router.refresh = () => { navigations.push('refresh'); if (answer === 'right') setRight(true); };
    return right ? element('p', null, 'the page') : element(EnterAgain, { to: ENTER });
  }
  try {
    for (const now of ['still the other', 'right']) {
      went.length = 0; navigations.length = 0; answer = now;
      document.visibilityState = 'hidden';
      leave = await mount(element(Tab));
      await see('hidden');
      assert.deepEqual([went, navigations], [[], []], 'hidden: nothing moves');
      await see('visible');
      assert.deepEqual(navigations, ['refresh'], 'back: it asks first');
      assert.deepEqual(went, now === 'right' ? [] : [ENTER], now);
      await see('hidden');
      await see('visible');
      assert.ok(went.length <= 1 || now !== 'right');
      await leave();
      leave = async () => {};
    }
    // Gone again before the answer came: it goes on waiting.
    went.length = 0; answer = 'still the other';
    document.visibilityState = 'hidden';
    leave = await mount(element(Tab));
    const { refresh } = router;
    router.refresh = () => { document.visibilityState = 'hidden'; };
    await see('visible');
    assert.deepEqual(went, []);
    router.refresh = refresh;
    await leave();
    // In front from the start: as before, at once and without asking.
    went.length = 0; navigations.length = 0;
    document.visibilityState = 'visible';
    leave = await mount(element(Tab));
    assert.deepEqual([went, navigations], [[ENTER], []]);
  } finally {
    delete document.visibilityState;
    Object.assign(window, { location: before.location });
    router.refresh = before.refresh;
  }
});

test('a page that redraws itself after an action is kept, and enters nothing by itself', async () => {
  // The answer of a consent leaves for the app. The other two are commerce, outside the first release.
  const LATER = ['oauth/authorize/page.tsx', 'products/page.tsx', 'products/partner-catalogs/page.tsx'];
  const component = (name) => readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), 'utf8');
  const alone = PAGES.filter((file) => !/export default (adminScreen\('[^']+', )?keepOpen\(/.test(text(file)) && /\brefusal\(/.test(text(file)))
    .filter((file) => [...text(file).matchAll(/components\/([\w/-]+)'/g)].some(([, name]) =>
      name !== 'ErrorState' && /router\.refresh\(|from '[^']*actions\//.test(component(name))));
  assert.deepEqual(alone.sort(), LATER);
  for (const file of ['content/comments/page.tsx', 'content/comments/[id]/page.tsx', 'messages/[id]/page.tsx']) {
    request({});
    is(session('b'));
    const drawn = await source(`app/store/[handle]/${file}`).default(props());
    assert.equal(drawn.type, KeepScreen, file);
    assert.deepEqual(drawn.props.elsewhere, { id: 'a', name: 'Shop A' }, file);
  }
});
