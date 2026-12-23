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
 * The third is single use. An invitation link sits in a mailbox forever, and a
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

/** A whole organisation in memory, so the rules are tested and not the SQL. */
const build = (over = {}) => {
  const state = {
    users: [{ id: 'u-existing', email: 'ada@acme.test', name: 'Ada' }],
    memberships: [{ id: 'm-existing', organizationId: 'org-1', userId: 'u-existing', status: 'active' }],
    assignments: [],
    tokens: [],
    sent: [],
    /** Who can already sign in. An invited account cannot until they accept. */
    passwords: new Map(over.passwords ?? []),
    sessions: (over.sessions ?? []).map((entry) => ({ ...entry })),
  };
  let ids = 0;

  const mailer = {
    assertEnabled() {},
    send: async (message) => {
      if (over.sendFails) throw new Error('the queue is not there');
      state.sent.push(message);
      return { status: 'queued' };
    },
  };

  const ports = {
    newId: () => `id-${(ids += 1)}`,
    now: () => new Date('2026-08-09T10:00:00Z'),
    baseUrl: () => 'http://localhost:5200',
    brandName: () => 'DeserveFirst',
    organizationName: async () => 'Acme Group',
    findUserByEmail: async (email) => state.users.find((user) => user.email === email) ?? null,
    createUser: async (email) => {
      const user = { id: `u-${(ids += 1)}`, email, name: null };
      state.users.push(user);
      return { id: user.id };
    },
    findMembership: async (organizationId, userId) =>
      state.memberships.find((m) => m.organizationId === organizationId && m.userId === userId) ?? null,
    findMembershipByUser: async (userId) =>
      // Pending first, exactly as the SQL orders it — somebody re-invited after
      // a revoked membership must resolve to the invitation that is open.
      state.memberships.find((m) => m.userId === userId && m.status === 'pending') ??
      state.memberships.find((m) => m.userId === userId) ??
      null,
    createMembership: async (input) => {
      state.memberships.push({ ...input });
    },
    setMembershipStatus: async (id, status) => {
      const membership = state.memberships.find((m) => m.id === id);
      if (membership) membership.status = status;
    },
    assignRole: async (input) => {
      state.assignments.push(input);
    },
    assignableRoles: async () => [
      { id: 'role-staff', name: 'Staff' },
      { id: 'role-owner', name: 'Organization owner' },
    ],
    listInvitations: async () =>
      state.memberships
        .filter((m) => m.status === 'pending' || m.status === 'revoked')
        .map((m) => ({
          membershipId: m.id,
          userId: m.userId,
          email: state.users.find((u) => u.id === m.userId)?.email ?? '',
          name: null,
          status: m.status,
          roleName: 'Staff',
          invitedByName: 'Dev User',
          invitedAt: '2026-08-09T10:00:00.000Z',
        })),
    createToken: async (token) => {
      state.tokens.push({ ...token });
    },
    findToken: async (hash) => state.tokens.find((token) => token.tokenHash === hash) ?? null,
    markTokenUsed: async (id) => {
      const token = state.tokens.find((entry) => entry.id === id);
      if (!token || token.status !== 'pending') throw new Error('already used');
      token.status = 'used';
    },
    displayName: async () => 'Dev User',
    hasPassword: async (userId) => state.passwords.has(userId),
    activeMembers: async () =>
      state.memberships
        .filter((m) => m.status === 'active')
        .map((m) => ({
          membershipId: m.id,
          userId: m.userId,
          email: state.users.find((u) => u.id === m.userId)?.email ?? '',
          roleIds: state.assignments.filter((a) => a.userId === m.userId).map((a) => a.roleId),
        })),
    rolesThatManageUsers: async () => ['role-owner'],
    removeRoleAssignments: async (_organizationId, userId) => {
      state.assignments = state.assignments.filter((a) => a.userId !== userId);
    },
    revokeSessions: async (userId) => {
      const ended = state.sessions.filter((s) => s.userId === userId && !s.revoked);
      for (const session of ended) session.revoked = true;
      return ended.length;
    },
    setPassword: async (userId, hash) => state.passwords.set(userId, hash),
    emailOf: async (userId) => state.users.find((user) => user.id === userId)?.email ?? null,
    localeOf: async (userId) => state.users.find((user) => user.id === userId)?.locale ?? null,
    ...over.ports,
  };

  return { service: new InvitationService(ports, mailer), state };
};

/** The link that was actually emailed, so a test can follow it. */
const emailedToken = (state) => {
  const url = /\/invitation\?token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(state.sent));
  assert.ok(url, 'an invitation must contain a link');
  return url[1];
};

test('inviting someone new emails a link and leaves them pending, not a member', async () => {
  const { service, state } = build();
  const invited = await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });

  assert.equal(invited.status, 'pending');
  assert.equal(state.sent.length, 1);
  assert.match(state.sent[0].subject, /Dev User invited you to Acme Group/);
  assert.equal(state.memberships.find((m) => m.userId === invited.userId).status, 'pending');
});

test('a failed send invites nobody — no pending row is left looking successful', async () => {
  const { service, state } = build({ sendFails: true });

  await assert.rejects(
    () =>
      service.invite({
        organizationId: 'org-1',
        email: 'new@acme.test',
        roleId: 'role-staff',
        invitedBy: 'u-existing',
      }),
    (error) => error instanceof InvitationError,
  );

  const left = state.memberships.filter((m) => m.status === 'pending');
  assert.equal(left.length, 0, 'a Pending badge with no email sent is the half-invite R5 forbids');
});

test('an address refused later withdraws the invitation, unless it was answered', async () => {
  const { service, state } = build();
  const input = { organizationId: 'org-1', email: 'new@acme.test', roleId: 'role-staff', invitedBy: 'u-existing' };
  const { membershipId } = await service.invite(input);
  assert.equal(state.sent[0].metadata.membershipId, membershipId, 'the queue must be able to say which');

  await service.emailFailed('org-1', membershipId);
  const membership = state.memberships.find((m) => m.id === membershipId);
  assert.equal(membership.status, 'revoked');

  membership.status = 'active';
  await service.emailFailed('org-1', membershipId);
  assert.equal(membership.status, 'active');
});

test('somebody new is written to in the language of whoever invited them', async () => {
  const { service, state } = build();
  state.users[0].locale = 'fr-CA';
  await service.invite({ organizationId: 'org-1', email: 'new@acme.test', roleId: 'role-staff', invitedBy: 'u-existing' });
  assert.match(state.sent[0].subject, /vous invite à rejoindre Acme Group/);
});

test('a role from another organization cannot be assigned', async () => {
  const { service, state } = build();

  await assert.rejects(
    () =>
      service.invite({
        organizationId: 'org-1',
        email: 'new@acme.test',
        roleId: 'role-from-somebody-else',
        invitedBy: 'u-existing',
      }),
    (error) => error instanceof InvitationError && error.field === 'roleId',
  );
  assert.equal(state.sent.length, 0);
});

test('someone already in the organization is refused, and told so', async () => {
  const { service } = build();
  await assert.rejects(
    () =>
      service.invite({
        organizationId: 'org-1',
        email: 'ada@acme.test',
        roleId: 'role-staff',
        invitedBy: 'u-existing',
      }),
    (error) => error instanceof InvitationError && /already in this organization/.test(error.message),
  );
});

test('a malformed address is refused before anything is written', async () => {
  const { service, state } = build();
  for (const email of ['', '   ', 'not-an-email', 'two@@at.test']) {
    await assert.rejects(
      () =>
        service.invite({ organizationId: 'org-1', email, roleId: 'role-staff', invitedBy: 'u-1' }),
      (error) => error instanceof InvitationError && error.field === 'email',
    );
  }
  assert.equal(state.users.length, 1, 'a refused invitation must not leave an account behind');
});

test('accepting the emailed link turns the invitation into a real membership', async () => {
  const { service, state } = build();
  const invited = await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });

  // A password now, because an invited account has none and accepting is what
  // creates one — see the first-run tests below.
  await service.accept(emailedToken(state), 'a-perfectly-fine-passphrase');
  assert.equal(state.memberships.find((m) => m.id === invited.membershipId).status, 'active');
});

test('the link works once — a second use is refused', async () => {
  const { service, state } = build();
  await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);

  await service.accept(token, 'a-perfectly-fine-passphrase');
  await assert.rejects(
    () => service.accept(token, 'a-perfectly-fine-passphrase'),
    (error) => error instanceof InvitationError,
  );
});

test('a token already marked used is refused by the service itself', async () => {
  /**
   * Separate from the test above on purpose.
   *
   * There, the token was spent by accepting, and the in-memory `markTokenUsed`
   * refuses a second burn exactly as the SQL does — so that test passes even if
   * the service stops checking. This one sets the status directly and proves the
   * service's OWN guard, which is the one a caller reaching `accept` twice in
   * parallel would otherwise slip past.
   */
  const { service, state } = build();
  await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);
  state.tokens[0].status = 'used';

  await assert.rejects(
    () => service.accept(token),
    (error) => error instanceof InvitationError && /already been used/.test(error.message),
  );
});

test('an expired link is refused, and says it expired', async () => {
  const { service, state } = build();
  await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);
  state.tokens[0].expiresAt = new Date('2026-08-01T00:00:00Z');

  await assert.rejects(
    () => service.accept(token),
    (error) => error instanceof InvitationError && /expired/.test(error.message),
  );
});

test('a withdrawn invitation cannot be accepted, even with the emailed link', async () => {
  const { service, state } = build();
  const invited = await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);

  await service.revoke('org-1', invited.membershipId);
  await assert.rejects(
    () => service.accept(token, 'a-perfectly-fine-passphrase'),
    (error) => error instanceof InvitationError && /withdrawn/.test(error.message),
  );
});

// ------------------------------------------------ removing an active colleague

test('removing a colleague revokes every seat they hold, not just one', async () => {
  /**
   * Somebody with access to three stores holds three membership rows. Revoking
   * one would report a colleague removed while they still had two seats and a
   * working session — and the Users screen, which folds them into one person,
   * would go on showing them.
   */
  const { service, state } = build();
  state.users.push({ id: 'u-many', email: 'many@acme.test', name: null });
  state.memberships.push(
    { id: 'm-a', organizationId: 'org-1', userId: 'u-many', status: 'active' },
    { id: 'm-b', organizationId: 'org-1', userId: 'u-many', status: 'active' },
  );
  state.assignments.push({ organizationId: 'org-1', userId: 'u-many', roleId: 'role-staff' });
  state.assignments.push({ organizationId: 'org-1', userId: 'u-existing', roleId: 'role-owner' });

  const result = await service.removeMember('org-1', 'u-many', 'u-existing');

  assert.equal(result.seatsRemoved, 2);
  assert.equal(
    state.memberships.filter((m) => m.userId === 'u-many' && m.status === 'active').length,
    0,
  );
  assert.equal(state.assignments.filter((a) => a.userId === 'u-many').length, 0);
});

test('removing a colleague ends their sessions — otherwise it is removal in name only', async () => {
  const { service, state } = build({
    sessions: [
      { userId: 'u-many', revoked: false },
      { userId: 'u-many', revoked: false },
      { userId: 'u-existing', revoked: false },
    ],
  });
  state.users.push({ id: 'u-many', email: 'many@acme.test', name: null });
  state.memberships.push({ id: 'm-a', organizationId: 'org-1', userId: 'u-many', status: 'active' });
  state.assignments.push({ organizationId: 'org-1', userId: 'u-existing', roleId: 'role-owner' });

  const result = await service.removeMember('org-1', 'u-many', 'u-existing');

  assert.equal(result.sessionsEnded, 2);
  assert.equal(state.sessions.filter((s) => s.userId === 'u-existing' && s.revoked).length, 0);
});

test('you cannot remove your own seat', async () => {
  const { service, state } = build();
  state.assignments.push({ organizationId: 'org-1', userId: 'u-existing', roleId: 'role-owner' });

  await assert.rejects(
    () => service.removeMember('org-1', 'u-existing', 'u-existing'),
    (error) => error instanceof InvitationError && /your own seat/.test(error.message),
  );
});

test('the last person who can manage the organization cannot be removed', async () => {
  /**
   * An organisation that loses its last administrator has nobody who can
   * invite one, and no screen anywhere can undo it.
   */
  const { service, state } = build();
  state.users.push({ id: 'u-other', email: 'other@acme.test', name: null });
  state.memberships.push({ id: 'm-o', organizationId: 'org-1', userId: 'u-other', status: 'active' });
  state.assignments.push({ organizationId: 'org-1', userId: 'u-existing', roleId: 'role-owner' });

  await assert.rejects(
    () => service.removeMember('org-1', 'u-existing', 'u-other'),
    (error) => error instanceof InvitationError && /only person who can manage/.test(error.message),
  );
});

test('a second administrator makes the first removable', async () => {
  const { service, state } = build();
  state.users.push({ id: 'u-other', email: 'other@acme.test', name: null });
  state.memberships.push({ id: 'm-o', organizationId: 'org-1', userId: 'u-other', status: 'active' });
  state.assignments.push(
    { organizationId: 'org-1', userId: 'u-existing', roleId: 'role-owner' },
    { organizationId: 'org-1', userId: 'u-other', roleId: 'role-owner' },
  );

  const result = await service.removeMember('org-1', 'u-existing', 'u-other');
  assert.equal(result.email, 'ada@acme.test');
});

test('somebody who holds no seat here cannot be "removed" from it', async () => {
  const { service } = build();
  await assert.rejects(
    () => service.removeMember('org-1', 'u-stranger', 'u-existing'),
    (error) => error instanceof InvitationError && /does not hold a seat/.test(error.message),
  );
});

// ---------------------------------------------------- first run: the password

test('opening the link does NOT spend it — preview reads without consuming', async () => {
  /**
   * The rule that makes set-password-on-accept safe. Redeeming on render, the
   * way email confirmation does, means a person who closes the tab — or whose
   * mail client prefetches links — comes back to "already used" holding an
   * account they cannot sign into.
   */
  const { service, state } = build();
  await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);

  const first = await service.preview(token);
  const second = await service.preview(token);

  assert.equal(first.needsPassword, true);
  assert.equal(first.organizationName, 'Acme Group');
  assert.equal(second.needsPassword, true, 'a second look must still work');
  assert.equal(state.tokens[0].status, 'pending', 'previewing must not burn the token');
});

test('an invited account must choose a password to accept', async () => {
  const { service, state } = build();
  await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);

  await assert.rejects(
    () => service.accept(token),
    (error) => error instanceof InvitationError && error.field === 'password',
  );
  assert.equal(state.tokens[0].status, 'pending', 'a refusal must leave the link usable');
});

test('a weak password is refused WITHOUT spending the link', async () => {
  /**
   * The order matters more than the rule. Burning the token first and refusing
   * afterwards leaves somebody with a dead link and no account — the one
   * outcome an invitation must never produce.
   */
  const { service, state } = build();
  await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);

  await assert.rejects(
    () => service.accept(token, 'short'),
    (error) => error instanceof InvitationError && error.field === 'password',
  );
  assert.equal(state.tokens[0].status, 'pending');
  assert.equal(state.passwords.size, 0);
});

test('accepting with a good password makes an account that can sign in', async () => {
  const { service, state } = build();
  const invited = await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });

  await service.accept(emailedToken(state), 'a-perfectly-fine-passphrase');

  assert.equal(state.memberships.find((m) => m.id === invited.membershipId).status, 'active');
  assert.ok(state.passwords.has(invited.userId), 'the account must end up with a password');
  assert.notEqual(
    state.passwords.get(invited.userId),
    'a-perfectly-fine-passphrase',
    'the password must be stored hashed, never as typed',
  );
});

test('somebody who already has an account is not asked to pick a new password', async () => {
  /**
   * A colleague joining a second organisation. Asking again would be a screen
   * that changes a credential they did not come here to change.
   */
  const { service, state } = build({ passwords: [['u-existing', 'already-hashed']] });
  state.memberships[0].status = 'revoked';

  await service.invite({
    organizationId: 'org-1',
    email: 'ada@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });
  const token = emailedToken(state);

  assert.equal((await service.preview(token)).needsPassword, false);
  await service.accept(token);
  assert.equal(state.passwords.get('u-existing'), 'already-hashed', 'their password is untouched');
});

test('the token is stored only as a hash — the link itself is never persisted', async () => {
  const { service, state } = build();
  await service.invite({
    organizationId: 'org-1',
    email: 'new@acme.test',
    roleId: 'role-staff',
    invitedBy: 'u-existing',
  });

  const token = emailedToken(state);
  assert.equal(state.tokens[0].tokenHash, hashToken(token));
  assert.doesNotMatch(JSON.stringify(state.tokens), new RegExp(token));
});
