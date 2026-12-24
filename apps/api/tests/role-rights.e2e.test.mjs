/**
 * apps/api · tests/role-rights.e2e.test.mjs
 * Nobody raises themselves, or anybody else, by editing a role.
 *
 * Over HTTP, because the fault this holds was in what the request compared: the
 * rights somebody has in the store they stand in, against a role that people
 * hold in other stores or in the whole organisation. Whoever makes a store
 * administers it, and from there could write its rights into their own role.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { inviteWith } from './colleagues.mjs';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;
/** Runs the staff list and may open stores, and can do nothing inside them. */
const MANAGER = ['store.read', 'organization.users.read', 'organization.users.manage', 'stores.create'];

let api;
let ask;
let owner;

const ok = async (call, method, path, body) => {
  const answer = await call(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.status} ${JSON.stringify(answer.errors ?? answer.error)}`);
  return answer.data;
};
const refusalOf = (answer) => ({ status: answer.status, reason: (answer.errors?.[0] ?? answer.error)?.reason });

const newRole = (name, permissions, call = owner.admin) =>
  ok(call, 'POST', '/auth/organization/roles', { name: `${name} ${run}`, permissions });
const permissionsOf = async (roleId) =>
  (await ok(owner.admin, 'GET', '/auth/organization/roles')).roles.find(({ id }) => id === roleId).permissions;
const save = (call, role, permissions, name = role.name) =>
  call('POST', `/auth/organization/roles/${role.id}`, { name, permissions });
const goTo = (call, storeId) => ok(call, 'POST', '/auth/switch-store', { storeId });
const heldNow = async (call) => (await ok(call, 'GET', '/auth/session')).permissions;

let hired = 0;
async function hire(role, { everywhere = false, storeId = US } = {}) {
  const invited = await inviteWith(owner.admin, role.id, {
    ask: (method, path, body, call) => ok(call, method, path, body),
    storeId, run, as: `role-${++hired}`, everywhere,
  });
  return (await merchantOf(ask, { ...invited, storeId })).admin;
}
/** A store of the same organisation that this person made, and so administers. */
async function ownStore(call) {
  const handle = `lifted-${run}-${++hired}`;
  const store = await ok(call, 'POST', '/stores', { name: handle, handle });
  await goTo(call, store.id);
  return store.id;
}

before(async () => {
  if (skip) return;
  api = await startOwnApi('_rolerights', { MAIL_TRANSPORT: 'memory' });
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: US });
});
after(() => api?.stop());

test('somebody who makes a store cannot write its rights into their own role', { skip }, async () => {
  const role = await newRole('People desk', MANAGER);
  const manager = await hire(role, { everywhere: true });
  assert.equal((await manager('GET', '/content/pages')).status, 403);

  await ownStore(manager);
  const here = await heldNow(manager);
  assert.ok(here.includes('content.manage') && here.includes('files.write'), 'they administer the store they made');

  for (const [added, reason] of [
    ['content.manage', 'notYoursEverywhere'], ['files.write', 'notYoursEverywhere'], ['organization.manage', 'notYours'],
  ]) {
    const answer = await save(manager, role, [...MANAGER, added]);
    assert.deepEqual(refusalOf(answer), { status: 422, reason: `organization.roles.error.${reason}` }, added);
  }
  const { holding } = await ok(manager, 'GET', '/auth/organization/roles');
  assert.ok(!holding.includes('content.manage') && holding.includes('stores.create'), `the screen offers ${holding}`);
  assert.deepEqual([...(await permissionsOf(role.id))].sort(), [...MANAGER].sort());

  await goTo(manager, US);
  assert.ok(!(await heldNow(manager)).includes('content.manage'), 'nothing was gained in the other stores');
});

test('nor into a role a colleague holds, a new role, or one with another name', { skip }, async () => {
  const reader = await newRole('Reader', ['store.read', 'content.read']);
  const colleague = await hire(reader, { storeId: IN });
  const manager = await hire(await newRole('People desk two', MANAGER), { everywhere: true });
  await ownStore(manager);

  const wider = ['store.read', 'content.read', 'content.manage'];
  for (const answer of [
    await save(manager, reader, wider),
    await save(manager, reader, wider, `Content editor ${run}`),
    await manager('POST', '/auth/organization/roles', { name: `Mine ${run}`, permissions: wider }),
  ]) {
    assert.deepEqual(refusalOf(answer), { status: 422, reason: 'organization.roles.error.notYoursEverywhere' });
  }
  assert.ok(!(await heldNow(colleague)).includes('content.manage'));

  // Renaming it, or taking something away, adds nothing.
  assert.equal((await save(manager, reader, ['store.read', 'content.read'], `Readers ${run}`)).status, 200);
  assert.equal((await save(manager, reader, ['store.read'])).status, 200);
  assert.equal((await save(manager, reader, ['store.read', 'content.read'])).status, 422, 'and is not given back by them');
});

test('an owner still adds what they hold, and a built-in role answers nobody', { skip }, async () => {
  const role = await newRole('Helper', ['store.read']);
  assert.equal((await save(owner.admin, role, ['store.read', 'files.read', 'content.manage'])).status, 200);
  assert.deepEqual([...(await permissionsOf(role.id))].sort(), ['content.manage', 'files.read', 'store.read']);

  const { roles } = await ok(owner.admin, 'GET', '/auth/organization/roles');
  const builtIn = roles.find(({ system }) => system);
  assert.equal(refusalOf(await save(owner.admin, builtIn, ['store.read'])).reason, 'organization.roles.error.builtIn');
  assert.equal(
    refusalOf(await owner.admin('POST', `/auth/organization/roles/${builtIn.id}/delete`, {})).reason,
    'organization.roles.error.builtIn',
  );
});

test('a save without a description leaves the one the role has; an empty one takes it away', { skip }, async () => {
  const made = await ok(owner.admin, 'POST', '/auth/organization/roles', {
    name: `Described ${run}`, description: 'For the desk', permissions: ['store.read'],
  });
  const now = async () =>
    (await ok(owner.admin, 'GET', '/auth/organization/roles')).roles.find(({ id }) => id === made.id).description;
  await save(owner.admin, made, ['store.read']);
  assert.equal(await now(), 'For the desk');
  await owner.admin('POST', `/auth/organization/roles/${made.id}`, { name: made.name, description: '', permissions: ['store.read'] });
  assert.equal(await now(), null);
});
