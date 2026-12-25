/**
 * Web · tests/organization-screen.test.mjs
 * The organization screen: one name for the tab, tables for what is under the
 * organization, and no way to change it for somebody who may not.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';

import { act, all, element, mount, source } from './mount.mjs';

const { OrganizationDetails } = source('components/OrganizationDetails.tsx');
const actions = source('app/actions/organization.ts');

let unmount = async () => {};
afterEach(() => unmount());

const profile = {
  id: 'o', name: 'Acme', version: 3, memberCount: 2,
  entities: [
    { id: 'e1', name: 'Acme GmbH', countryCode: 'DE', companyType: 'GmbH', archivedAt: null },
    { id: 'e2', name: 'Old Ltd', countryCode: 'GB', companyType: null, archivedAt: '2026-01-01T00:00:00.000Z' },
  ],
  stores: [{ id: 's1', handle: 'shop', name: 'Shop', type: 'development', status: 'active', businessEntityId: 'e1' }],
};
const show = async (over = {}) => {
  unmount = await mount(element(OrganizationDetails, {
    profile, staff: null, canManage: true, canManageEntities: true, countries: [{ value: 'DE', label: 'Germany' }],
    currentUserId: 'u', locale: 'en', ...over,
  }));
};
const button = (words) => all('Button', (props) => props.children === words)[0];
const field = (label) => all('TextField').find((props) => props.label === label);

test('its heading is the organization, and the tab keeps the name the page around it gives', async () => {
  await show();
  const [{ title, windowTitle }] = all('Page');
  assert.equal(title, 'Acme');
  // Each of the two puts its own name back when the other changes it: with two
  // different names the browser never comes to rest.
  const page = readFileSync(
    new URL('../app/organization/[orgId]/settings/organization-details/page.tsx', import.meta.url), 'utf8',
  );
  assert.equal(windowTitle, /<StandaloneMain titleKey="([^"]+)"/.exec(page)[1]);
});

test('companies and stores stand in tables', async () => {
  await show();
  assert.deepEqual(all('Row').map(({ id }) => id), ['e1', 'e2', 's1']);
  assert.ok(all('Link').some(({ url }) => url === '/enter/shop'));
});

test('a refused name is explained in the dialog, which keeps what was typed', async () => {
  const sent = [];
  actions.renameOrganization = async (...args) => (sent.push(args), { ok: false, error: 'Taken' });
  await show();
  await act(() => all('Page')[0].secondaryActions[0].onAction());
  await act(() => field('organization.name').onChange('Other'));
  const open = () => all('Modal', (props) => props.open)[0];
  await act(() => open().primaryAction.onAction());
  assert.deepEqual(sent, [['o', 'Other', 3]]);
  assert.equal(field('organization.name').value, 'Other');
  assert.equal(all('Banner').length, 1);
  assert.ok(open());
});

test('somebody who may only look is offered no change', async () => {
  await show({ canManage: false, canManageEntities: false });
  assert.deepEqual(all('Page')[0].secondaryActions.map(({ url }) => url), ['/organization/o/settings/partner-program'], 'a link, and nothing to do');
  assert.equal(button('organization.entities.new'), undefined);
  assert.equal(button('organization.entities.archive'), undefined);
});
