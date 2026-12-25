/**
 * Web · tests/developer-app-screens.test.mjs
 * An app's pages on the Dev Dashboard: its secret is shown by asking for it, a
 * released version is only read, and distribution is chosen once.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { canBeInstalled, consentPath, storeHandleIn } from '../lib/install-link.ts';
import { act, all, element, given, mount, navigations, source, text } from './mount.mjs';

const actions = source('app/actions/developer.ts');
let unmount = async () => {};
afterEach(() => unmount());

const version = (over = {}) => ({
  id: 'v1', name: 'notes-1', message: null, status: 'released', current: true, appName: 'Notes', scopes: ['read_products'],
  redirectUris: ['https://a.example/cb'], appUrl: null, webhookApiVersion: '2026-01',
  createdAt: '2026-08-02T10:00:00.000Z', createdBy: 'Ada', releasedAt: '2026-08-02T11:00:00.000Z', releasedBy: 'Ben', ...over,
});
const app = (over = {}) => ({
  id: 'a', name: 'Notes', handle: 'notes', status: 'draft', suspendedReason: null, distribution: 'public', distributionChosen: false,
  appUrl: null, redirectUris: ['https://a.example/cb'], requestedScopes: ['read_products'], clientId: 'client', version: 4,
  clientSecretAt: '2026-08-01T00:00:00.000Z', installs: 0, versions: [version()], webhookApiVersions: ['2026-01'], ...over,
});
const button = (words) => all('Button', (props) => props.children === words);
const page = () => all('Page')[0];
const openModal = () => all('Modal', (props) => props.open)[0];

test('a new secret is shown once, after a question, and is gone with its dialog', async () => {
  const { AppSettings } = source('components/developer/AppSettings.tsx');
  const sent = [];
  actions.replaceAppSecret = async (...input) => (sent.push(input), { ok: true, data: { clientSecret: 'brand-new-value' } });
  unmount = await mount(element(AppSettings, { orgId: 'o', app: app(), canManage: true }));
  await act(() => button('app.secret.rotate')[0].onClick());
  assert.deepEqual(sent, []);
  await act(() => openModal().primaryAction.onAction());
  assert.deepEqual(sent, [['o', 'a', 4]]);
  assert.match(text(), /brand-new-value/);
  await act(() => openModal().primaryAction.onAction());
  assert.doesNotMatch(text(), /brand-new-value/);
  await unmount();

  unmount = await mount(element(AppSettings, { orgId: 'o', app: app(), canManage: false }));
  assert.equal(button('app.secret.rotate').length, 0);
});

test('distribution is confirmed once, and then only carried out', async () => {
  const { AppDistribution } = source('components/developer/AppDistribution.tsx');
  const sent = [];
  actions.chooseDistribution = async (...input) => (sent.push(input), { ok: true });
  unmount = await mount(element(AppDistribution, { orgId: 'o', app: app(), canManage: true }));
  assert.equal(button('app.distribution.confirm')[0].disabled, true);
  await act(() => given((props) => props.type === 'radio' && props.value === 'custom').onChange());
  await act(() => button('app.distribution.confirm')[0].onClick());
  assert.deepEqual(sent, [['o', 'a', 'custom', 4]]);
  await unmount();

  for (const [over, publish, links] of [
    [{ distribution: 'custom' }, 0, 1], [{ distribution: 'public' }, 1, 0], [{ distribution: 'public', status: 'published' }, 0, 1],
    [{ distribution: 'custom', status: 'suspended', suspendedReason: 'Stopped' }, 0, 0],
  ]) {
    unmount = await mount(element(AppDistribution, { orgId: 'o', app: app({ distributionChosen: true, ...over }), canManage: true }));
    assert.equal(button('app.distribution.confirm').length, 0);
    assert.deepEqual([button('partnerApps.publish').length, all('TextField').length], [publish, links], JSON.stringify(over));
    await unmount();
  }
});

test('the install link names the store, the app and its own redirect, and exists only when installing works', () => {
  assert.equal(
    consentPath(app(), 'shop'), '/store/shop/oauth/authorize?client_id=client&redirect_uri=https%3A%2F%2Fa.example%2Fcb',
  );
  assert.deepEqual(['shop', ' https://Shop.example.com/a ', 'a b', '', '../x'].map(storeHandleIn), ['shop', 'shop', null, null, null]);
  assert.deepEqual(
    [{}, { distributionChosen: true }, { distributionChosen: true, distribution: 'custom' }, { status: 'published' }, { status: 'suspended', distribution: 'custom', distributionChosen: true }]
      .map((over) => canBeInstalled(app(over))),
    [false, false, true, true, false],
  );
});

test('a version is written, released after a question, and a failed release makes no second draft', async () => {
  const { AppVersionForm } = source('components/developer/AppVersionForm.tsx');
  const sent = [];
  let release = { ok: false, reason: 'app.error.needsApproval', params: { scopes: 'x' } };
  actions.saveVersion = async (...input) => (sent.push(input), { ok: true, data: { id: 'v2' } });
  actions.releaseAppVersion = async () => release;
  unmount = await mount(element(AppVersionForm, { orgId: 'o', app: app(), draft: null, scopes: [] }));
  const field = (label) => all('TextField').find((props) => props.label === label);
  assert.equal(field('app.version.scopes').value, 'read_products');
  await act(() => field('app.version.scopes').onChange('read_products, write_products,'));
  await act(() => page().primaryAction.onAction());
  assert.equal(sent.length, 0);
  await act(() => openModal().primaryAction.onAction());
  assert.deepEqual([sent[0][2], sent[0][3].scopes], [null, ['read_products', 'write_products']]);
  assert.match(text(), /app\.error\.needsApproval/);
  assert.equal(field('app.version.scopes').value, 'read_products, write_products,');
  release = { ok: true, data: { id: 'v2' } };
  await act(() => page().primaryAction.onAction());
  await act(() => openModal().primaryAction.onAction());
  assert.equal(sent[1][2], 'v2');
  assert.ok(navigations.some((entry) => entry === 'push /dashboard/o/apps/a/versions/v2'));
});

test('a released version has nothing to change it with', async () => {
  const { AppVersionView } = source('components/developer/AppVersionView.tsx');
  unmount = await mount(element(AppVersionView, { orgId: 'o', app: app(), version: version() }));
  assert.equal(all('TextField').length + all('Checkbox').length, 0);
  assert.deepEqual([page().primaryAction, page().secondaryActions], [undefined, undefined]);
  assert.match(text(), /read_products/);
});

test('the overview and the list lead to the same pages, and a member is offered no change', async () => {
  const { AppOverview } = source('components/AppOverview.tsx');
  const { AppVersions } = source('components/AppVersions.tsx');
  const urls = () => [...all('Link'), ...all('Button')].map((props) => props.url).filter(Boolean);
  const base = '/dashboard/o/apps/a';
  for (const canManage of [true, false]) {
    unmount = await mount(element(AppOverview, { orgId: 'o', app: app(), modules: [], stores: [], canManage }));
    for (const path of ['/settings', '/distribution', '/versions', '/versions/v1']) assert.ok(urls().includes(`${base}${path}`), path);
    assert.equal(urls().includes(`${base}/versions/new`), canManage);
    assert.equal(button('app.install').length, 0, 'nothing can install it yet');
    await unmount();
    unmount = await mount(element(AppVersions, { orgId: 'o', app: app(), canManage }));
    assert.deepEqual(urls(), [`${base}/versions/v1`]);
    assert.equal(page().primaryAction?.url, canManage ? `${base}/versions/new` : undefined);
    await unmount();
  }
  unmount = await mount(element(AppOverview, {
    orgId: 'o', app: app({ status: 'published' }), modules: [], stores: [{ handle: 'mine', name: 'Mine' }], canManage: true,
  }));
  await act(() => button('app.install')[0].onClick());
  await act(() => openModal().primaryAction.onAction());
  assert.match(navigations.at(-1), /^push \/store\/mine\/oauth\/authorize\?/);
});
