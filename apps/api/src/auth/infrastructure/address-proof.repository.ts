/**
 * Auth · infrastructure/address-proof.repository.ts
 * The writes behind "a mailed link reached the owner of this address".
 *
 * The rule, and why the earlier account is replaced rather than cleaned, is in
 * `domain/address-proof.ts`. Everything here runs in the caller's transaction:
 * between any two of these statements the address would have no owner, or two.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { UserId } from '@deservefirst/contracts';

import { add, col, type Query } from '../../core/query';
import type { NewCredentials, ProvenAccount } from '../application/staff-ports';
import { startsAfresh, type AccountStanding } from '../domain';

type Row = Record<string, unknown>;

const standingFrom = (row: Row): AccountStanding => ({
  status: String(row.status),
  emailConfirmed: row.email_verified_at !== null,
  hasPassword: typeof row.password_hash === 'string' && row.password_hash.trim() !== '',
});

export class SqlAddressProof {
  constructor(private readonly query: Query) {}

  async standingOf(userId: string): Promise<AccountStanding | null> {
    const row = await this.query
      .table<Row>('users', { scope: 'none' })
      .select('status', 'email_verified_at', 'password_hash')
      .where('id', userId)
      .whereNull('deleted_at')
      .first();
    return row ? standingFrom(row) : null;
  }

  /** A forgotten password, replaced. Null when the link or the account is no longer good. */
  async reset(link: {
    id: string;
    userId: UserId;
    passwordHash: string;
    /** The language the page was read in, for an account that starts here. */
    locale: string | null;
    at: Date;
  }): Promise<(ProvenAccount & { sessionsRevoked: number }) | null> {
    return this.query.transaction(async (tx) => {
      const account = await settleAccount(
        tx,
        link.userId,
        { passwordHash: link.passwordHash, firstName: null, lastName: null, locale: link.locale },
        link.at,
        'replace',
      );
      if (!account) return null;
      const spent = await tx
        .table('verification_tokens', { scope: 'none' })
        .where('id', link.id)
        // Settling a claimed account withdraws its links, this one among them.
        .whereIn('status', account.replaced ? ['pending', 'revoked'] : ['pending'])
        .update({ status: 'used', used_at: link.at });
      if (spent === 0) throw new LinkSpentError();
      const sessionsRevoked = await endWaysIn(tx, link.userId, link.at);
      return { ...account, sessionsRevoked };
    }).catch((error: unknown) => {
      if (error instanceof LinkSpentError) return null;
      throw error;
    });
  }
}

/** Thrown to undo the transaction: the same link was used a moment earlier. */
class LinkSpentError extends Error {}

/**
 * Makes the account behind a followed link the mailbox owner's.
 *
 * `keep` leaves a confirmed account's own password alone, which is what an
 * invitation does; `replace` is a reset. Null when there is no such account any
 * more: another link settled it first, and the address has moved on.
 */
export async function settleAccount(
  tx: Query,
  userId: string,
  given: NewCredentials | null,
  at: Date,
  confirmed: 'keep' | 'replace',
): Promise<ProvenAccount | null> {
  const users = () => tx.table<Row>('users', { scope: 'none' });
  const theirs = () => users().where('id', userId).whereNull('deleted_at');

  // Written before it is read: whoever comes second waits here, and then reads
  // what the first one left.
  await theirs().update({ updated_at: at });
  const row = await theirs().first();
  if (!row || row.status === 'closed') return null;

  const standing = standingFrom(row);
  const fresh = startsAfresh(standing);
  if (!fresh && standing.hasPassword && standing.emailConfirmed && confirmed === 'keep') {
    return { userId, replaced: false };
  }
  if (!given) return null;

  const credentials = {
    password_hash: given.passwordHash,
    email_verified_at: (row.email_verified_at as Date | null) ?? at,
    // Only from `invited`: an account an operator stopped is not reopened by a link.
    status: row.status === 'invited' ? 'active' : String(row.status),
    ...(given.firstName ? { first_name: given.firstName } : {}),
    ...(given.lastName ? { last_name: given.lastName } : {}),
    // A reset does not change the language somebody already chose.
    ...(given.locale && (confirmed === 'keep' || !standing.emailConfirmed) ? { locale: given.locale } : {}),
  };

  if (!fresh) {
    await theirs().update({ ...credentials, updated_at: at, version: add(col('version'), 1) });
    return { userId, replaced: false };
  }

  await setAside(tx, userId, String(row.email), at);
  const id = randomUUID();
  await users().insert([
    {
      id,
      email: String(row.email),
      locale: String(row.locale ?? 'en-US'),
      time_zone: 'UTC',
      mfa_enabled: 0,
      ...credentials,
    },
  ]);
  await moveInvitations(tx, userId, id, at);
  return { userId: id, replaced: true };
}

/** Closes the account somebody set up on an address that was not shown to be theirs. */
async function setAside(tx: Query, userId: string, email: string, at: Date): Promise<void> {
  await tx
    .table('users', { scope: 'none' })
    .where('id', userId)
    .update({
      // Reserved never to be a real domain, so no letter is ever sent to it.
      email: `${userId}@unconfirmed.invalid`,
      // For an operator to recognise it by. Nothing signs in or is found by this.
      secondary_email: email,
      // Closed: every session, half-way sign-in and token is refused from here on.
      status: 'closed',
      password_hash: null,
      mfa_enabled: 0,
      mfa_secret: null,
      recovery_code_hashes: JSON.stringify([]),
      provider_ref: null,
      updated_at: at,
      version: add(col('version'), 1),
    });
  await endWaysIn(tx, userId, at);
  await tx
    .table('verification_tokens', { scope: 'none' })
    .where('user_id', userId)
    .where('status', 'pending')
    .whereIn('purpose', ['email-verification', 'password-reset'])
    .update({ status: 'revoked' });
  // Their apps acted in their name, in the stores that stay behind with them.
  await tx
    .table('app_tokens', { scope: 'none' })
    .where('user_id', userId)
    .whereNull('revoked_at')
    .update({ revoked_at: at });
  await tx
    .table('app_authorization_codes', { scope: 'none' })
    .where('user_id', userId)
    .whereNull('used_at')
    .update({ used_at: at });
}

/** Sessions, sign-ins waiting for their next step, and other reset links. */
async function endWaysIn(tx: Query, userId: string, at: Date): Promise<number> {
  await tx.table('login_flows', { scope: 'none' }).where('user_id', userId).update({ expires_at: at });
  await tx
    .table('verification_tokens', { scope: 'none' })
    .where('user_id', userId)
    .where('purpose', 'password-reset')
    .where('status', 'pending')
    .update({ status: 'revoked' });
  return tx
    .table('sessions', { scope: 'none' })
    .where('user_id', userId)
    .whereNull('revoked_at')
    .update({ revoked_at: at });
}

/** What was sent to the address follows the address: seats not opened yet, their role, the link. */
async function moveInvitations(tx: Query, from: string, to: string, at: Date): Promise<void> {
  const waiting = () =>
    tx
      .table<Row>('memberships', { scope: 'none' })
      .where('user_id', from)
      .whereIn('status', ['pending', 'undelivered'])
      .whereNull('deleted_at');
  const organizations = [
    ...new Set((await waiting().select('organization_id').get()).map((row) => String(row.organization_id))),
  ];
  if (organizations.length > 0) {
    await waiting().update({ user_id: to, updated_at: at });
    // Inviting clears every other role the person had there, so what is left in
    // these organisations is what the invitation promised.
    await tx
      .table('role_assignments', { scope: 'none' })
      .where('user_id', from)
      .whereIn('organization_id', organizations)
      .update({ user_id: to });
  }
  await tx
    .table('verification_tokens', { scope: 'none' })
    .where('user_id', from)
    .where('purpose', 'invitation')
    .where('status', 'pending')
    .update({ user_id: to });
}
