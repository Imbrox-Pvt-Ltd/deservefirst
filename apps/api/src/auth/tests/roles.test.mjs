/**
 * Auth · tests/roles.test.mjs
 * Roles an organisation writes for itself, and the three ways they go wrong.
 *
 * The rule that matters most cannot be exercised over HTTP with the seed
 * account, because that owner holds every permission a merchant's role may
 * carry: **a role may only grant what the person writing it already holds**.
 * Without it, anybody who can create a role can write one with everything on
 * the platform and assign it to themselves, and the create screen becomes the
 * escalation. B17-006 was the same lesson arriving from the other direction —
 * an invite chooser offering a platform-operator role.
 *
 * The other two: platform permissions are an operator's and never a merchant's
 * to hand out, and a built-in role cannot be edited or deleted, because the
 * platform refers to those by name — the invite chooser, the last-administrator
 * check and the seed all do.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { RoleRuleError, RoleService } from '../../../dist/auth/application/role-service.js';

const CATALOGUE = [
  { key: 'content.read', label: 'View content', description: '', category: 'store' },
  { key: 'content.manage', label: 'Manage content', description: '', category: 'store' },
  { key: 'organization.users.manage', label: 'Manage users', description: '', category: 'organization' },
  // Declared for two categories, exactly as some real permissions are.
  { key: 'content.read', label: 'View content', description: '', category: 'organization' },
  // An operator's. A merchant's role must never be able to carry it.
  { key: 'platform.modules.manage', label: 'Manage modules', description: '', category: 'platform' },
];

const build = (roles = [], over = {}) => {
  const state = { roles: [...roles] };
  const service = new RoleService({
    newId: () => `role-${state.roles.length + 1}`,
    list: async () => state.roles,
    insert: async (role) => {
      state.roles.push({ ...role, system: false, memberCount: 0 });
    },
    update: async (_organizationId, roleId, changes) => {
      const role = state.roles.find((entry) => entry.id === roleId);
      Object.assign(role, changes);
    },
    remove: async (_organizationId, roleId) => {
      state.roles = state.roles.filter((entry) => entry.id !== roleId);
    },
    heldInStores: async () => false,
    isOrganizationOnly: (key) => key.startsWith('organization.'),
    grantable: () => CATALOGUE,
    ...over,
  });
  return { service, state };
};

const EVERYTHING = ['content.read', 'content.manage', 'organization.users.manage'];

test('the grantable list is organisation and store permissions only, one entry per key', () => {
  const { service } = build();
  const keys = service.grantable().map((entry) => entry.key);

  assert.ok(!keys.includes('platform.modules.manage'), 'a merchant role must not carry an operator’s');
  assert.equal(
    keys.filter((key) => key === 'content.read').length,
    1,
    'a permission declared for two categories must not appear twice in the chooser',
  );
});

test('a role is created with the permissions chosen', async () => {
  const { service, state } = build();
  const role = await service.create({
    organizationId: 'org-1',
    name: 'Content editor',
    description: 'Writes pages, and nothing else.',
    permissions: ['content.read', 'content.manage'],
    actingPermissions: EVERYTHING,
  });

  assert.equal(role.system, false);
  assert.deepEqual(role.permissions, ['content.read', 'content.manage']);
  assert.equal(state.roles.length, 1);
});

test('you cannot grant a permission you do not hold yourself', async () => {
  /**
   * The escalation this whole file exists for. Somebody who can write roles but
   * cannot manage users must not be able to write a role that can, and then
   * wear it.
   */
  const { service, state } = build();

  await assert.rejects(
    () =>
      service.create({
        organizationId: 'org-1',
        name: 'Quietly powerful',
        description: null,
        permissions: ['content.read', 'organization.users.manage'],
        actingPermissions: ['content.read', 'content.manage'],
      }),
    (error) => error instanceof RoleRuleError && /do not have "Manage users"/.test(error.message),
  );
  assert.equal(state.roles.length, 0, 'a refused role must not be half-written');
});

test('a platform permission cannot be put in a merchant’s role', async () => {
  const { service } = build();
  await assert.rejects(
    () =>
      service.create({
        organizationId: 'org-1',
        name: 'Sneaky',
        description: null,
        permissions: ['platform.modules.manage'],
        // Even for somebody who somehow holds it.
        actingPermissions: [...EVERYTHING, 'platform.modules.manage'],
      }),
    (error) => error instanceof RoleRuleError && /cannot grant/.test(error.message),
  );
});

test('a role that grants nothing is refused', async () => {
  const { service } = build();
  await assert.rejects(
    () =>
      service.create({
        organizationId: 'org-1',
        name: 'Empty',
        description: null,
        permissions: [],
        actingPermissions: EVERYTHING,
      }),
    (error) => error instanceof RoleRuleError && error.field === 'permissions',
  );
});

test('two roles cannot share a name, however it is cased', async () => {
  const { service } = build([
    { id: 'r1', name: 'Content editor', description: null, permissions: ['content.read'], system: false, memberCount: 0 },
  ]);

  await assert.rejects(
    () =>
      service.create({
        organizationId: 'org-1',
        name: 'content EDITOR',
        description: null,
        permissions: ['content.read'],
        actingPermissions: EVERYTHING,
      }),
    (error) => error instanceof RoleRuleError && error.field === 'name',
  );
});

test('a built-in role cannot be edited or deleted', async () => {
  const { service } = build([
    {
      id: 'seed-role-owner',
      name: 'Organization owner',
      description: null,
      permissions: ['organization.users.manage'],
      system: true,
      memberCount: 1,
    },
  ]);

  await assert.rejects(
    () =>
      service.update({
        organizationId: 'org-1',
        roleId: 'seed-role-owner',
        name: 'Owner but harmless',
        description: null,
        permissions: ['content.read'],
        actingPermissions: EVERYTHING,
      }),
    (error) => error instanceof RoleRuleError && /built-in/.test(error.message),
  );

  await assert.rejects(
    () => service.remove('org-1', 'seed-role-owner'),
    (error) => error instanceof RoleRuleError && /built-in/.test(error.message),
  );
});

test('a role somebody holds cannot be deleted from under them', async () => {
  const { service } = build([
    { id: 'r1', name: 'Content editor', description: null, permissions: ['content.read'], system: false, memberCount: 3 },
  ]);

  await assert.rejects(
    () => service.remove('org-1', 'r1'),
    (error) => error instanceof RoleRuleError && /3 people hold that role/.test(error.message),
  );
});

test('an unheld role is deleted', async () => {
  const { service, state } = build([
    { id: 'r1', name: 'Content editor', description: null, permissions: ['content.read'], system: false, memberCount: 0 },
  ]);

  await service.remove('org-1', 'r1');
  assert.equal(state.roles.length, 0);
});

test('a role people hold in one store cannot be edited into one for the whole organisation', async () => {
  const held = { id: 'role-1', name: 'Writer', permissions: ['content.read'], system: false, memberCount: 2 };
  const change = (service) =>
    service.update({
      organizationId: 'org-1',
      roleId: 'role-1',
      name: 'Writer',
      description: null,
      permissions: ['content.read', 'organization.users.manage'],
      actingPermissions: EVERYTHING,
    });
  const inStores = build([held], { heldInStores: async () => true });
  await assert.rejects(change(inStores.service), (error) => error.reason === 'organization.roles.error.heldInStores');
  await change(build([held]).service);
});
