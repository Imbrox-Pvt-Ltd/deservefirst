/**
 * Auth · tests/invitation.test.mjs
 * Inviting a colleague, and the ways it must refuse.
 *
 * The rule this file exists for is the one the brief names: no half-invite. If
 * the email does not go, nobody is invited — a Pending row left behind after a
 * failed send tells a merchant their colleague was contacted when nobody was,
 * and they wait instead of trying another address. That is the first test that
 * would fail if somebody "improved" this by ignoring the delivery result.
 *
 * The second is the role check. A role id is a guessable string, and roles
 * belong to organisations; assigning one from somebody else's organisation
 * would be a tenant crossing dressed as a dropdown value.
 *
 * The third is that a link opens the stores it was sent for and no others.
 *
 * The fourth is single use. An invitation link sits in a mailbox forever, and a
 * mail client that pre-fetches links, or a forwarded message, must not be able
 * to spend it twice.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  InvitationError,
  InvitationService,
} from '../../../dist/auth/application/invitation-service.js';
import { hashToken } from '../../../dist/auth/domain/credentials.js';
import { isOrganizationOnly, staffMemory } from './staff-memory.mjs';

const build = ({ sendFails = false, off = false, wait = 0 } = {}) => {
  const memory = staffMemory();
  const { state } = memory;
  state.sent = [];
  state.audits = [];
  const user = (id) => state.users.find((entry) => entry.id === id);
  const service = new InvitationService(
    {
      ...memory.storage,
      newId: memory.newId,
      now: () => new Date('2026-08-09T10:00:00Z'),
      baseUrl: () => 'http://localhost:5200',
      brandName: () => 'DeserveFirst',
      mailWait: async () => wait,
      organizationName: async () => 'Acme Group',
      findToken: async (hash) => state.tokens.find((token) => token.tokenHash === hash) ?? null,
      displayName: async () => 'Dev User',
      audit: async (event) => void state.audits.push(event),
      emailOf: async (id) => user(id).email,
      localeOf: async (id) => user(id).locale ?? null,
      isOrganizationOnly,
    },
    {
      assertEnabled() {
        if (off) throw new Error('email is off');
      },
      send: async (message) => {
        if (sendFails) throw new Error('the queue is not there');
        state.sent.push(message);
        return { status: 'queued' };
      },
    },
  );
  const invite = (over = {}, choice = {}) =>
    service.invite({
      organizationId: 'org',
      invitedBy: 'ada',
      email: 'new@acme.test',
      ...over,
      choice: { roleId: 'author', storeIds: ['us'], wholeOrganization: false, ...choice },
    });
  return { ...memory, service, invite };
};

const PASSWORD = 'a-perfectly-fine-passphrase';
const pending = (state) => state.memberships.filter((m) => m.status === 'pending');

/** The link that was actually emailed, so a test can follow it. */
const emailedToken = (state) => {
  const url = /\/invitation\?token=([A-Za-z0-9_-]+)/.exec(state.sent.at(-1).text);
  assert.ok(url, 'an invitation must contain a link');
  return url[1];
};

const refusedWith = (reason) => (error) => {
  assert.ok(error instanceof InvitationError || error.name === 'AuthRuleError', String(error));
  assert.equal(error.reason, reason, error.message);
  return true;
};

test('inviting someone new emails a link and leaves them pending, not a member', async () => {
  const { invite, state, seatsOf } = build();
  const invited = await invite();
  assert.equal(invited.status, 'pending');
  assert.equal(state.sent.length, 1);
  assert.match(state.sent[0].subject, /Dev User invited you to Acme Group/);
  assert.equal(pending(state).length, 1);
  assert.deepEqual(seatsOf(invited.userId), []);
});

test('accepting opens exactly the stores that were chosen, with exactly that role', async () => {
  const { invite, service, state, seatsOf, rolesOf } = build();
  const one = await invite();
  await service.accept({ token: emailedToken(state), password: PASSWORD });
  assert.deepEqual([seatsOf(one.userId), rolesOf(one.userId)], [['us'], ['author@us']]);

  const both = await invite({ email: 'two@acme.test' }, { roleId: 'editor', storeIds: ['us', 'in'] });
  await service.accept({ token: emailedToken(state), password: PASSWORD });
  assert.deepEqual([seatsOf(both.userId), rolesOf(both.userId)], [['in', 'us'], ['editor@in', 'editor@us']]);
});

test('an invitation that names no store, or not one of theirs, is refused', async () => {
  const { invite, state } = build();
  await assert.rejects(invite({}, { storeIds: [] }), refusedWith('staff.error.stores'));
  await assert.rejects(invite({}, { storeIds: ['another-company'] }), refusedWith('staff.error.storeNotYours'));
  await assert.rejects(invite({ invitedBy: 'sam' }, { storeIds: ['in'] }), refusedWith('staff.error.storeNotYours'));
  await assert.rejects(invite({ invitedBy: 'gil' }), refusedWith('staff.error.storeNotYours'));
  await assert.rejects(invite({ invitedBy: 'nobody' }), refusedWith('staff.error.notManager'));
  assert.equal(state.sent.length, 0);
  assert.equal(state.users.length, 3, 'a refused invitation must not leave an account behind');
});

test('a failed send invites nobody — no pending row is left looking successful', async () => {
  const { invite, state } = build({ sendFails: true });
  await assert.rejects(invite(), refusedWith('staff.error.notSent'));
  assert.equal(pending(state).length, 0, 'a Pending badge with no email sent is the half-invite R5 forbids');
  assert.equal(state.memberships.at(-1).status, 'undelivered', 'and the list says why');
  assert.equal(state.tokens[0].status, 'revoked');
});

test('with email off nobody is blamed for the address, and nothing is written', async () => {
  const { invite, state } = build({ off: true });
  await assert.rejects(invite(), /email is off/);
  assert.equal(pending(state).length, 0);
  assert.equal(state.users.length, 3);
});

test('a form opened before a ready-made role was first used still means that role', async () => {
  const { invite, state } = build();
  Object.assign(state.roles.find((role) => role.id === 'author'), { preset: 'blog-author' });
  await invite({}, { roleId: 'ready-made:blog-author' });
  assert.equal(pending(state).length, 1);
  await assert.rejects(invite({ email: 'b@acme.test' }, { roleId: 'ready-made:content-editor' }), refusedWith('staff.error.role'));
});

test('an address refused later closes the invitation as undelivered, unless it was answered', async () => {
  const { invite, service, state, seatsOf } = build();
  const refused = await invite();
  assert.equal(state.sent[0].metadata.membershipId, refused.membershipId, 'the queue must be able to say which');
  await service.emailFailed('org', refused.membershipId);
  assert.equal(pending(state).length, 0);
  await assert.rejects(service.accept({ token: emailedToken(state), password: PASSWORD }), refusedWith('invitation.error.withdrawn'));

  // The same access, at the address as it should have been written.
  const again = (membershipId, email) =>
    service.resend({ organizationId: 'org', invitedBy: 'ada', membershipId, email });
  const sent = await again(refused.membershipId, 'right@acme.test');
  assert.deepEqual([sent.roleName, sent.storeIds], [refused.roleName, refused.storeIds]);
  assert.equal(state.memberships.some((seat) => seat.status === 'undelivered'), false, 'the old one is not left asking');
  await assert.rejects(again(refused.membershipId, 'x@acme.test'), refusedWith('staff.error.notWaiting'));

  const answered = await invite({ email: 'two@acme.test' });
  await service.accept({ token: emailedToken(state), password: PASSWORD });
  await service.emailFailed('org', answered.membershipId);
  assert.deepEqual(seatsOf(answered.userId), ['us']);
});

test('somebody new is written to in the language of whoever invited them', async () => {
  const { invite, state } = build();
  state.users[0].locale = 'fr-CA';
  await invite();
  assert.match(state.sent[0].subject, /vous invite à rejoindre Acme Group/);
});

test('a role from another organization cannot be assigned', async () => {
  const { invite, state } = build();
  await assert.rejects(invite({}, { roleId: 'role-from-somebody-else' }), refusedWith('staff.error.role'));
  assert.equal(state.sent.length, 0);
});

test('someone already here, or already invited, is refused and told so', async () => {
  const { invite } = build();
  await assert.rejects(invite({ email: 'Gil@acme.test ' }), refusedWith('staff.error.alreadyHere'));
  await invite();
  await assert.rejects(invite(), refusedWith('staff.error.alreadyInvited'));
});

test('a malformed address is refused before anything is written', async () => {
  const { invite, state } = build();
  for (const email of ['', '   ', 'not-an-email', 'two@@at.test']) {
    await assert.rejects(invite({ email }), refusedWith('staff.error.email'));
  }
  assert.equal(state.users.length, 3);
});

test('the link works once, also when it is followed twice at the same moment', async () => {
  const { invite, service, state } = build();
  await invite();
  const token = emailedToken(state);
  const answers = await Promise.allSettled([
    service.accept({ token, password: PASSWORD }),
    service.accept({ token, password: `${PASSWORD}-two` }),
  ]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), ['fulfilled', 'rejected']);
  await assert.rejects(service.accept({ token, password: PASSWORD }), refusedWith('invitation.error.used'));
});

test('an expired link is refused, and says it expired', async () => {
  const { invite, service, state } = build();
  await invite();
  state.tokens[0].expiresAt = new Date('2026-08-01T00:00:00Z');
  await assert.rejects(service.accept({ token: emailedToken(state) }), refusedWith('invitation.error.expired'));
});

test('a withdrawn link opens nothing, not even a later invitation of the same person', async () => {
  const { invite, service, state, seatsOf } = build();
  const first = await invite();
  const old = emailedToken(state);
  await service.revoke({ organizationId: 'org', actorId: 'ada', membershipId: first.membershipId });
  await assert.rejects(service.accept({ token: old, password: PASSWORD }), refusedWith('invitation.error.withdrawn'));

  await invite({}, { roleId: 'editor', storeIds: ['in'] });
  await assert.rejects(service.accept({ token: old, password: PASSWORD }), refusedWith('invitation.error.withdrawn'));
  assert.deepEqual(seatsOf(first.userId), []);
  assert.equal(state.users.at(-1).password, null, 'and it sets no password');
});

test('only somebody who manages every store in an invitation withdraws it', async () => {
  const { invite, service } = build();
  const { membershipId } = await invite({}, { storeIds: ['in'] });
  const revoke = (actorId) => service.revoke({ organizationId: 'org', actorId, membershipId });
  await assert.rejects(revoke('sam'), refusedWith('staff.error.notWaiting'));
  await revoke('ada');
  await assert.rejects(revoke('ada'), refusedWith('staff.error.notWaiting'));
});

// ---------------------------------------------------- first run: the password

test('opening the link does NOT spend it — preview reads without consuming', async () => {
  /**
   * The rule that makes set-password-on-accept safe. Redeeming on render, the
   * way email confirmation does, means a person who closes the tab — or whose
   * mail client prefetches links — comes back to "already used" holding an
   * account they cannot sign into.
   */
  const { invite, service, state } = build();
  await invite();
  const token = emailedToken(state);
  for (const seen of [await service.preview(token), await service.preview(token)]) {
    assert.equal(seen.needsPassword, true);
    assert.equal(seen.organizationName, 'Acme Group');
    assert.deepEqual(seen.storeNames, ['Acme US']);
  }
  assert.equal(state.tokens[0].status, 'pending', 'previewing must not burn the token');
});

test('nothing a person can correct spends the link: no password, a weak one, an address as a name', async () => {
  /**
   * The order matters more than the rule. Burning the token first and refusing
   * afterwards leaves somebody with a dead link and no account — the one
   * outcome an invitation must never produce.
   */
  const { invite, service, state } = build();
  await invite();
  const token = emailedToken(state);
  await assert.rejects(service.accept({ token }), refusedWith('invitation.error.password'));
  await assert.rejects(service.accept({ token, password: 'short' }), refusedWith('password.error.tooShort'));
  await assert.rejects(
    service.accept({ token, password: PASSWORD, firstName: 'new@acme.test' }),
    refusedWith('account.error.nameIsEmail'),
  );
  assert.equal(state.tokens[0].status, 'pending');
  assert.equal(state.users.at(-1).password, null);
});

test('accepting makes an account that can sign in, with its name and language', async () => {
  const { invite, service, state } = build();
  await invite();
  await service.accept({
    token: emailedToken(state), password: PASSWORD, firstName: ' Noor ', lastName: 'Haddad', locale: 'fr',
  });
  const account = state.users.at(-1);
  assert.equal(account.name, 'Noor Haddad');
  assert.equal(account.locale, 'fr-FR');
  assert.notEqual(account.password, PASSWORD, 'the password must be stored hashed, never as typed');
});

test('somebody who already has an account is not asked to pick a new password', async () => {
  /**
   * A colleague joining a second organisation. Asking again would be a screen
   * that changes a credential they did not come here to change.
   */
  const { invite, service, state, seatsOf, rolesOf } = build();
  state.memberships.find((m) => m.userId === 'gil').status = 'ended';
  await invite({ email: 'gil@acme.test' }, { roleId: 'editor', storeIds: ['in'] });
  const token = emailedToken(state);
  assert.equal((await service.preview(token)).needsPassword, false);
  await service.accept({ token, password: PASSWORD });
  assert.equal(state.users.find((user) => user.id === 'gil').password, 'hashed', 'their password is untouched');
  // And what an earlier stay left behind is not added to this one.
  assert.deepEqual([seatsOf('gil'), rolesOf('gil')], [['in'], ['editor@in']]);
});

test('the token is stored only as a hash — the link itself is never persisted', async () => {
  const { invite, state } = build();
  await invite();
  const token = emailedToken(state);
  assert.equal(state.tokens[0].tokenHash, hashToken(token));
  assert.doesNotMatch(JSON.stringify(state.tokens), new RegExp(token));
});

test('a password set before the address was confirmed is not the invited person’s', async () => {
  const { service, invite, state, seatsOf, rolesOf } = build();
  state.users.push({ id: 'stranger', email: 'new@acme.test', name: 'Not Them', password: 'theirs' });
  await invite();
  const token = emailedToken(state);

  const preview = await service.preview(token);
  assert.deepEqual([preview.needsPassword, preview.startsAfresh], [true, true]);
  await assert.rejects(service.accept({ token }), refusedWith('invitation.error.password'));
  await assert.rejects(service.accept({ token, password: 'short' }), refusedWith('password.error.tooShort'));
  assert.equal(state.users.find((user) => user.id === 'stranger').password, 'theirs', 'a refusal changes nothing');

  await service.accept({ token, password: PASSWORD, firstName: 'New', lastName: 'Person' });
  const now = state.users.find((user) => user.email === 'new@acme.test');
  assert.notEqual(now.id, 'stranger');
  assert.equal(now.name, 'New Person');
  assert.deepEqual([seatsOf(now.id), rolesOf(now.id)], [['us'], ['author@us']]);
  assert.deepEqual([seatsOf('stranger'), rolesOf('stranger')], [[], []]);
  assert.deepEqual(state.audits.map(({ action, metadata }) => [action, metadata.earlierUserId]),
    [['auth.account.set_aside', 'stranger']]);
});

test('an invited person whose unconfirmed account holds a store chooses what becomes of it', async () => {
  for (const choice of ['keep', 'fresh']) {
    const { service, invite, state, seatsOf } = build();
    const holds = { stores: [{ name: 'My blog', createdAt: '2026-01-02T00:00:00.000Z', otherPeople: 0 }], companies: [] };
    state.users.push({ id: 'earlier', email: 'new@acme.test', name: null, password: 'theirs', holds });
    await invite();
    const token = emailedToken(state);
    assert.deepEqual((await service.preview(token)).holds, holds);

    await assert.rejects(service.accept({ token, password: PASSWORD }), refusedWith('auth.choice.needed'));
    assert.equal((await service.accept({ token, password: PASSWORD, choice })).toReview, choice === 'keep');
    const now = state.users.find((user) => user.email === 'new@acme.test');
    assert.equal(now.id === 'earlier', choice === 'keep');
    assert.deepEqual(seatsOf(now.id), ['us']);
    assert.equal(state.audits[0].action, choice === 'keep' ? 'auth.account.kept' : 'auth.account.set_aside');
  }
});

test('an account that another link settles meanwhile is read again, not lost', async () => {
  const { service, invite, state, storage } = build();
  state.users.push({ id: 'stranger', email: 'new@acme.test', name: null, password: 'theirs' });
  await invite();
  const token = emailedToken(state);
  const { exclusively } = storage;
  let between = () => storage.records().settleAccount('stranger', { passwordHash: 'by the other link' });
  service.ports.exclusively = async (id, body) => {
    await between?.();
    between = null;
    return exclusively(id, body);
  };
  await service.accept({ token, password: PASSWORD });
  const now = state.users.find((user) => user.email === 'new@acme.test');
  assert.equal(now.password, 'by the other link', 'the first link’s password stands');
  assert.equal(state.memberships.at(-1).status, 'active');
});

test('an address that was invited too often is not written to, and nobody is added', async () => {
  const { state, invite } = build({ wait: 1700 });
  const before = JSON.stringify(state);
  await assert.rejects(invite(), { reason: 'mail.error.tooMany', params: { minutes: 29 } });
  assert.equal(JSON.stringify(state), before);
});
