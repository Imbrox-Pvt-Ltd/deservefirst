/**
 * Web · tests/partner-access.test.mjs
 * Working in a client's store: asked for by a partner, answered by the store,
 * and shown on both sides as what it is.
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
  const stores = [
    link('mine', { createdByPartner: true }), link('client', { confirmed: true, accessLevel: 'limited' }), link('old'),
    link('waiting', { status: 'pending' }),
  ];
  const { DeveloperStores } = source('components/DeveloperStores.tsx');
  unmount = await mount(element(PartnerStores, { orgId: 'o1', stores, open: ['mine', 'client'] }));
  assert.equal(button('partnerStores.open').length, 2);
  await act(() => button('partnerStores.open')[0].onClick());
  assert.equal(navigations.at(-1), 'push /dashboard/o1/stores/s-mine/login');

  assert.equal(all('Badge', (props) => props.children === 'partnerStores.status.notUsable').length, 1);
  assert.deepEqual(all('Link').map((props) => props.url), ['mine', 'client', 'old', 'waiting'].map((id) => `/dashboard/o1/stores/s-${id}`));
  assert.match(text(), /partnerStores\.reach\.notUsable/);
  assert.deepEqual([...new Set(all('Button').map((props) => props.children))], ['partnerStores.open']);
  await unmount();

  // Creating a store and asking for one; handing one over is not offered.
  unmount = await mount(element(DeveloperStores, { orgId: 'p', stores, open: ['mine'], canRequest: true }));
  assert.deepEqual(all('Page')[0].secondaryActions.map(({ url }) => url), ['/dashboard/p/stores/collaborations/new']);
  assert.deepEqual(all('TextField').map((props) => props.type), ['search']);
  assert.equal(all('Select').length, 0);
  await act(() => all('Page')[0].primaryAction.onAction());
  assert.equal(all('Modal', (props) => props.open)[0].title, 'partnerStores.dev.title');
  assert.equal(all('TextField', (props) => props.type !== 'search').length, 2);
});

test('a store of their own is theirs, whether or not this person can enter it', async () => {
  const stores = [link('ours', { createdByPartner: true })];
  unmount = await mount(element(PartnerStores, { orgId: 'o1', stores, open: [] }));
  assert.match(text(), /partnerStores\.status\.active/);
  assert.match(text(), /partnerStores\.reach\.noSeat/);
  assert.equal(all('Button').length, 0);
});

test('a member sees the stores and creates none', async () => {
  const { DeveloperStores } = source('components/DeveloperStores.tsx');
  unmount = await mount(element(DeveloperStores, { orgId: 'p', stores: [link('mine')], open: [], canRequest: false }));
  assert.deepEqual(all('Page').map((props) => [props.title, props.primaryAction, props.secondaryActions]), [['nav.developer.stores', undefined, undefined]]);
  assert.equal(all('Modal').length, 0);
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
  unmount = await mount(element(PartnerOverview, {
    partnerId: 'p', partnerName: 'P', stores, apps: null, modules: [], figures: null, leads: null, permissions: ['partner.read'],
  }));
  assert.deepEqual(all('Text', ({ as, variant }) => as === 'span' && variant === 'headingLg').map((props) => props.children), ['1']);
  assert.doesNotMatch(text(), /asked/);
});

test('the overview names nothing of a module that is off, or that this seat may not open', async () => {
  const { PartnerOverview } = source('components/PartnerOverview.tsx');
  const every = ['partner.read', 'finance.read', 'catalogs.read', 'referrals.read'];
  const show = async (over) => {
    const leave = await mount(element(PartnerOverview, { partnerId: 'p', partnerName: 'P', stores: [], apps: 3, modules: [], figures: null, leads: [], permissions: every, ...over }));
    const seen = [[...new Set(all('Link').map((props) => props.url))].sort(), all('EmptyState').length];
    await leave();
    return seen;
  };
  const always = ['/dashboard/p/stores', '/partners/p/settings'];
  assert.deepEqual(await show({}), [always, 0]);
  const on = ['apps', 'developer', 'distribution', 'catalogs'];
  assert.deepEqual(await show({ modules: on }), [
    ['/dashboard/p/apps', '/dashboard/p/catalogs', '/dashboard/p/stores', '/partners/p/payouts', '/partners/p/settings'], 1,
  ]);
  assert.deepEqual(await show({ modules: on, permissions: ['partner.read'] }), [['/dashboard/p/apps', ...always], 0]);
});

const GRANTABLE = ['store.read', 'catalog.read', 'catalog.write', 'content.read'].map((key) => ({ key, label: key, description: '' }));
const settings = (access, over = {}) => element(PartnerAccessSettings, {
  handle: 'shop', access, canManage: true, grantable: GRANTABLE, holding: ['catalog.read', 'content.read'], ...over,
});

test('an owner answers a partner with a list, no longer than their own rights', async () => {
  const access = [
    link('old', { partnerName: 'North' }),
    link('waiting', { partnerName: 'South', status: 'pending', accessLevel: 'limited', permissions: ['catalog.read', 'catalog.write'] }),
    link('builder', { partnerName: 'East', createdByPartner: true }),
    link('self', { partnerName: 'West', createdByPartner: true, partnerOwnsStore: true }),
    link('gone', { partnerName: 'Past', status: 'revoked' }),
  ];
  api(() => ({}));
  unmount = await mount(settings(access));
  assert.equal(all('Badge', (props) => props.children === 'partnerAccess.status.notUsable').length, 1);
  assert.match(text(), /partnerAccess\.hasFull/);
  assert.deepEqual(
    ['review', 'decline', 'remove', 'askAgain'].map((key) => button(`partnerAccess.${key}`).length), [2, 1, 2, 1],
    'nobody is removed from a store of their own',
  );

  await act(() => button('partnerAccess.review')[1].onClick());
  // Opening the admin is part of every answer, whatever this reader holds.
  const door = all('Checkbox', ({ label }) => label === 'store.read')[0];
  assert.deepEqual([door.checked, door.disabled, door.helpText], [true, true, 'roles.included']);
  // What they asked for and this reader does not hold is left out, and said.
  assert.match(text(), /partnerAccess\.review\.less/);
  await act(() => button('partnerAccess.approve')[0].onClick());
  assert.deepEqual([asked[0].path, asked[0].body], [
    '/auth/partner-access/waiting/decide', { grant: true, accessLevel: 'limited', permissions: ['store.read', 'catalog.read'] },
  ]);
  await act(() => button('partnerAccess.askAgain')[0].onClick());
  assert.equal(asked[1].path, '/auth/partner-access/gone/ask-again');
  await act(() => button('partnerAccess.remove')[0].onClick());
  assert.equal(asked.length, 2, 'asked first');
  await act(() => all('Modal', (props) => props.open)[0].primaryAction.onAction());
  assert.deepEqual([asked[2].path, asked[2].body.grant], ['/auth/partner-access/old/decide', false]);
});

test('ending an access names the pixels that partner had a hand in', async () => {
  const pixels = [{ id: 'px1', name: 'Stats', connected: true }, { id: 'px2', name: 'Old', connected: false }];
  api(() => ({}));
  const entry = link('one', { partnerName: 'North', confirmed: true, accessLevel: 'limited', pixels });
  unmount = await mount(settings([entry]));
  assert.equal(all('Link').length, 0);
  await act(() => button('partnerAccess.remove')[0].onClick());
  assert.deepEqual(all('Link').map((props) => [props.children, props.url]), [
    ['Stats', '/store/shop/settings/customer_events/pixels/custom/px1'], ['Old', '/store/shop/settings/customer_events/pixels/custom/px2'],
  ]);
  await unmount();
  // And afterwards, for whoever did not look then.
  unmount = await mount(settings([{ ...entry, status: 'revoked' }]));
  assert.equal(all('Link').length, 2);
});

test('whoever works for a partner can end its access, and give it none', async () => {
  const theirs = { partnerName: 'Mine', readerWorksThere: true };
  unmount = await mount(settings([link('a', { ...theirs, status: 'pending' }), link('b', { ...theirs, status: 'revoked' }), link('c', { ...theirs, confirmed: true })]));
  assert.deepEqual(['review', 'change', 'askAgain', 'decline', 'remove'].map((key) => button(`partnerAccess.${key}`).length), [0, 0, 0, 1, 1]);
  assert.match(text(), /partnerAccess\.yourOwn/);
});

test('removing somebody says which partners go with them, and which stay', async () => {
  const { PartnersLetIn } = source('components/staff/PartnersLetIn.tsx');
  const partner = (partnerName, storeId, ends) => ({ partnerId: partnerName, partnerName, storeId, storeName: storeId, ends });
  const person = { userId: 'u', stores: [{ id: 'us' }, { id: 'in' }], partnersLetIn: [partner('North', 'us', true), partner('South', 'in', false)] };
  for (const [props, titles] of [
    [{}, ['staff.partners.end', 'staff.partners.stay']], [{ storeId: 'us' }, ['staff.partners.end']],
    [{ storeId: 'in' }, ['staff.partners.stay']], [{ person: { ...person, partnersLetIn: [] } }, []],
  ]) {
    unmount = await mount(element(PartnersLetIn, { person, ...props }));
    assert.deepEqual(all('Banner').map(({ title }) => title), titles);
    await unmount();
  }
});

test('whoever may not manage partners reads the list and answers nothing', async () => {
  unmount = await mount(settings([link('waiting', { partnerName: 'South', status: 'pending' })], { canManage: false }));
  assert.equal(all('Button').length, 0);
});

test('a client’s store is asked for with a list, and a refusal keeps it', async () => {
  const { StoreAccessRequest } = source('components/developer/StoreAccessRequest.tsx');
  let answer = { ok: false, reason: 'partner.error.noSuchStore', field: 'storeHandle' };
  const sent = [];
  source('app/actions/developer.ts').askForStore = async (...input) => (sent.push(input), answer);
  unmount = await mount(element(StoreAccessRequest, { orgId: 'o1', permissions: GRANTABLE }));
  const primary = () => all('Page')[0].primaryAction;
  const store = () => all('TextField', (props) => props.label === 'storeRequest.store')[0];
  assert.equal(primary().disabled, true);
  await act(() => store().onChange('acme'));
  assert.equal(primary().disabled, true, 'nothing chosen yet');
  const door = () => all('Checkbox', ({ label }) => label === 'store.read')[0];
  assert.deepEqual([door().checked, door().disabled, door().helpText], [true, true, 'roles.included']);
  await act(() => button('storeRequest.all')[0].onClick());
  await act(() => button('storeRequest.none')[0].onClick());
  assert.equal(door().checked, true, 'not to be taken out');
  await act(() => button('storeRequest.all')[0].onClick());
  await act(() => primary().onAction());
  assert.deepEqual(sent, [['o1', 'acme', ['store.read', 'catalog.read', 'catalog.write', 'content.read']]]);
  assert.deepEqual([store().value, store().error], ['acme', 'partner.error.noSuchStore']);
  answer = { ok: true, data: {} };
  await act(() => primary().onAction());
  assert.equal(navigations.at(-2) ?? navigations.at(-1), 'push /dashboard/o1/stores');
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
    'partnerStores.status.notUsable', 'partnerStores.reach.notUsable',
    'roles.included', 'partnerAccess.body', 'partnerAccess.status.notUsable', 'partnerAccess.opensNothing', 'partnerAccess.asked',
    'partner.error.accessNotOffered', 'partner.error.handoverNotOffered', 'partnerStores.reach.noSeat', 'access.review.partnerNotOffered', 'store.notYours.title', 'store.notYours.body', 'store.notYours.others',
  ]) assert.ok(en[key] && fr[key] && en[key] !== fr[key], key);
});
