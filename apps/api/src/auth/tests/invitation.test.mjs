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
  };
  let ids = 0;

  const mailer = {
    send: async (message) => {
      state.sent.push(message);
      return { status: over.deliveryStatus ?? 'sent' };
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
      state.memberships.find((m) => m.userId === userId) ?? null,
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
  const { service, state } = build({ deliveryStatus: 'failed' });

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

  await service.accept(emailedToken(state));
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

  await service.accept(token);
  await assert.rejects(
    () => service.accept(token),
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
    () => service.accept(token),
    (error) => error instanceof InvitationError && /withdrawn/.test(error.message),
  );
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
