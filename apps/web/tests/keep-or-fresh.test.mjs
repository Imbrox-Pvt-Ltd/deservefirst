/**
 * Web · tests/keep-or-fresh.test.mjs
 * Whoever follows a link into an account nobody confirmed says what becomes of
 * it, with nothing chosen for them, and looks through who else had access.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source, text } from './mount.mjs';

const HOLDS = {
  stores: [{ name: 'My blog', createdAt: '2026-01-02T23:30:00.000Z', otherPeople: 2 }],
  companies: ['A company'],
};
const PASSWORD = 'a long passphrase';

const nodes = (tag, node = document.body, found = []) => {
  if (node.nodeName?.toLowerCase() === tag) found.push(node);
  for (const child of node.childNodes ?? []) nodes(tag, child, found);
  return found;
};
const reactProps = (node) => node[Object.keys(node).find((name) => name.startsWith('__reactProps'))];
const radios = () => nodes('input').map(reactProps).filter((props) => props.type === 'radio');
const fill = (label, value) => act(() => one('TextField', (props) => props.label === label).onChange(value));

const PAGES = [
  ['the reset page', 'components/auth/ResetPassword.tsx', 'ResetPassword', { token: 't' },
    async () => {
      await fill('auth.field.password.new', PASSWORD);
      return () => act(() => reactProps(nodes('form')[0]).onSubmit({ preventDefault() {} }));
    }],
  ['the invitation page', 'components/AcceptInvitation.tsx', 'AcceptInvitation',
    { token: 't', organizationName: 'Co', email: 'a@shop.test', needsPassword: true, brandName: 'B', offer: null },
    async () => {
      await fill('auth.field.firstName', 'Ada');
      await fill('auth.field.password', PASSWORD);
      await fill('auth.field.password.confirm', PASSWORD);
      return () => act(() => one('Button', (props) => props.submit).onClick());
    }],
];

for (const [what, path, name, props, prepare] of PAGES) {
  test(`${what} shows what is there, and sends nothing until one is chosen`, async () => {
    api(() => ({ toReview: true }));
    const leave = await mount(element(source(path)[name], { ...props, startsAfresh: true, holds: HOLDS }));
    assert.match(text(), /My blog/);
    assert.match(text(), /A company/);
    assert.match(text(), /auth\.choice\.people\.many/);
    assert.deepEqual(radios().map((radio) => radio.checked), [false, false]);

    const send = await prepare();
    await send();
    assert.equal(asked.length, 0);
    assert.ok(all('Banner').some((banner) => banner.children === 'auth.choice.needed'));

    await act(() => radios()[0].onChange());
    assert.deepEqual(radios().map((radio) => radio.checked), [true, false]);
    await send();
    assert.equal(asked[0].body.choice, 'keep');
    assert.equal(one('AuthShell').title, 'auth.kept.title', 'told at once that others wait');
    await act(() => one('Button').onClick());
    assert.match(navigations.at(-1).url ?? String(navigations.at(-1)), /returnPath=%2Faccount%2Faccess/);
    await leave();
  });

  test(`${what} asks nothing when nothing is there`, async () => {
    api(() => ({}));
    const leave = await mount(element(source(path)[name], { ...props, startsAfresh: true, holds: null }));
    assert.equal(radios().length, 0);
    await (await prepare())();
    assert.equal(asked[0].body.choice ?? null, null);
    await leave();
  });
}

test('each waiting access is let in by one press, and ended only after a question', async () => {
  const { AccessReview } = source('components/account/AccessReview.tsx');
  const entry = (kind, id, more = {}) => ({ kind, id, name: `${kind} ${id}`, email: null, roles: [], storeNames: ['My blog'], ...more });
  const waiting = [entry('person', 'p1', { email: 'mate@shop.test' }), entry('app', 'a1')];
  api(() => ({ decided: 1 }));
  const leave = await mount(element(AccessReview, { waiting }));
  assert.match(text(), /mate@shop\.test/);

  const press = (label, at = 0) => act(() => all('Button').filter((button) => button.children === label)[at].onClick());
  await press('access.review.allow', 1);
  assert.deepEqual(asked.at(-1).body, { ids: ['a1'], allow: true });
  await press('access.review.allowAll');
  assert.deepEqual(asked.at(-1).body, { ids: ['p1', 'a1'], allow: true });

  await press('access.review.remove');
  assert.equal(asked.length, 2, 'asked first');
  api(() => { throw refuse(422, { reason: 'access.review.gone', detail: 'That was already decided.' }); });
  await act(() => one('Modal').primaryAction.onAction());
  assert.deepEqual(asked.at(-1).body, { ids: ['p1'], allow: false });
  assert.ok(all('Banner').some((banner) => banner.children === 'access.review.gone'));
  await leave();
});

test('a paused colleague is told whom to ask', async () => {
  const { AccessPausedNotice } = source('components/account/AccessPausedNotice.tsx');
  const leave = await mount(element(AccessPausedNotice, {
    paused: [{ storeNames: ['My blog'], ask: ['owner@shop.test'] }, { storeNames: ['Other'], ask: [] }],
  }));
  assert.match(text(), /access\.paused\.ask .*owner@shop\.test/);
  assert.match(text(), /access\.paused\.owner .*Other/);
  await leave();

  // Opening a store would be refused, so it is not offered.
  const { NoStores } = source('components/stores/NoStores.tsx');
  for (const paused of [true, false]) {
    const close = await mount(element(NoStores, { paused }));
    assert.equal(all('Button').some((button) => button.url === '/store-create'), !paused);
    await close();
  }
});
