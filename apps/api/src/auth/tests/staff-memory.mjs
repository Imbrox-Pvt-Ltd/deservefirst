/**
 * Auth · tests/staff-memory.mjs
 * One organisation's staff in memory, so the rules are tested and not the SQL.
 *
 * Behind the same port the repository implements. Not a `*.test.mjs` file, so
 * the runner does not collect it.
 * Layer: tests.
 */

import { settlementOf } from '../../../dist/auth/domain/address-proof.js';

export const WRITE = ['store.read', 'content.read', 'content.manage'];
export const PUBLISH = [...WRITE, 'content.publish'];
export const RUN_STORE = [...PUBLISH, 'store.staff.manage'];
export const RUN_EVERYTHING = [...RUN_STORE, 'organization.users.read', 'organization.users.manage'];

export const isOrganizationOnly = (key) => key.startsWith('organization.');

const standingOf = (user) => ({
  status: user.status ?? 'active',
  emailConfirmed: Boolean(user.confirmed),
  hasPassword: Boolean(user.password),
});

/** `ada` manages everything, `sam` only the US store; `gil` writes there. */
export function staffMemory(over = {}) {
  const state = {
    stores: [
      { id: 'us', name: 'Acme US' },
      { id: 'in', name: 'Acme India' },
    ],
    users: [
      { id: 'ada', email: 'ada@acme.test', name: 'Ada', password: 'hashed', confirmed: true },
      { id: 'sam', email: 'sam@acme.test', name: 'Sam', password: 'hashed', confirmed: true },
      { id: 'gil', email: 'gil@acme.test', name: null, password: 'hashed', confirmed: true },
    ],
    roles: [
      { id: 'owner', name: 'Organization owner', preset: null, system: true, permissions: RUN_EVERYTHING },
      { id: 'manager', name: 'Manager', preset: null, system: false, permissions: RUN_STORE },
      { id: 'editor', name: 'Editor', preset: null, system: false, permissions: PUBLISH },
      { id: 'author', name: 'Author', preset: null, system: false, permissions: WRITE },
    ],
    assignments: [
      { userId: 'ada', roleId: 'owner', storeId: null },
      { userId: 'sam', roleId: 'manager', storeId: 'us' },
      { userId: 'gil', roleId: 'author', storeId: 'us' },
    ],
    memberships: [
      { id: 'm1', userId: 'ada', storeId: 'us', status: 'active', link: null },
      { id: 'm2', userId: 'ada', storeId: 'in', status: 'active', link: null },
      { id: 'm3', userId: 'sam', storeId: 'us', status: 'active', link: null },
      { id: 'm4', userId: 'gil', storeId: 'us', status: 'active', link: null },
    ],
    tokens: [],
    ended: [],
    /** Partners somebody let in: `PartnerLetIn`. */
    partners: [],
    ...over,
  };
  let ids = 0;
  const newId = () => `id-${(ids += 1)}`;
  const held = () =>
    state.assignments.map((entry) => {
      const role = state.roles.find((candidate) => candidate.id === entry.roleId);
      return { ...role, roleId: role.id, userId: entry.userId, storeId: entry.storeId };
    });
  const open = (link) =>
    state.memberships.filter(
      (entry) => entry.userId === link.userId && entry.status === 'pending' && entry.link === link.id,
    );

  const records = {
    stores: async () => state.stores,
    rolesOf: async (userId) => held().filter((role) => !userId || role.userId === userId),
    roles: async () => state.roles,
    storedRoleId: async (role) => role.id,
    seats: async () =>
      state.users
        .filter((user) => state.memberships.some((m) => m.userId === user.id && m.status === 'active'))
        .map((user) => ({
          userId: user.id,
          email: user.email,
          name: user.name,
          storeIds: state.memberships
            .filter((m) => m.userId === user.id && m.status === 'active' && m.storeId)
            .map((m) => m.storeId),
          roles: held().filter((role) => role.userId === user.id),
          canSignIn: !user.suspended,
        })),
    clearRoles: async (userId, where) => {
      state.assignments = state.assignments.filter(
        (entry) =>
          entry.userId !== userId ||
          !(
            where === 'everywhere' ||
            (where === 'organization' ? entry.storeId === null : where.includes(entry.storeId))
          ),
      );
    },
    addRole: async (userId, roleId, storeId) => void state.assignments.push({ userId, roleId, storeId }),
    addSeats: async (userId, storeIds, seat) =>
      storeIds.map((storeId) => {
        const id = newId();
        state.memberships.push({ id, userId, storeId, status: seat.status, link: seat.invitationId });
        return id;
      }),
    endSeats: async (userId, which) => {
      for (const seat of state.memberships) {
        const meant =
          which === 'everywhere' || (which === 'storeless' ? !seat.storeId : which.includes(seat.storeId));
        if (seat.userId === userId && seat.status === 'active' && meant) seat.status = 'ended';
      }
    },
    partnersLetIn: async (confirmedBy) =>
      state.partners.filter((entry) => !entry.ended && (!confirmedBy || entry.confirmedBy === confirmedBy)),
    endPartners: async (linkIds) => {
      for (const entry of state.partners) if (linkIds.includes(entry.linkId)) entry.ended = true;
    },
    accountFor: async (email) => state.users.find((user) => user.email === email) ?? null,
    createAccount: async (email) => {
      const user = { id: newId(), email, name: null, password: null, status: 'invited' };
      state.users.push(user);
      return user;
    },
    isInvited: async (userId) =>
      state.memberships.some((m) => m.userId === userId && m.status === 'pending'),
    invitations: async () =>
      state.memberships
        .filter((m) => m.status === 'pending' || m.status === 'undelivered')
        // One invitation may open several stores: one entry, as the database gives it.
        .filter((m, index, all) => all.findIndex((other) => other.link === m.link && other.userId === m.userId) === index)
        .map((m) => ({
          membershipId: m.id, userId: m.userId, status: m.status, wholeOrganization: false,
          storeIds: state.memberships
            .filter((other) => other.link === m.link && other.userId === m.userId && other.status === m.status)
            .map((other) => other.storeId),
          roleId: state.assignments.find((entry) => entry.userId === m.userId)?.roleId ?? null,
        })),
    closeInvitation: async (membershipId, as = 'revoked') => {
      const { userId, link } = state.memberships.find((m) => m.id === membershipId);
      for (const seat of open({ id: link, userId })) seat.status = as;
      if (as === 'revoked') await records.clearRoles(userId, 'everywhere');
      const token = state.tokens.find((entry) => entry.id === link);
      if (token?.status === 'pending') token.status = 'revoked';
    },
    replaceUndelivered: async (userId) => {
      for (const seat of state.memberships) {
        if (seat.userId === userId && seat.status === 'undelivered') seat.status = 'ended';
      }
    },
    saveLink: async (link) => void state.tokens.push({ ...link, purpose: 'invitation', status: 'pending' }),
    spendLink: async (id) => {
      const token = state.tokens.find((entry) => entry.id === id);
      if (token.status !== 'pending') return false;
      token.status = 'used';
      return true;
    },
    openSeats: async (link) => {
      const seats = open(link);
      for (const seat of seats) seat.status = 'active';
      return seats.length;
    },
    // The rule is the domain's; the tables behind it are held over HTTP.
    settleAccount: async (userId, given, _at, choice = null) => {
      const user = state.users.find((entry) => entry.id === userId);
      if (!user || user.status === 'closed') return null;
      const standing = standingOf(user);
      const settlement = settlementOf(standing, choice, Boolean(user.holds));
      const same = { userId, replaced: false, kept: settlement === 'keep', toReview: settlement === 'keep' };
      if (settlement === 'confirmed' && standing.hasPassword && standing.emailConfirmed) return same;
      if (!given) return null;
      const replaced = settlement === 'fresh';
      const theirs = replaced ? { id: newId(), email: user.email } : user;
      if (replaced) {
        Object.assign(user, { status: 'closed', email: `${user.id}@unconfirmed.invalid`, password: null });
        state.users.push(theirs);
        for (const seat of state.memberships) {
          if (seat.userId === userId && seat.status === 'pending') seat.userId = theirs.id;
        }
        state.tokens = state.tokens.map((token) => (token.userId === userId ? { ...token, userId: theirs.id } : token));
        for (const entry of state.assignments) if (entry.userId === userId) entry.userId = theirs.id;
      }
      Object.assign(theirs, {
        status: 'active', confirmed: true, password: given.passwordHash, locale: given.locale,
        name: [given.firstName, given.lastName].filter(Boolean).join(' ') || null,
      });
      return { ...same, userId: theirs.id, replaced };
    },
  };

  const storage = {
    records: () => records,
    exclusively: (_organizationId, body) => body(records),
    byLink: (_link, body) => body(records),
    takingBack: (_organizationId, body) => body(records),
    standingOf: async (userId) => standingOf(state.users.find((user) => user.id === userId)),
    heldBy: async (userId) => state.users.find((user) => user.id === userId)?.holds ?? null,
    invitationOf: async (token) => {
      const seats = state.memberships.filter((m) => m.link === token.id);
      if (seats.length === 0) return null;
      return {
        organizationId: 'org',
        status: seats.some((seat) => seat.status === 'pending') ? 'pending' : seats[0].status,
        storeNames: seats.map((seat) => state.stores.find((store) => store.id === seat.storeId).name),
        role: held().find((role) => role.userId === token.userId) ?? null,
        wholeOrganization: false,
      };
    },
  };

  const seatsOf = (userId) =>
    state.memberships
      .filter((m) => m.userId === userId && m.status === 'active')
      .map((m) => m.storeId)
      .sort();
  const rolesOf = (userId) =>
    state.assignments
      .filter((entry) => entry.userId === userId)
      .map((entry) => `${entry.roleId}@${entry.storeId ?? 'everywhere'}`)
      .sort();

  return { state, storage, newId, seatsOf, rolesOf };
}
