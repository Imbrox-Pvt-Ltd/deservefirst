/**
 * Platform CLI · tests/grant-owners.test.mjs
 * When somebody certainly created an organisation, and every way they might not
 * have. Reading and writing are held by `organization-owner.e2e.test.mjs`.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { certainOwner, namedOwner, printOwners } from '../src/grant-owners.mjs';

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
  links: [],
  users: new Map([['mina', { status: 'active' }], ['ravi', { status: 'active' }]]),
  ...over,
});
const link = (status, over = {}) => ({
  store_id: 'first', store: 'Mina Notes', partner: 'Studio Pat', status, deleted_at: null, people: new Set(['pat']), ...over,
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
  ['a partner may work there', { links: [link('active')] }, /Studio Pat is linked to its store Mina Notes \(active\)/],
  ['a partner asks to work there', { links: [link('pending')] }, /\(pending\)/],
  ['a partner’s access is paused', { links: [link('revoked'), link('paused')] }, /\(paused\)/],
  ['it was opened by the partner whose access was removed', { links: [link('revoked', { people: new Set(['pat', 'mina']) })] }, /works for the partner Studio Pat/],
  ['the same, with the record deleted', { links: [link('active', { deleted_at: '2026-03-01', people: new Set(['mina']) })] }, /works for the partner/],
  ['the account is suspended', { users: new Map([['mina', { status: 'suspended' }]]) }, /not active/],
  ['the account is gone', { users: new Map() }, /not active/],
  ['nobody administers it', { grants: [] }, /nobody/],
  ['every store is deleted', { stores: [{ id: 'first', created_at: '2026-01-01', deleted_at: '2026-02-01' }] }, /no store/],
]) {
  test(`left alone: ${why}`, () => assert.match(certainOwner(facts(over)).skip, reason));
}

test('a partner who was removed or refused does not stand in the way', () => {
  for (const past of [link('revoked'), link('pending', { deleted_at: '2026-03-01' })]) {
    assert.deepEqual(certainOwner(facts({ links: [past] })), { userId: 'mina' });
  }
});

const mina = { id: 'mina', status: 'active', email_verified_at: '2026-01-01' };
const name = (over, user = mina, althoughPartner = false) =>
  namedOwner(facts(over), user, { ownerRole: 'Organization owner', althoughPartner });

test('the operator may name the owner where a partner is linked', () => {
  assert.deepEqual(name({ links: [link('active')] }), { userId: 'mina', notes: [] });
  assert.match(name({ seats: [seat('mina', 'first', { invited_by: 'ravi' })] }).notes[0], /was invited/);
});

test('somebody of a linked partner is refused until the operator says it twice', () => {
  for (const status of ['pending', 'active', 'paused', 'revoked']) {
    const links = [link(status, { people: new Set(['pat', 'mina']) })];
    assert.match(name({ links }).refuse, /works for the partner Studio Pat.*add --although-partner/);
    assert.match(name({ links }, mina, true).notes[0], /works for the partner Studio Pat/);
  }
});

for (const [why, over, user, reason] of [
  ['it has an owner', { grants: [admin('ravi', null, { name: 'Organization owner' })] }, mina, /already has an owner/],
  ['there is no such account', {}, null, /no active account/],
  ['the account is suspended', {}, { id: 'mina', status: 'suspended' }, /no active account/],
  ['the address was never confirmed', {}, { ...mina, email_verified_at: null }, /never confirmed/],
  ['they have no seat', {}, { ...mina, id: 'pat' }, /can enter none/],
  ['their seat was taken away', { seats: [seat('mina', 'first', { status: 'revoked' })] }, mina, /can enter none/],
  ['the only store is deleted', { stores: [{ id: 'first', created_at: '2026-01-01', deleted_at: '2026-02-01' }] }, mina, /can enter none/],
]) {
  test(`refused, although named: ${why}`, () => assert.match(name(over, user, true).refuse, reason));
}

test('an organisation that has its owner is said to have one, without advice that would be refused', (t) => {
  const said = [];
  t.mock.method(console, 'log', (line) => said.push(line));
  const acme = { id: 'o1', name: 'Acme', emails: ['mina@acme.test'] };
  printOwners({ granted: [], owned: [acme], skipped: [], written: true });
  assert.match(said.join('\n'), /has an owner {2}Acme \(o1\) {2}mina@acme\.test/);
  assert.doesNotMatch(said.join('\n'), /--owner=|left alone {2}/);
  printOwners({ granted: [], owned: [acme], skipped: [{ id: 'o2', name: 'Beta', reason: 'nobody administers it' }], written: true });
  assert.match(said.join('\n'), /left alone {2}Beta[\s\S]*--organization=<id> --owner=<email>/);
});
