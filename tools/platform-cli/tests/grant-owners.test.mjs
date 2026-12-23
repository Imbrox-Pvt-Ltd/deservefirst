/**
 * Platform CLI · tests/grant-owners.test.mjs
 * When somebody certainly created an organisation, and every way they might not
 * have. Reading and writing are held by `organization-owner.e2e.test.mjs`.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { certainOwner } from '../src/grant-owners.mjs';

const MADE = 'Created with the store, for whoever created it.';
const admin = (user_id, store_id, over = {}) => ({
  user_id, store_id, name: 'Store administrator', system: 1, description: MADE, permissions: '["store.staff.manage"]', ...over,
});
const seat = (user_id, store_id, over = {}) => ({
  user_id, store_id, status: 'active', invited_by: null, invitation_id: null, ...over,
});
const facts = (over = {}) => ({
  stores: [
    { id: 'second', created_at: '2026-02-01', deleted_at: null },
    { id: 'first', created_at: '2026-01-01', deleted_at: null },
  ],
  seats: [seat('mina', 'first'), seat('mina', 'second')],
  grants: [admin('mina', 'first'), admin('mina', 'second')],
  partnerStores: new Set(),
  users: new Map([['mina', { status: 'active' }], ['ravi', { status: 'active' }]]),
  ...over,
});
const author = { name: 'Blog author', system: 0, description: '', permissions: '["content.manage"]' };

test('the only administrator, who made the first store, is its owner', () => {
  assert.deepEqual(certainOwner(facts()), { userId: 'mina' });
  const withAuthor = facts({ grants: [admin('mina', 'first'), admin('ravi', 'first', author)] });
  assert.deepEqual(certainOwner(withAuthor), { userId: 'mina' }, 'an author takes nothing away');
});

for (const [why, over, reason] of [
  ['somebody holds an organisation role', { grants: [admin('mina', 'first'), admin('ravi', null, author)] }, /already holds/],
  ['two administrators', { grants: [admin('mina', 'first'), admin('ravi', 'second')] }, /2 people/],
  ['a second person who may manage staff by a role of their own', { grants: [admin('mina', 'first'), admin('ravi', 'first', { ...author, permissions: ['store.staff.manage'] })] }, /2 people/],
  ['the administrator was invited', { seats: [seat('mina', 'first', { invited_by: 'ravi' })] }, /did not create/],
  ['the administrator came by a link', { seats: [seat('mina', 'first', { invitation_id: 'i' })] }, /did not create/],
  ['their seat was taken away', { seats: [seat('mina', 'first', { status: 'revoked' })] }, /did not create/],
  ['they made only a later store', { grants: [admin('mina', 'second')] }, /did not create/],
  ['their role was given, not made with the store', { grants: [admin('mina', 'first', { description: '' })] }, /did not create/],
  ['the first store was somebody else’s and is deleted', { stores: [{ id: 'gone', created_at: '2025-01-01', deleted_at: '2025-02-01' }, { id: 'first', created_at: '2026-01-01', deleted_at: null }] }, /did not create/],
  ['a partner is linked', { partnerStores: new Set(['second']) }, /partner/],
  ['the account is suspended', { users: new Map([['mina', { status: 'suspended' }]]) }, /not active/],
  ['the account is gone', { users: new Map() }, /not active/],
  ['nobody administers it', { grants: [] }, /nobody/],
  ['every store is deleted', { stores: [{ id: 'first', created_at: '2026-01-01', deleted_at: '2026-02-01' }] }, /no store/],
]) {
  test(`left alone: ${why}`, () => assert.match(certainOwner(facts(over)).skip, reason));
}
