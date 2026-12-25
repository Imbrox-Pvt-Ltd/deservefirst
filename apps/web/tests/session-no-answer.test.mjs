/**
 * Web · tests/session-no-answer.test.mjs
 * "Nobody could say who you are" is not "you are nobody". Nothing is allowed by
 * it, nobody is signed out by it, and what was typed stays.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source, text } from './mount.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { TextField: Field } = require('@deservefirst/ui');
const SESSION = {
  userId: 'u1', storeId: 's1', locale: 'en', permissions: ['content.read', 'content.manage', 'content.publish', 'files.write'],
  stores: [{ id: 's1', handle: 'shop', name: 'Shop', timeZone: 'Asia/Kolkata' }],
};
// No Retry-After, so the only waiting is the session's own.
const often = () => refuse(429, { code: 'rate_limited', reason: 'error.rateLimited', params: { seconds: 1 } });
const busy = () => refuse(503, { code: 'internal_error', reason: 'error.busy', params: { seconds: 3 } });
const gone = () => new TypeError('fetch failed');
/** What the session question gets; everything else is answered. */
const sessionSays = (answer) => ({ path, method }) => {
  if (path === '/auth/session') return answer();
  return method === 'GET' ? [] : { id: 'r1', version: 1 };
};
const never = (make) => sessionSays(() => { throw make(); });
const quiet = (t) => t.mock.method(console, 'error', () => {});
const writes = () => asked.filter((call) => call.method !== 'GET');

let leave = async () => {};
afterEach(() => leave());

for (const [name, make, reason] of [
  ['too many requests', often, 'error.rateLimited'],
  ['a busy API', busy, 'error.busy'],
  ['a lost connection', gone, null],
]) {
  test(`${name}: the library says so, and never "your session has ended"`, async (t) => {
    quiet(t);
    api(never(make));
    const result = await source('app/actions/media-library.ts').fileDetail('shop', 'f1');
    assert.equal(result.ok, false);
    assert.equal(result.reason, reason ?? 'files.upload.network');
    assert.deepEqual(asked.filter(({ path }) => path !== '/auth/session'), [], 'and nothing was read');
  });

  test(`${name}: a new record is not created in a store nobody could confirm`, async (t) => {
    quiet(t);
    api(never(make));
    const { savePost, savePageRecord, saveBlog } = source('app/actions/content-admin.ts');
    for (const result of await Promise.all([
      savePost('shop', null, { title: 'New' }, null),
      savePageRecord('shop', null, { title: 'New' }, null, null),
      saveBlog('shop', null, { title: 'New' }, null),
    ])) {
      assert.equal(result.reason, reason ?? 'error.unreachable');
    }
    assert.deepEqual(writes(), []);
  });

  test(`${name}: a refusal that might mean signed out is not called that`, async (t) => {
    quiet(t);
    api(({ path }) => {
      if (path === '/auth/session') throw make();
      throw refuse(400, { code: 'validation_failed' });
    });
    const result = await source('app/actions/content-admin.ts').deletePost('r1');
    assert.equal(result.reason, reason ?? 'cms.save.unreachable');
  });

  test(`${name}: nobody is told they lack a permission`, async (t) => {
    quiet(t);
    const { SessionUnreadable } = source('components/SessionUnreadable.tsx');
    const { ErrorState } = source('components/ErrorState.tsx');
    api(never(make));
    const params = Promise.resolve({ handle: 'shop' });
    await Promise.all(['content/articles/new', 'content/blogs/new', 'content/menus/new', 'pages/new'].map(async (route) => {
      const drawn = await source(`app/store/[handle]/${route}/page.tsx`).default({ params });
      assert.equal(drawn.props.screen, undefined, route);
      assert.equal(drawn.props.instead?.type, SessionUnreadable, route);
    }));
    const searchParams = Promise.resolve({});
    const lists = ['content/files', 'content/menus', 'content/metaobjects', 'content/comments', 'discounts', 'gift_cards'];
    await Promise.all(lists.map(async (route) => {
      const drawn = await source(`app/store/[handle]/${route}/page.tsx`).default({ params, searchParams });
      const failure = drawn.props.instead ?? drawn;
      assert.equal(failure.type, ErrorState, route);
      assert.notEqual(failure.props.message, 'access.denied.permissionMissing');
    }));
  });
}

test('a pause that ends soon is noticed by nobody', async () => {
  let asks = 0;
  api(sessionSays(() => { if ((asks += 1) < 3) throw often(); return SESSION; }));
  const result = await source('app/actions/content-admin.ts').savePost('shop', null, { title: 'New' }, null);
  assert.equal(result.ok, true);
  assert.equal(writes().length, 1, 'the question is repeated, the write is not');
});

test('signed out is still said, at once', async () => {
  api(sessionSays(() => null));
  const result = await source('app/actions/media-library.ts').fileDetail('shop', 'f1');
  assert.equal(result.reason, 'files.upload.signedOut');
  assert.equal(asked.length, 1);
});

test('an edit in the picker does not draw the post behind it again', async () => {
  api(sessionSays(() => SESSION));
  const actions = source('app/actions/media-library.ts');
  await actions.saveFileDetails('shop', 'f1', { alt: 'x', version: 1 });
  await actions.setFilesStatus('shop', ['f1'], 'archived');
  await actions.deleteFiles('shop', ['f1']);
  assert.deepEqual(navigations, []);
});

const { KeepScreen } = source('components/KeepScreen.tsx');
/** A form that knows only what was typed into it. */
function Form() {
  const [value, setValue] = React.useState('');
  return element(Field, { value, onChange: setValue });
}

/** The page around it, which the server can draw again. */
let draw;
function Page({ first }) {
  const [props, setProps] = React.useState(first);
  draw = (next) => act(() => setProps(next));
  return element(KeepScreen, props);
}
const screen = () => ({ screen: element(Form) });

test('an open form outlives a drawing that found the API busy', async () => {
  leave = await mount(element(Page, { first: screen() }));
  await act(() => one('TextField').onChange('Typed'));
  await draw({ instead: 'broken' });
  assert.equal(one('TextField').value, 'Typed');
  assert.equal(one('Banner').title, 'session.kept.title');
  assert.ok(!text().includes('broken'));

  await act(() => one('Banner').action.onAction());
  assert.deepEqual(navigations.at(-1), 'refresh');
  await draw(screen());
  assert.equal(one('TextField').value, 'Typed');
  assert.equal(all('Banner').length, 0);
});

test('the frame and the page in it say it once', async () => {
  const frame = element(KeepScreen, { screen: element(Page, { first: screen() }) });
  let whole;
  function Frame() {
    const [props, setProps] = React.useState(frame.props);
    whole = (next) => act(() => setProps(next));
    return element(KeepScreen, props);
  }
  leave = await mount(element(Frame));
  await act(() => one('TextField').onChange('Typed'));
  await draw({ instead: 'broken' });
  await whole({ instead: 'broken' });
  assert.equal(all('Banner').length, 1);
  assert.equal(one('TextField').value, 'Typed');
});

test('a first visit gets the error, and a refusal is never papered over', async () => {
  leave = await mount(element(Page, { first: { instead: 'broken' } }));
  assert.ok(text().includes('broken'));
  await draw(screen());
  assert.equal(all('TextField').length, 1);
  await draw({ instead: 'not allowed', refused: true });
  assert.equal(all('TextField').length, 0);
  assert.ok(text().includes('not allowed'));
  await draw({ instead: 'broken' });
  assert.equal(all('TextField').length, 0, 'and it does not come back');
});

test('only no answer keeps a screen', async (t) => {
  quiet(t);
  const params = Promise.resolve({ handle: 'shop', id: 'r1' });
  for (const [error, refused] of [[often, false], [busy, false], [gone, false], [() => refuse(403), true]]) {
    api(({ path }) => { if (path.endsWith('/detail')) throw error(); return path === '/auth/session' ? SESSION : []; });
    const drawn = await source('app/store/[handle]/content/articles/[id]/page.tsx').default({ params });
    assert.equal(drawn.type, KeepScreen);
    assert.equal(drawn.props.refused, refused);
  }
});
