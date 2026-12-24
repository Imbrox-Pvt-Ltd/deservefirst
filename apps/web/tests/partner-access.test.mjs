/**
 * Web · tests/partner-access.test.mjs
 * Working in a client's store is not offered, and neither side is told otherwise.
 *
 * An approval used to be shown as access. It opened nothing, and "Open" beside
 * that store led into the partner's own one.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';
import { storeTurnedAway } from '../lib/auth-entry.ts';
import { act, all, api, asked, element, mount, navigations, source, text } from './mount.mjs';

const { PartnerStores } = source('components/PartnerStores.tsx');
const { PartnerAccessSettings } = source('components/PartnerAccessSettings.tsx');

let unmount = async () => {};
afterEach(() => unmount());

const link = (id, over = {}) => ({
  id, storeId: `s-${id}`, storeName: id, storeHandle: id, status: 'active', accessLevel: 'full', permissions: [],
  createdByPartner: false, requestedAt: '2026-08-08T00:00:00.000Z', decidedAt: null, revokedReason: null, ...over,
});
const button = (words) => all('Button', (props) => props.children === words);

test('a partner opens the stores they can enter, by name, and no other', async () => {
  const stores = [link('mine', { createdByPartner: true }), link('client'), link('waiting', { status: 'pending' })];
  unmount = await mount(element(PartnerStores, { partnerId: 'p', own: false, stores, open: ['mine'], canRequest: true }));
  assert.equal(button('partnerStores.open').length, 1);
  await act(() => button('partnerStores.open')[0].onClick());
  assert.equal(navigations.at(-1), 'push /enter/mine');

  assert.match(text(), /partnerStores\.status\.notUsable/);
  assert.match(text(), /partnerStores\.reach\.notUsable/);
  assert.match(text(), /partnerStores\.ask\.notOffered/);
  // Creating a store stays; asking for one and handing one over are gone.
  assert.deepEqual([...new Set(all('Button').map((props) => props.children))].sort(), ['partnerStores.dev.action', 'partnerStores.open']);
  assert.equal(button('partnerStores.dev.action').length, 1);
  assert.equal(all('Select').length, 0);
  assert.equal(all('TextField').length, 2);
});

test('a store of their own is theirs, whether or not this person can enter it', async () => {
  const stores = [link('ours', { createdByPartner: true })];
  unmount = await mount(element(PartnerStores, { partnerId: 'p', own: true, stores, open: [], canRequest: false }));
  assert.match(text(), /partnerStores\.status\.active/);
  assert.match(text(), /partnerStores\.reach\.noSeat/);
  assert.equal(all('Button').length, 0);
});

test('their own stores and those of clients stand under different headings', async () => {
  const { DeveloperStores } = source('components/DeveloperStores.tsx');
  const stores = [link('mine', { createdByPartner: true }), link('client')];
  for (const [tab, title, shown, hidden] of [
    ['dev', 'partnerStores.title.own', 'mine', 'client'], ['collaborations', 'partnerStores.title', 'client', 'mine'],
  ]) {
    const leave = await mount(element(DeveloperStores, { orgId: 'p', tab, stores, open: [], canRequest: false }));
    assert.deepEqual(all('Page').map((props) => props.title).sort(), ['nav.developer.stores', title]);
    const names = all('Text').map((props) => props.children);
    assert.ok(names.includes(shown) && !names.includes(hidden), tab);
    await leave();
  }
});

test('the overview counts what the partner owns, and waits for nobody', async () => {
  const { PartnerOverview } = source('components/PartnerOverview.tsx');
  const stores = [link('mine', { createdByPartner: true }), link('client'), link('asked', { status: 'pending' })];
  unmount = await mount(element(PartnerOverview, { partnerId: 'p', partnerName: 'P', stores }));
  assert.deepEqual(all('Text', ({ variant }) => variant === 'heading2xl').map((props) => props.children), ['1']);
  assert.doesNotMatch(text(), /asked/);
});

test('an owner is offered no way to let a partner in, and can still remove one', async () => {
  const access = [
    link('approved', { partnerName: 'North' }),
    link('waiting', { partnerName: 'South', status: 'pending' }),
    link('builder', { partnerName: 'East', createdByPartner: true }),
    link('self', { partnerName: 'West', createdByPartner: true, partnerOwnsStore: true }),
  ];
  api(() => ({}));
  unmount = await mount(element(PartnerAccessSettings, { handle: 'shop', access, canManage: true }));
  assert.deepEqual([...new Set(all('Button').map((props) => props.children))], ['partnerAccess.remove']);
  assert.equal(all('Checkbox').length, 0);
  assert.equal(all('Button').length, 3, 'nobody is removed from a store of their own');
  assert.match(text(), /partnerAccess\.notOffered/);
  assert.equal(all('Badge', (props) => props.children === 'partnerAccess.status.notUsable').length, 1);
  // The one who built this store does work in it, and is shown as before.
  assert.match(text(), /partnerAccess\.hasFull/);

  await act(() => all('Button')[0].onClick());
  assert.deepEqual([asked[0].path, asked[0].body.grant], ['/auth/partner-access/approved/decide', false]);
});

test('looking through a kept account, only a partner is said to open nothing', async () => {
  const { AccessReview } = source('components/account/AccessReview.tsx');
  const entry = (kind) => ({ kind, id: kind, name: kind, email: null, roles: [], storeNames: ['Shop'] });
  for (const [kinds, times] of [[['person', 'app', 'address'], 0], [['person', 'partner', 'app'], 1]]) {
    unmount = await mount(element(AccessReview, { waiting: kinds.map(entry) }));
    assert.equal(all('Text', (props) => props.children === 'access.review.partnerNotOffered').length, times);
    await unmount();
  }
});

test('a store somebody cannot enter is named, and never replaced by another', () => {
  const stores = [{ handle: 'mine' }];
  for (const [path, answer] of [
    ['/store/client', 'client'], ['/store/client/content?x=/store/mine', 'client'],
    ['/store/mine', null], ['/organization/o', null], [null, null],
    ['/store/%3Cb%3Ewrite to us%3C%2Fb%3E', null],
  ]) assert.equal(storeTurnedAway(path, stores), answer, String(path));
});

test('the way into a store leads to that store or to a sentence, for a bookmark too', async () => {
  const { GET } = source('app/enter/[handle]/route.ts');
  const { default: StoreEntry } = source('app/page.tsx');
  const { StoreNotYours } = source('components/stores/StoreNotYours.tsx');
  api(({ path }) => (path === '/auth/session' ? { userId: 'u', storeId: null, permissions: [], stores: [{ id: 's', handle: 'mine' }] } : {}));
  const leads = (run) => run().then(() => null, (error) => error.redirectTo);
  const enter = (handle) =>
    leads(() => GET(new Request(`http://web/enter/${handle}`), { params: Promise.resolve({ handle }) }));

  assert.equal(await enter('mine'), '/store/mine');
  const turned = await enter('client');
  assert.equal(turned, '/?returnPath=%2Fstore%2Fclient');

  const home = (query) => StoreEntry({ searchParams: Promise.resolve(query) });
  const shown = await home({ returnPath: '/store/client' });
  assert.equal(shown.type, StoreNotYours);
  assert.equal(shown.props.handle, 'client');
  // Without a store in mind, the only one is still opened at once.
  assert.equal(await leads(() => home({})), '/enter/mine');
});

test('the sentences exist in both languages', () => {
  for (const key of [
    'partnerStores.ask.notOffered', 'partnerStores.status.notUsable', 'partnerStores.reach.notUsable',
    'partnerAccess.notOffered', 'partnerAccess.status.notUsable', 'partnerAccess.opensNothing', 'partnerAccess.asked',
    'partner.error.accessNotOffered', 'partner.error.handoverNotOffered', 'partnerStores.reach.noSeat', 'access.review.partnerNotOffered', 'store.notYours.title', 'store.notYours.body', 'store.notYours.others',
  ]) assert.ok(en[key] && fr[key] && en[key] !== fr[key], key);
});
