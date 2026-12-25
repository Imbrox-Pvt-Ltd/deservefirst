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
  const { DeveloperStores } = source('components/DeveloperStores.tsx');
  unmount = await mount(element(PartnerStores, { own: false, orgId: 'o1', stores, open: ['mine'] }));
  assert.equal(button('partnerStores.open').length, 1);
  await act(() => button('partnerStores.open')[0].onClick());
  assert.equal(navigations.at(-1), 'push /dashboard/o1/stores/s-mine/login');

  assert.match(text(), /partnerStores\.status\.notUsable/);
  assert.match(text(), /partnerStores\.reach\.notUsable/);
  assert.deepEqual([...new Set(all('Button').map((props) => props.children))], ['partnerStores.open']);
  await unmount();

  // Creating a store stays; asking for one and handing one over are gone.
  unmount = await mount(element(DeveloperStores, { orgId: 'p', tab: 'collaborations', stores, open: ['mine'], canRequest: true }));
  assert.match(text(), /partnerStores\.ask\.notOffered/);
  assert.equal(all('TextField').length + all('Select').length, 0);
  await act(() => all('Page')[0].primaryAction.onAction());
  assert.equal(all('Modal', (props) => props.open)[0].title, 'partnerStores.dev.title');
  assert.equal(all('TextField').length, 2);
});

test('a store of their own is theirs, whether or not this person can enter it', async () => {
  const stores = [link('ours', { createdByPartner: true })];
  unmount = await mount(element(PartnerStores, { own: true, orgId: 'o1', stores, open: [] }));
  assert.match(text(), /partnerStores\.status\.active/);
  assert.match(text(), /partnerStores\.reach\.noSeat/);
  assert.equal(all('Button').length, 0);
});

test('their own stores and those of clients stand under different tabs, and a member creates none', async () => {
  const { DeveloperStores } = source('components/DeveloperStores.tsx');
  const stores = [link('mine', { createdByPartner: true }), link('client')];
  for (const [tab, shown, hidden] of [['dev', 'mine', 'client'], ['collaborations', 'client', 'mine']]) {
    const leave = await mount(element(DeveloperStores, { orgId: 'p', tab, stores, open: [], canRequest: false }));
    assert.deepEqual(all('Page').map((props) => [props.title, props.primaryAction]), [['nav.developer.stores', undefined]]);
    const names = all('Text').map((props) => props.children);
    assert.ok(names.includes(shown) && !names.includes(hidden), tab);
    await leave();
  }
});

test('somebody is removed from the team only after a question, and only by an owner', async () => {
  const { PartnerTeam } = source('components/PartnerTeam.tsx');
  const removed = [];
  source('app/actions/partners.ts').removeStaff = async (...ids) => (removed.push(ids), { ok: true });
  const staff = [
    { id: 'o', userId: 'u1', role: 'owner', status: 'active', name: 'Ada', email: null },
    { id: 'm', userId: 'u2', role: 'member', status: 'active', name: 'Ben', email: null },
  ];
  const leave = await mount(element(PartnerTeam, { partnerId: 'p', staff, canManage: false }));
  assert.equal(all('Button').length, 0);
  await leave();

  unmount = await mount(element(PartnerTeam, { partnerId: 'p', staff, canManage: true }));
  await act(() => button('team.remove')[0].onClick());
  assert.deepEqual(removed, []);
  const [asks] = all('Modal', (props) => props.open);
  assert.match(asks.title, /Ben/);
  await act(() => asks.primaryAction.onAction());
  assert.deepEqual(removed, [['p', 'm']]);
});

test('a store that could not be created keeps its words, and says why beside the field', async () => {
  const { CreateStoreDialog } = source('components/partners/CreateStoreDialog.tsx');
  const closed = [];
  const actions = source('app/actions/partner-stores.ts');
  actions.createDevelopmentStore = async () => ({ ok: false, reason: 'identity.error.handleTaken', field: 'handle' });
  unmount = await mount(element(CreateStoreDialog, { partnerId: 'p', open: true, onClose: () => closed.push(1) }));
  const field = (label) => all('TextField').find((props) => props.label === label);
  await act(() => field('partnerStores.dev.name').onChange('Shop'));
  await act(() => field('partnerStores.dev.address').onChange('taken'));
  await act(() => all('Modal')[0].primaryAction.onAction());
  assert.equal(field('partnerStores.dev.address').error, 'identity.error.handleTaken');
  assert.equal(field('partnerStores.dev.name').value, 'Shop');

  actions.createDevelopmentStore = async () => { throw new TypeError('fetch failed'); };
  await act(() => all('Modal')[0].primaryAction.onAction());
  assert.match(text(), /cms\.create\.notKnown/);
  assert.equal(field('partnerStores.dev.address').value, 'taken');
  assert.deepEqual(closed, []);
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
