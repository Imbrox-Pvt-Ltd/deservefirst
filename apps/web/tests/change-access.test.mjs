/**
 * Web · tests/change-access.test.mjs
 * A store that is unticked is sent as one to take away, and only that one.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';

const { choiceIn, seenBy } = source('lib/staff-access.ts');
const { StaffAccess } = source('components/staff/StaffAccess.tsx');

const role = (id, storeIds) => ({ id, storeIds, name: id, preset: null, system: false, wholeOrganization: false });
const offer = { roles: [role('author', ['a', 'b', 'c']), role('editor', ['a'])], stores: ['a', 'b', 'c'].map((id) => ({ id, name: id })) };
const held = ['a', 'b'].map((id) => ({ id, name: id, roles: [], canChange: true }));
const form = { roleId: 'author', storeIds: ['a', 'b'], keepStoreIds: [], wholeOrganization: false };
const sent = (change, has = held) => {
  const { storeIds, leaveStoreIds } = choiceIn(offer, { ...form, ...change }, has);
  return [storeIds, leaveStoreIds];
};

test('what is unticked is taken away, unless it is kept', () => {
  assert.deepEqual(sent({}), [['a', 'b'], []]);
  assert.deepEqual(sent({ storeIds: ['b', 'c'] }), [['b', 'c'], ['a']]);
  assert.deepEqual(sent({ storeIds: ['b'], keepStoreIds: ['a'] }), [['b'], []]);
  assert.deepEqual(sent({ storeIds: ['c'] }, []), [['c'], []], 'an invitation takes nothing');
});

test('a store where this role cannot be given is neither given nor taken', () => {
  assert.deepEqual(sent({ roleId: 'editor' }), [['a'], []]);
  assert.deepEqual(sent({ roleId: 'editor', storeIds: ['a'] }), [['a'], []]);
});

test('the whole organisation leaves no store out', () => {
  assert.deepEqual(sent({ wholeOrganization: true }), [[], undefined]);
});

test('only stores the reader manages are named, whatever else the screen shows', () => {
  const one = { roles: offer.roles, stores: [{ id: 'a', name: 'a' }] };
  assert.deepEqual(seenBy(one, { stores: held, organizationRoles: [] }), { storeIds: ['a'], wholeOrganization: false });
});

const person = {
  userId: 'vera', email: 'vera@shop.test', name: 'Vera', organizationRoles: [], canChange: true,
  stores: held.map((store) => ({ ...store, roles: [{ name: 'Writer', preset: null, system: false }] })),
};
async function open() {
  api(() => ({ changed: true }));
  const leave = await mount(element(StaffAccess, { overview: { ...offer, people: [person], invitations: [] }, viewerId: 'me' }));
  await act(() => one('Button', ({ children }) => children === 'staff.change').onClick());
  return leave;
}

test('no store ticked saves nothing and leads to Remove, for all or for one', async () => {
  const box = (label) => all('Checkbox', (props) => props.label === label).at(-1);
  const dialog = () => all('Modal', (props) => props.open)[0];
  const offered = (words) => all('Button', ({ children }) => String(children).startsWith(words)).at(-1);
  const leave = await open();
  await act(() => all('Select').at(-1).onChange('author'));
  assert.equal(all('Text', ({ children }) => children === 'staff.access.none').length, 0);
  for (const id of ['a', 'b']) await act(() => box(id).onChange(false));
  assert.equal(dialog().primaryAction.disabled, true);
  assert.equal(all('Text', ({ children }) => children === 'staff.access.none').length, 1);

  // One kept with what it has: only the other can be taken, and by itself.
  await act(() => all('Checkbox', ({ label }) => /^staff\.access\.keep .*"b"/.test(label))[0].onChange(true));
  await act(() => offered('staff.removeStore.label {"name":"Vera","store":"a"}').onClick());
  assert.match(dialog().title, /^staff\.removeStore\.title .*"a"/);
  await leave();

  const again = await open();
  await act(() => all('Select').at(-1).onChange('author'));
  for (const id of ['a', 'b']) await act(() => box(id).onChange(false));
  await act(() => all('Button', ({ children }) => /^staff\.actionFor/.test(String(children))).at(-1).onClick());
  assert.match(dialog().title, /^staff\.remove\.title/);
  assert.equal(asked.length, 0, 'nothing is sent before it is confirmed');
  await again();
});

test('the dialog says what is lost, and sends it', async () => {
  const leave = await open();
  const box = (label) => all('Checkbox', (props) => props.label === label).at(-1);
  await act(() => all('Select').at(-1).onChange('author'));
  assert.match(box('a').helpText, /staff\.access\.now/);
  await act(() => box('a').onChange(false));
  assert.equal(box('a').helpText, 'staff.access.loses');
  await act(() => all('Modal', ({ open }) => open)[0].primaryAction.onAction());
  const { body } = asked.at(-1);
  assert.deepEqual(typeof body === 'string' ? JSON.parse(body) : body, {
    roleId: 'author', wholeOrganization: false, storeIds: ['b'], leaveStoreIds: ['a'],
    seen: { storeIds: ['a', 'b'], wholeOrganization: false },
  });
  await leave();
});
