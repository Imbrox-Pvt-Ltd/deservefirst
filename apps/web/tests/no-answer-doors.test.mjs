/**
 * Web · tests/no-answer-doors.test.mjs
 * Entering a store and opening a settings section while the API is busy: said
 * where the person is, with a way to try again, and nobody is sent elsewhere.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { act, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { SETTINGS_NAV } = source('../../packages/contracts/src/index.ts');
const permissions = [...new Set(SETTINGS_NAV.flatMap((row) => row.permissions))];
const SESSION = { userId: 'u', storeId: 's1', locale: 'en', permissions, stores: [{ id: 's1', handle: 'shop', name: 'Shop' }] };
const NO_ANSWER = {
  429: () => refuse(429, { code: 'rate_limited', reason: 'error.rateLimited', params: { seconds: 1 } }),
  503: () => refuse(503, { code: 'internal_error', reason: 'error.busy', params: { seconds: 3 } }),
  nothing: () => new TypeError('fetch failed'),
};
let leave = async () => {};
afterEach(() => leave());

for (const [name, make] of Object.entries(NO_ANSWER)) {
  test(`entering a store, ${name}: the busy screen, and back to where they were going`, async (t) => {
    t.mock.method(console, 'error', () => {});
    api(({ path }) => { if (path === '/auth/session') return SESSION; throw make(); });
    const { GET } = source('app/enter/[handle]/route.ts');
    const address = 'http://admin.test/enter/shop?returnPath=%2Fstore%2Fshop%2Fproducts';
    const moved = await GET(new Request(address), { params: Promise.resolve({ handle: 'shop' }) }).catch((error) => error);
    assert.equal(moved.redirectTo, '/enter/shop/busy?returnPath=%2Fstore%2Fshop%2Fproducts', String(moved));
    assert.equal(asked.filter(({ path }) => path === '/auth/switch-store').length, 1);

    const url = new URL(moved.redirectTo, address);
    const screen = await source('app/enter/[handle]/busy/page.tsx').default({
      params: Promise.resolve({ handle: 'shop' }), searchParams: Promise.resolve(Object.fromEntries(url.searchParams)),
    });
    leave = await mount(screen);
    await act(() => one('Button').onClick());
    assert.equal(navigations.at(-1), 'push /enter/shop?returnPath=%2Fstore%2Fshop%2Fproducts');
  });

  for (const silent of ['/platform/module-access', '/platform/settings']) {
    test(`settings, ${name} from ${silent}: nobody is sent to another section`, async (t) => {
      t.mock.method(console, 'error', () => {});
      api(({ path }) => {
        if (path === '/auth/session') return SESSION;
        if (path === silent) throw make();
        return path.startsWith('/platform/') ? [] : { id: 'o1' };
      });
      const page = source('app/store/[handle]/settings/[[...section]]/page.tsx').default;
      const drawn = await page({ params: Promise.resolve({ handle: 'shop', section: ['checkout'] }) });
      assert.equal(drawn.type, source('components/KeepScreen.tsx').KeepScreen);
      assert.equal(drawn.props.screen, undefined);
      assert.equal(drawn.props.instead.type, source('components/SessionUnreadable.tsx').SessionUnreadable);
    });
  }
}

test('a section the store does not have leads to General, and one nobody has is not found', async () => {
  api(({ path }) => (path === '/auth/session' ? SESSION : path.startsWith('/platform/') ? [] : { id: 'o1' }));
  const page = source('app/store/[handle]/settings/[[...section]]/page.tsx').default;
  const at = (...section) => page({ params: Promise.resolve({ handle: 'shop', section }) });
  await assert.rejects(at('checkout'), (error) => error.redirectTo === '/store/shop/settings/general');
  for (const wrong of [['no-such-section'], ['general', 'more'], ['organization-account', 'somebody'], ['organization-account', 'new', 'x']]) {
    await assert.rejects(at(...wrong), /notFound/, wrong.join('/'));
  }
});

const page = () => source('app/store/[handle]/settings/[[...section]]/page.tsx').default;
const open = (...section) => page()({ params: Promise.resolve({ handle: 'shop', section }) });
/** Everything answers but the paths named. */
const world = (rights, silent, modules = []) => api(({ path }) => {
  if (path === '/auth/session') return { ...SESSION, permissions: rights };
  if (silent.includes(path)) throw NO_ANSWER[503]();
  if (path === '/platform/module-access') return modules;
  if (path === '/auth/organization') return { id: 'o1' };
  if (path === '/auth/store-profile') throw refuse(403);
  return [];
});
const without = (...gone) => permissions.filter((right) => !gone.includes(right));

test('a section the session has closed is closed, whatever else got no answer (F19)', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { closedSettings } = source('../../packages/contracts/src/index.ts');
  for (const active of ['general', 'policies', 'custom_data', 'organization-account']) {
    const gone = [...SETTINGS_NAV].find(({ id }) => id === active)?.permissions ?? permissions;
    const rights = without(...gone);
    assert.ok(closedSettings(rights).includes(active), active);
    for (const silent of [['/auth/store-profile'], ['/platform/module-access'], ['/auth/store-profile', '/platform/settings', '/platform/module-access']]) {
      world(rights, silent);
      await assert.rejects(open(active), (error) => /^\/store\/shop/.test(error.redirectTo) && !error.redirectTo.endsWith(`/${active}`), `${active} ${silent}`);
    }
  }
});

test('General has one page inside it; any other address there leads to General', async () => {
  world(permissions, []);
  const contact = await open('general', 'store-contact-details');
  assert.equal((contact.props.screen ?? contact.props.instead).props.contactDetails, true);
  assert.notEqual(contact.key, (await open('general')).key, 'one never stands in for the other');
  for (const odd of [['nothing'], ['store-contact-details', 'more']]) {
    await assert.rejects(open('general', ...odd), (error) => error.redirectTo === '/store/shop/settings/general');
  }
});

test('a module the list says is off is off, and an unread list says nothing', async (t) => {
  t.mock.method(console, 'error', () => {});
  world(permissions, ['/auth/store-profile'], SETTINGS_NAV.find(({ id }) => id === 'checkout').modules.map((id) => ({ id, available: false, routes: [] })));
  await assert.rejects(open('checkout'), (error) => error.redirectTo === '/store/shop/settings/general');
  world(permissions, ['/platform/module-access']);
  assert.equal((await open('checkout')).type, source('components/KeepScreen.tsx').KeepScreen);
});

test('a right to change that is gone counts, although another read got no answer', async (t) => {
  t.mock.method(console, 'error', () => {});
  const silent = ['/payments/payment-methods'];
  const on = SETTINGS_NAV.flatMap(({ modules = [] }) => modules.map((id) => ({ id, available: true, routes: [] })));
  world([...permissions, 'content.publish'], [], on);
  const whole = await open('policies');
  assert.ok(whole.props.screen);
  world([...permissions, 'content.publish'], silent, on);
  const partly = await open('policies');
  world(without('content.publish'), silent, on);
  const less = await open('policies');

  // The screens by name; what they draw is not the question here.
  const name = (props, label) => ({ ...props, ...(props.screen ? { screen: label } : { instead: label }) });
  const { KeepScreen } = source('components/KeepScreen.tsx');
  const React = createRequire(import.meta.url)('react');
  let redraw;
  function Open() {
    const [props, setProps] = React.useState(name(whole.props, 'whole'));
    redraw = (next) => act(() => setProps(next));
    return element(KeepScreen, props);
  }
  leave = await mount(element(Open));
  const shown = () => document.body.textContent;
  await redraw(name(partly.props, 'partly'));
  assert.match(shown(), /whole/, 'the same rights: the open screen stays');
  await redraw(name(less.props, 'less'));
  assert.match(shown(), /less/);
  assert.doesNotMatch(shown(), /whole/);
});

test('importing entries: the right is asked before the rest', async (t) => {
  t.mock.method(console, 'error', () => {});
  api(({ path }) => {
    if (path === '/auth/session') return { ...SESSION, permissions: without('content.manage') };
    throw NO_ANSWER[503]();
  });
  const drawn = await source('app/store/[handle]/content/metaobjects/entries/[type]/import/page.tsx').default({
    params: Promise.resolve({ handle: 'shop', type: 't1' }),
  });
  assert.equal(drawn.props.right, 'content.manage');
});
