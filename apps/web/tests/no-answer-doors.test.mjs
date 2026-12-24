/**
 * Web · tests/no-answer-doors.test.mjs
 * Entering a store and opening a settings section while the API is busy: said
 * where the person is, with a way to try again, and nobody is sent elsewhere.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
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

test('a section the store really does not have still leads to General', async () => {
  api(({ path }) => (path === '/auth/session' ? SESSION : path.startsWith('/platform/') ? [] : { id: 'o1' }));
  const page = source('app/store/[handle]/settings/[[...section]]/page.tsx').default;
  for (const section of ['checkout', 'no-such-section']) {
    await assert.rejects(page({ params: Promise.resolve({ handle: 'shop', section: [section] }) }), (error) =>
      error.redirectTo === '/store/shop/settings/general');
  }
});
