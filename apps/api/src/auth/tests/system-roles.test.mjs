/**
 * Auth · tests/system-roles.test.mjs
 * Whether a role that already exists learns about a module installed later.
 *
 * The failure these pin is not hypothetical: a store seeded before the files
 * module landed had an owner who could not open the media library, and the same
 * was quietly true of `catalog.read` and two dozen others for every store on the
 * install. A role's permissions are a list written when the role was made, and
 * without reconciliation nothing ever goes back for it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { reconcileSystemRoles } from '../../../dist/auth/domain/index.js';

const storeAdmin = {
  id: 'role-store',
  name: 'Store administrator',
  category: 'store',
  system: true,
  permissions: ['store.read', 'orders.read'],
};

const declared = [
  { key: 'store.read', categories: ['store'] },
  { key: 'orders.read', categories: ['store'] },
  // The module installed after the role was created.
  { key: 'files.read', categories: ['store'] },
  { key: 'files.write', categories: ['store'] },
  // Belongs to somebody else entirely.
  { key: 'partner.read', categories: ['partner'] },
  { key: 'platform.modules.manage', categories: ['platform'] },
];

test('a system role gains what a newly installed module declares', () => {
  const [change] = reconcileSystemRoles([storeAdmin], declared);
  assert.deepEqual(change.added, ['files.read', 'files.write']);
  assert.ok(change.permissions.includes('store.read'), 'it keeps what it had');
});

test('it never gains another scope’s permissions', () => {
  /**
   * The check that stops this becoming an escalation. `partner.*` governs an
   * agency and `platform.*` governs every store at once; a store's own
   * administrator holds neither, however many modules declare them.
   */
  const [change] = reconcileSystemRoles([storeAdmin], declared);
  assert.ok(!change.permissions.includes('partner.read'));
  assert.ok(!change.permissions.includes('platform.modules.manage'));
});

test('a role a merchant customised is left alone', () => {
  /**
   * Somebody who edited "Staff" to remove refunds meant it. Granting it back on
   * the next deploy would be the platform overriding a decision about who can
   * move money — silently, and on a schedule nobody is watching.
   */
  const custom = { ...storeAdmin, id: 'role-custom', system: false };
  assert.deepEqual(reconcileSystemRoles([custom], declared), []);
});

test('nothing is ever taken away', () => {
  /**
   * Additive on purpose. A role holding something no longer declared — granted
   * by a migration, an operator, a module since removed — keeps it. Revoking is
   * a decision with consequences and has to be made somewhere a person reads,
   * not as a side effect of booting.
   */
  const extra = { ...storeAdmin, permissions: [...storeAdmin.permissions, 'granted.by.hand'] };
  const [change] = reconcileSystemRoles([extra], declared);
  assert.ok(change.permissions.includes('granted.by.hand'));
});

test('a role that is already current is not rewritten', () => {
  // A steady-state boot must do no writes at all, or every deploy churns every
  // role row and the audit trail becomes noise.
  const current = {
    ...storeAdmin,
    permissions: ['store.read', 'orders.read', 'files.read', 'files.write'],
  };
  assert.deepEqual(reconcileSystemRoles([current], declared), []);
});

test('a role with no category is skipped rather than guessed at', () => {
  const uncategorised = { ...storeAdmin, category: null };
  assert.deepEqual(reconcileSystemRoles([uncategorised], declared), []);
});

test('an organization role gains organization permissions, not store ones', () => {
  const owner = {
    id: 'role-org',
    name: 'Organization owner',
    category: 'organization',
    system: true,
    permissions: [],
  };
  const withOrg = [...declared, { key: 'organization.read', categories: ['organization'] }];
  const [change] = reconcileSystemRoles([owner], withOrg);
  assert.deepEqual(change.added, ['organization.read']);
});
