/**
 * Auth · tests/staff-access.test.mjs
 * Who may give whom which store, and what is left when it is taken away.
 *
 * An invited colleague once got a membership that named no store. The screen
 * called them a member, their role said what they could do, and they could
 * enter nothing. So the first thing held here is that access is always both
 * halves, in the stores that were named and in no others.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { StaffAccessService } from '../../../dist/auth/application/staff-access-service.js';
import { RUN_EVERYTHING, RUN_STORE, isOrganizationOnly, staffMemory } from './staff-memory.mjs';

const build = (over) => {
  const memory = staffMemory(over);
  const service = new StaffAccessService({
    ...memory.storage,
    isOrganizationOnly,
    withImplied: (held) => held,
    endSessions: async (userId) => {
      memory.state.ended.push([userId, 'everywhere']);
      return 1;
    },
    endStoreSessions: async (userId, storeIds) => {
      memory.state.ended.push([userId, ...storeIds]);
      return storeIds.length;
    },
    signOutOf: async (organizationId, userId, storeIds) => {
      memory.state.ended.push([userId, `out of ${organizationId}`, ...storeIds]);
      return 1;
    },
    partnersEnded: async (links) => {
      memory.state.ended.push(['partners', ...links.map(({ linkId }) => linkId)]);
    },
  });
  const set = (actorId, userId, choice) =>
    service.setAccess({
      organizationId: 'org',
      actorId,
      userId,
      choice: { storeIds: [], wholeOrganization: false, ...choice },
      leaveStoreIds: choice.leaveStoreIds,
      seen: choice.seen,
    });
  return { ...memory, service, set };
};

const refusedWith = (reason) => (error) => {
  assert.equal(error.reason, reason, error.message);
  return true;
};

test('somebody let in nowhere is given exactly the stores that are chosen', async () => {
  const { state, set, seatsOf, rolesOf } = build();
  // As the old invitations left it: accepted, a role, and no store.
  state.memberships.find((m) => m.userId === 'gil').storeId = null;
  state.assignments.find((a) => a.userId === 'gil').storeId = null;

  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'] });
  assert.deepEqual(seatsOf('gil'), ['in']);
  assert.deepEqual(rolesOf('gil'), ['author@in']);
});

test('a new role replaces the old one there, and other stores keep theirs', async () => {
  const { set, seatsOf, rolesOf } = build();
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'] });
  await set('ada', 'gil', { roleId: 'editor', storeIds: ['us'] });
  assert.deepEqual(seatsOf('gil'), ['in', 'us']);
  assert.deepEqual(rolesOf('gil'), ['author@in', 'editor@us']);
});

test('a store that is named to be left is taken away: role, seat and session', async () => {
  const { state, set, seatsOf, rolesOf } = build();
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'] });
  await set('ada', 'gil', { roleId: 'editor', storeIds: ['in'], leaveStoreIds: ['us'] });
  assert.deepEqual([seatsOf('gil'), rolesOf('gil')], [['in'], ['editor@in']]);
  assert.deepEqual(state.ended, [['gil', 'us']]);
  // Ticked and left at once is ticked; one they no longer have is nothing to do.
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'], leaveStoreIds: ['in', 'us'] });
  assert.deepEqual([seatsOf('gil'), rolesOf('gil')], [['in'], ['author@in']]);
  assert.equal(state.ended.length, 1);
});

test('a store is taken away by the rules of taking one away, or nothing is changed', async () => {
  const { state, set, seatsOf, rolesOf } = build();
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'] });
  for (const [actor, choice, reason] of [
    ['ada', { storeIds: ['us'], leaveStoreIds: ['another-company'] }, 'staff.error.storeNotYours'],
    ['sam', { storeIds: ['us'], leaveStoreIds: ['in'] }, 'staff.error.storeNotYours'],
  ]) await assert.rejects(set(actor, 'gil', { roleId: 'author', ...choice }), refusedWith(reason));
  // In India Gil may do more than Sam, who runs people there and writes nothing.
  state.roles.push({ id: 'people', name: 'People', preset: null, system: false, permissions: ['store.staff.manage'] });
  state.memberships.push({ id: 'm9', userId: 'sam', storeId: 'in', status: 'active', link: null });
  state.assignments.push({ userId: 'sam', roleId: 'people', storeId: 'in' });
  await assert.rejects(
    set('sam', 'gil', { roleId: 'author', storeIds: ['us'], leaveStoreIds: ['in'] }),
    refusedWith('staff.error.personAboveYou'),
  );
  assert.deepEqual([seatsOf('gil'), rolesOf('gil')], [['in', 'us'], ['author@in', 'author@us']]);
  assert.deepEqual(state.ended, []);
});

test('what another manager changed meanwhile is not undone unnoticed', async () => {
  const { set, seatsOf, rolesOf } = build();
  const seen = { storeIds: ['us'], wholeOrganization: false };
  // Given meanwhile: not on the screen, so not touched.
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'], seen });
  await set('ada', 'gil', { roleId: 'editor', storeIds: ['us'], seen });
  assert.deepEqual(rolesOf('gil'), ['author@in', 'editor@us']);
  // Taken away meanwhile: still ticked on the other screen, and not given back.
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'], leaveStoreIds: ['us'], seen });
  for (const stale of [seen, { storeIds: ['in'], wholeOrganization: true }]) {
    await assert.rejects(
      set('ada', 'gil', { roleId: 'editor', storeIds: ['us', 'in'], seen: stale }),
      refusedWith('staff.error.changedMeanwhile'),
    );
  }
  assert.deepEqual([seatsOf('gil'), rolesOf('gil')], [['in'], ['author@in']]);
});

test('what was seen tells a store manager nothing about other stores', async () => {
  const { set, state, seatsOf } = build();
  const ask = (more, userId = 'gil') =>
    set('sam', userId, { roleId: 'author', storeIds: ['us'], seen: { storeIds: ['us'], wholeOrganization: false, ...more } });
  // The same words where Gil does not work, where he does, and for no store at all.
  const refused = () =>
    Promise.all([['us', 'in'], ['in'], ['nowhere']].map((storeIds) =>
      assert.rejects(ask({ storeIds }), refusedWith('staff.error.storeNotYours'))));
  await refused();
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'] });
  await refused();
  assert.deepEqual(seatsOf('gil').sort(), ['in', 'us']);

  // Sam's screen lists Gil, so it showed whether he has a role in the organisation.
  await assert.rejects(ask({ wholeOrganization: true }), refusedWith('staff.error.changedMeanwhile'));
  // It does not list Lea, who works in India only: whatever is claimed, one answer.
  state.users.push({ id: 'lea', email: 'lea@acme.test', name: 'Lea', password: 'hashed' });
  state.memberships.push({ id: 'm8', userId: 'lea', storeId: 'in', status: 'active', link: null });
  state.assignments.push({ userId: 'lea', roleId: 'owner', storeId: null });
  for (const wholeOrganization of [true, false]) {
    await assert.rejects(ask({ storeIds: [], wholeOrganization }, 'lea'), refusedWith('staff.error.notHere'));
  }
});

test('a role that reaches the organisation is given only by saying so', async () => {
  const { set, seatsOf, rolesOf } = build();
  await assert.rejects(
    set('ada', 'gil', { roleId: 'owner', storeIds: ['us'] }),
    refusedWith('staff.error.reachesOrganization'),
  );
  // And saying so with a role that works inside stores is no way to skip choosing.
  await assert.rejects(
    set('ada', 'gil', { roleId: 'author', wholeOrganization: true }),
    refusedWith('staff.error.stores'),
  );
  assert.deepEqual(rolesOf('gil'), ['author@us']);

  await set('ada', 'gil', { roleId: 'owner', wholeOrganization: true });
  assert.deepEqual(seatsOf('gil'), ['in', 'us']);
  assert.deepEqual(rolesOf('gil'), ['owner@everywhere']);
});

test('from the whole organisation to one store, the others close at once', async () => {
  const { state, set, seatsOf, rolesOf } = build();
  await set('ada', 'gil', { roleId: 'owner', wholeOrganization: true });
  await set('ada', 'gil', { roleId: 'author', storeIds: ['us'] });
  assert.deepEqual(seatsOf('gil'), ['us']);
  assert.deepEqual(rolesOf('gil'), ['author@us']);
  assert.deepEqual(state.ended, [['gil', 'in']]);
});

test('nobody gives a store they do not manage, or a role above their own', async () => {
  const { set, rolesOf } = build();
  await assert.rejects(
    set('sam', 'gil', { roleId: 'author', storeIds: ['us', 'in'] }),
    refusedWith('staff.error.storeNotYours'),
  );
  await assert.rejects(
    set('ada', 'gil', { roleId: 'author', storeIds: ['another-company'] }),
    refusedWith('staff.error.storeNotYours'),
  );
  await assert.rejects(
    set('sam', 'gil', { roleId: 'owner', wholeOrganization: true }),
    refusedWith('staff.error.organizationNotYours'),
  );
  await assert.rejects(set('ada', 'gil', { roleId: 'nope', storeIds: ['us'] }), refusedWith('staff.error.role'));
  await assert.rejects(set('ada', 'gil', { roleId: 'author' }), refusedWith('staff.error.stores'));
  assert.deepEqual(rolesOf('gil'), ['author@us']);
});

test('a manager may not give what they do not hold in that very store', async () => {
  const { state, set } = build();
  state.roles.push({
    id: 'staffer', name: 'Staffer', preset: null, permissions: ['store.read', 'store.staff.manage'],
  });
  state.assignments.find((a) => a.userId === 'sam').roleId = 'staffer';
  // Publishing in India does not let Sam hand out publishing in the US.
  state.memberships.push({ id: 'm9', userId: 'sam', storeId: 'in', status: 'active', link: null });
  state.assignments.push({ userId: 'sam', roleId: 'manager', storeId: 'in' });
  state.assignments.find((a) => a.userId === 'gil').roleId = 'staffer';
  await assert.rejects(
    set('sam', 'gil', { roleId: 'editor', storeIds: ['us'] }),
    refusedWith('staff.error.roleAboveYou'),
  );
});

test('nobody changes their own access, or that of somebody above them', async () => {
  const { service, set } = build();
  const at = { organizationId: 'org' };
  await assert.rejects(set('ada', 'ada', { roleId: 'author', storeIds: ['us'] }), refusedWith('staff.error.self'));
  await assert.rejects(service.remove({ ...at, actorId: 'ada', userId: 'ada' }), refusedWith('staff.error.self'));
  const from = (storeId) => service.removeFromStore({ ...at, actorId: 'sam', userId: 'ada', storeId });
  await assert.rejects(from('us'), refusedWith('staff.error.personAboveYou'));
  // Ada works in every store, and Sam manages one: either change would reach the others.
  await assert.rejects(from('in'), refusedWith('staff.error.storeNotYours'));
  await assert.rejects(set('sam', 'ada', { roleId: 'author', storeIds: ['us'] }), refusedWith('staff.error.storeNotYours'));
  await assert.rejects(service.remove({ ...at, actorId: 'sam', userId: 'ada' }), refusedWith('staff.error.storeNotYours'));
});

test('somebody who manages no staff changes nobody', async () => {
  const { set, service } = build();
  await assert.rejects(set('gil', 'sam', { roleId: 'author', storeIds: ['us'] }), refusedWith('staff.error.notHere'));
  assert.deepEqual((await service.overview('org', 'gil')).people, []);
});

test('taking one store away ends the sessions in it and leaves the rest', async () => {
  const { state, service, set, seatsOf, rolesOf } = build();
  await set('ada', 'gil', { roleId: 'editor', storeIds: ['in'] });
  await service.removeFromStore({ organizationId: 'org', actorId: 'ada', userId: 'gil', storeId: 'us' });
  assert.deepEqual(seatsOf('gil'), ['in']);
  assert.deepEqual(rolesOf('gil'), ['editor@in']);
  assert.deepEqual(state.ended, [['gil', 'us']]);
});

test('removing somebody leaves no seat, no role and no session', async () => {
  const { state, service, set, seatsOf, rolesOf } = build();
  await set('ada', 'gil', { roleId: 'editor', storeIds: ['in'] });
  await service.remove({ organizationId: 'org', actorId: 'ada', userId: 'gil' });
  assert.deepEqual([seatsOf('gil'), rolesOf('gil')], [[], []]);
  assert.deepEqual(state.ended, [['gil', 'everywhere']]);
});

test('a store manager sees the people of that store, and offers only what they may give', async () => {
  const { service, set, state } = build();
  state.users.push({ id: 'ann', email: 'ann@acme.test', name: 'Ann' }, { id: 'ben', email: 'ben@acme.test', name: 'Ben' });
  await set('ada', 'gil', { roleId: 'author', storeIds: ['in'] });
  const seen = await service.overview('org', 'sam');
  assert.deepEqual(seen.stores.map((store) => store.id), ['us']);
  assert.deepEqual(seen.roles.map((role) => role.id), ['manager', 'editor', 'author']);
  // Gil works in India too, and that is not Sam's to know.
  assert.deepEqual(seen.people.find((person) => person.userId === 'gil').stores.map((s) => s.id), ['us']);

  // Nor the ids of the stores somebody is invited to elsewhere: Ann and Ben are waiting.
  state.memberships.push(
    { id: 'w1', userId: 'ann', storeId: 'us', status: 'pending', link: 'l1' },
    { id: 'w2', userId: 'ann', storeId: 'in', status: 'pending', link: 'l1' },
    { id: 'w3', userId: 'ben', storeId: 'in', status: 'pending', link: 'l2' },
  );
  const waiting = async (reader) =>
    (await service.overview('org', reader)).invitations.map((entry) => [entry.userId, entry.storeIds, entry.storeNames.length]);
  assert.deepEqual(await waiting('sam'), [['ann', ['us'], 1]]);
  assert.deepEqual(await waiting('ada'), [['ann', ['us', 'in'], 2], ['ben', ['in'], 1]]);

  const all = await service.overview('org', 'ada');
  assert.equal(all.roles.find((role) => role.id === 'owner').wholeOrganization, true);
  assert.equal(all.people.length, 3);
});

const remove = ({ service }, actorId, userId) =>
  service.remove({ organizationId: 'org', actorId, userId });

test('the last owner is neither removed nor given a smaller role, whoever asks', async () => {
  const org = build();
  // As able as an owner, by a role the organisation wrote itself.
  org.state.roles.push({ id: 'director', name: 'Director', preset: null, system: false, permissions: RUN_EVERYTHING });
  await org.set('ada', 'gil', { roleId: 'director', wholeOrganization: true });
  await assert.rejects(remove(org, 'gil', 'ada'), refusedWith('staff.error.lastOwner'));
  for (const smaller of [
    { roleId: 'author', storeIds: ['us'] },
    { roleId: 'director', wholeOrganization: true },
  ]) {
    await assert.rejects(org.set('gil', 'ada', smaller), refusedWith('staff.error.lastOwner'));
  }
  assert.deepEqual(org.rolesOf('ada'), ['owner@everywhere']);
  const { people } = await org.service.overview('org', 'gil');
  assert.equal(people.find((entry) => entry.userId === 'ada').canChange, false);

  // An owner who cannot sign in is nobody to leave it to.
  await org.set('ada', 'sam', { roleId: 'owner', wholeOrganization: true });
  org.state.users.find((user) => user.id === 'sam').suspended = true;
  await assert.rejects(remove(org, 'gil', 'ada'), refusedWith('staff.error.lastOwner'));
  org.state.users.find((user) => user.id === 'sam').suspended = false;
  await remove(org, 'gil', 'ada');
  assert.deepEqual(org.seatsOf('ada'), []);
});

test('a store keeps an administrator, or goes to the owner who takes it back', async () => {
  const org = build();
  org.state.stores.push({ id: 'de', name: 'Acme Berlin' });
  // Sam opened a store by himself, so only he has a seat in it.
  org.state.roles.push({ id: 'admin', name: 'Store administrator', preset: null, system: true, permissions: RUN_STORE });
  org.state.assignments.push({ userId: 'sam', roleId: 'admin', storeId: 'de' });
  org.state.memberships.push(
    { id: 'm5', userId: 'sam', storeId: 'de', status: 'active', link: null },
    { id: 'm6', userId: 'gil', storeId: 'de', status: 'active', link: null },
  );
  org.state.assignments.push({ userId: 'gil', roleId: 'manager', storeId: 'de' });
  const fromBerlin = (actorId) =>
    org.service.removeFromStore({ organizationId: 'org', actorId, userId: 'sam', storeId: 'de' });

  await assert.rejects(fromBerlin('gil'), refusedWith('staff.error.lastAdministrator'));
  await fromBerlin('ada');
  assert.deepEqual(org.seatsOf('ada'), ['de', 'in', 'us']);
  assert.deepEqual(org.seatsOf('sam'), ['us']);
});

test('a manager ends a colleague’s sessions in the stores of this organisation, and nobody above them', async () => {
  const { state, service } = build();
  const end = (actorId, userId) => service.endSessions({ organizationId: 'org', actorId, userId });
  assert.deepEqual(await end('sam', 'gil'), { sessionsEnded: 1 });
  assert.deepEqual(state.ended, [['gil', 'out of org', 'us']]);
  await assert.rejects(end('sam', 'ada'), refusedWith('staff.error.storeNotYours'));
  await assert.rejects(end('gil', 'sam'), refusedWith('staff.error.notHere'));
  await assert.rejects(end('ada', 'ada'), refusedWith('staff.error.self'));
  await assert.rejects(end('ada', 'stranger'));
  assert.equal(state.ended.length, 1);
  // The letter with a new password goes by the same rule, and to their own address.
  const addressOf = (actorId, userId) => service.addressOf({ organizationId: 'org', actorId, userId });
  assert.equal(await addressOf('ada', 'gil'), 'gil@acme.test');
  await assert.rejects(addressOf('sam', 'ada'), refusedWith('staff.error.storeNotYours'));
});

test('what somebody can do is told for the stores the reader sees, and no others', async () => {
  const { service, set } = build();
  await set('ada', 'gil', { roleId: 'editor', storeIds: ['in'] });
  const seen = async (reader) =>
    (await service.overview('org', reader)).people.find(({ userId }) => userId === 'gil').permissions;
  assert.ok((await seen('ada')).includes('content.publish'));
  assert.ok(!(await seen('sam')).includes('content.publish'), 'held only in a store sam does not manage');
  assert.ok((await seen('sam')).includes('content.manage'));
});

test('a partner somebody let in and works for goes with them, and with each store they lose', async () => {
  const link = (linkId, storeId, worksThere, confirmedBy = 'gil') =>
    ({ linkId, partnerId: `p-${linkId}`, partnerName: linkId, storeId, storeName: storeId, confirmedBy, worksThere });
  const partners = () => [
    link('own-us', 'us', true), link('own-in', 'in', true), link('other', 'us', false), link('sams', 'us', true, 'sam'),
  ];
  const left = (state) => state.partners.filter(({ ended }) => !ended).map(({ linkId }) => linkId);

  const one = build({ partners: partners() });
  await one.set('ada', 'gil', { roleId: 'author', storeIds: ['in'] });
  const removed = await one.service.removeFromStore({ organizationId: 'org', actorId: 'ada', userId: 'gil', storeId: 'us' });
  assert.deepEqual(removed.partners.map(({ partnerName, ends }) => [partnerName, ends]), [['own-us', true], ['other', false]]);
  assert.deepEqual(left(one.state), ['own-in', 'other', 'sams']);

  // Their last store: nothing of the company is theirs any more.
  const last = build({ partners: partners() });
  await last.service.removeFromStore({ organizationId: 'org', actorId: 'ada', userId: 'gil', storeId: 'us' });
  assert.deepEqual(left(last.state), ['other', 'sams']);

  const all = build({ partners: partners() });
  const { people } = await all.service.overview('org', 'ada');
  assert.deepEqual(people.find(({ userId }) => userId === 'gil').partnersLetIn.map(({ ends }) => ends), [true, true, false]);
  await all.service.remove({ organizationId: 'org', actorId: 'ada', userId: 'gil' });
  assert.deepEqual(left(all.state), ['other', 'sams']);
  assert.deepEqual(all.state.ended.find(([what]) => what === 'partners'), ['partners', 'own-us', 'own-in']);

  // Named to be left in a change of access is a store lost as well.
  const moved = build({ partners: partners() });
  await moved.set('ada', 'gil', { roleId: 'author', storeIds: ['in'], leaveStoreIds: ['us'] });
  assert.deepEqual(left(moved.state), ['own-in', 'other', 'sams']);
});
