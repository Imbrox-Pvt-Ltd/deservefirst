/**
 * Web · tests/sign-in-circles.test.mjs
 * Follows every redirect around the sign-in, through the real pages, for every
 * step a flow can be at and every kind of person: no address may lead back to
 * itself, and each must end at a screen that person can use.
 *
 * A finished flow used to be sent to `/lookup`, which sent it to `/lookup`.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, api, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { afterSignInUrl } = source('lib/auth-entry.ts');
const page = (path) => source(path).default;
const query = (url) => Object.fromEntries(url.searchParams);
const props = (url) => ({ searchParams: Promise.resolve(query(url)) });

/** The shipped answer to each address, as `[pattern, run]`. */
const ADDRESSES = [
  [/^\/lookup$/, (url) => page('app/lookup/page.tsx')(props(url))],
  [/^\/signup$/, (url) => page('app/signup/page.tsx')(props(url))],
  [/^\/login$/, (url) => page('app/login/page.tsx')(props(url))],
  [/^\/$/, (url) => page('app/page.tsx')(props(url))],
  [/^\/enter\/(\w+)$/, (url, handle) =>
    source('app/enter/[handle]/route.ts').GET(new Request(url), { params: Promise.resolve({ handle }) })],
  [/^\/partners/, () => page('app/partners/layout.tsx')({ children: null })],
  [/^\/platform/, () => page('app/platform/layout.tsx')({ children: null })],
];

/** Where a browser stops, and everywhere it went on the way. */
async function follow(from) {
  const visited = [];
  let next = from;
  for (;;) {
    assert.ok(!visited.includes(next), `in a circle: ${[...visited, next].join('  ->  ')}`);
    visited.push(next);
    const url = new URL(next, 'http://admin.test');
    const [pattern, run] = ADDRESSES.find(([known]) => known.test(url.pathname)) ?? [];
    if (!run) return { at: next, visited };
    try {
      return { at: next, visited, screen: await run(url, pattern.exec(url.pathname)[1]) };
    } catch (error) {
      if (!error.redirectTo) throw error;
      next = error.redirectTo;
    }
  }
}

const store = (handle) => ({ id: `id-${handle}`, handle, name: handle });
const person = (stores, permissions = []) => ({ userId: 'u', storeId: null, permissions, stores: stores.map(store) });
const PEOPLE = {
  'signed out': null,
  'no store': person([]),
  'one store': person(['a']),
  'several stores': person(['a', 'b']),
  operator: person([], ['platform.stores.read']),
};
const STEPS = ['lookup', 'password', 'signup', 'mfa', 'store-select', 'complete', 'unknown'];
const RETURNS = [
  null, '/', '/store/a/pages?query=x', '/store/other/pages', '/partners', '/platform',
  '/lookup?rid=r', '/login', '/%6cookup?rid=r', '/signup?rid=r', '/logout', '//elsewhere.test',
];

function world(step, session) {
  api(({ path }) => {
    if (path.startsWith('/auth/flow/')) {
      if (step === 'unknown') throw refuse(404, { code: 'not_found' });
      return { rid: 'r', step, intent: 'store', email: 'a@shop.test' };
    }
    if (path === '/auth/session') return session;
    if (path === '/auth/me') return { email: 'a@shop.test' };
    return { methods: [], accounts: 'anyone' };
  });
}

for (const step of STEPS) {
  for (const [who, session] of Object.entries(PEOPLE)) {
    test(`${step}, ${who}: no address leads back to itself`, async () => {
      for (const to of RETURNS) {
        const carry = to === null ? '' : `&returnPath=${encodeURIComponent(to)}`;
        for (const from of [`/lookup?rid=r${carry}`, `/signup?rid=r${carry}`, `/login?rid=r${carry}`, `/lookup?x=1${carry}`]) {
          world(step, session);
          const { at, visited } = await follow(from);
          assert.doesNotMatch(new URL(at, 'http://admin.test').href, /^[^?]*(logout|elsewhere)/, `${from} ends at ${at}`);
          assert.ok(visited.length <= 6, visited.join('  ->  '));

          const over = ['store-select', 'complete', 'unknown'].includes(step);
          if (over && session) assert.doesNotMatch(at, /^\/(lookup|signup|login)/, `${from} ends at ${at}`);
          if (over && !session) assert.match(at, /^\/lookup\?/, `${from} ends at ${at}`);
          if (!over && !from.includes('x=1')) assert.match(at, step === 'signup' ? /^\/signup\?rid=r/ : /^\/lookup\?rid=r/);
        }
      }
    });
  }
}

test('an old address says to start again, and keeps where they were going', async () => {
  world('unknown', null);
  const { at, screen } = await follow('/lookup?rid=r&returnPath=%2Fstore%2Fa%2Fpages');
  assert.equal(at, '/lookup?again=1&returnPath=%2Fstore%2Fa%2Fpages');
  const leave = await mount(screen);
  assert.equal(one('Banner').children, 'auth.error.startAgain');
  await leave();
});

test('an invitation for somebody else asks them to sign in, whoever is signed in here', async () => {
  world('unknown', person(['a']));
  assert.match((await follow('/lookup?email=new%40shop.test')).at, /^\/lookup/);
  world('unknown', person(['a']));
  assert.equal((await follow('/lookup?email=A%40shop.test')).at, '/store/a');
});

test('the form and the page behind it send an accepted password to one address', async () => {
  for (const to of RETURNS) {
    const returnPath = to ?? '/';
    const { PasswordStep } = source('components/auth/PasswordStep.tsx');
    const leave = await mount(element(PasswordStep, { rid: 'r', email: 'a@shop.test', returnPath }));
    await act(() => one('TextField').onChange('a long passphrase'));
    api(({ path }) => (path === '/auth/login' ? { step: 'store-select', rid: 'r' } : null));
    await act(() => submitted());
    assert.deepEqual(navigations.filter((entry) => /^(push|replace)/.test(entry)), [`replace ${afterSignInUrl(returnPath)}`]);
    await leave();

    world('store-select', person(['a', 'b']));
    const [, second] = (await follow(`/lookup?rid=r&returnPath=${encodeURIComponent(returnPath)}`)).visited;
    assert.equal(second, afterSignInUrl(returnPath));
  }
});

test('a form whose sign-in is over asks its page where to go', async () => {
  const { PasswordStep } = source('components/auth/PasswordStep.tsx');
  const leave = await mount(element(PasswordStep, { rid: 'r', email: 'a@shop.test', returnPath: '/' }));
  await act(() => one('TextField').onChange('a long passphrase'));
  api(() => { throw refuse(400, { reason: 'auth.error.startAgain' }); });
  await act(() => submitted());
  assert.deepEqual(navigations, ['refresh']);
  await leave();
});

/** Presses Enter in the only form on the screen. */
function submitted() {
  const find = (node) => (node.nodeName?.toLowerCase() === 'form' ? node : (node.childNodes ?? []).map(find).find(Boolean));
  const form = find(document.body);
  return form[Object.keys(form).find((name) => name.startsWith('__reactProps'))].onSubmit({ preventDefault() {} });
}

test('the way to another store leads through one that allows it, and nowhere else', async () => {
  const { enterUrl, pathAfterEntering } = source('lib/auth-entry.ts');
  const form = '/store-create/organization/org_1';
  assert.equal(enterUrl('acme', form), `/enter/acme?returnPath=${encodeURIComponent(form)}`);
  assert.equal(enterUrl('acme', 'https://elsewhere.test/'), '/enter/acme');

  assert.equal(pathAfterEntering('acme', form), form);
  assert.equal(pathAfterEntering('acme', '/store/acme/pages'), '/store/acme/pages');
  for (const path of ['/store/other/pages', '/platform', `${form}/../../../platform`, `//elsewhere.test${form}`, '/store-create/organization/', null]) {
    assert.equal(pathAfterEntering('acme', path), null, String(path));
  }
});
