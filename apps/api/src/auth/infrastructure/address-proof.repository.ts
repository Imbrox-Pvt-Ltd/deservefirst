/**
 * Auth · infrastructure/address-proof.repository.ts
 * The writes behind "a mailed link reached the owner of this address".
 *
 * The rule, and the owner's choice between the account that is there and a new
 * one, are in `domain/address-proof.ts`. Everything here runs in the caller's transaction:
 * between any two of these statements the address would have no owner, or two.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { UserId } from '@deservefirst/contracts';

import { add, as, col, compare, now, type Query } from '../../core/query';
import type { NewCredentials, ProvenAccount } from '../application/staff-ports';
import {
  afterNewPassword,
  holdsSomething,
  settlementOf,
  startsAfresh,
  type AccountStanding,
  type AddressChoice,
  type HeldThings,
} from '../domain';
import { pauseOthers } from './access-review.repository';
import { NO_WRONG_CODES_YET, wrongCodesColumns, wrongCodesOf } from './wrong-codes';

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

  /** What there is to keep, or null when there is no question to ask. */
  async heldBy(userId: string): Promise<HeldThings | null> {
    const standing = await this.standingOf(userId);
    if (!standing || !startsAfresh(standing)) return null;
    const held = await heldThings(this.query, userId);
    return holdsSomething(held) ? held : null;
  }

  /** A forgotten password, replaced. Null when the link or the account is no longer good. */
  async reset(link: {
    id: string;
    userId: UserId;
    passwordHash: string;
    /** The language the page was read in, for an account that starts here. */
    locale: string | null;
    choice: AddressChoice | null;
    at: Date;
  }): Promise<(ProvenAccount & { sessionsRevoked: number }) | null> {
    return withAccountHeld(this.query, link.userId, null, async (tx) => {
      const account = await settleAccount(
        tx,
        link.userId,
        { passwordHash: link.passwordHash, firstName: null, lastName: null, locale: link.locale },
        link.at,
        'reset',
        link.choice,
      );
      if (!account) return null;
      const spent = await tx
        .table('verification_tokens', { scope: 'none' })
        .where('id', link.id)
        // Settling an unconfirmed account withdraws its links, this one among them.
        .whereIn('status', account.replaced || account.kept ? ['pending', 'revoked'] : ['pending'])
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

/** The companies an account has a seat in, and those of the partners it works for. */
async function companiesOf(query: Query, userId: string): Promise<readonly string[]> {
  const seats = await query.table<Row>('memberships', { scope: 'none' })
    .distinct().select('organization_id')
    .where('user_id', userId).whereNull('deleted_at').get();
  const partners = await query.table<Row>('partner_staff', { scope: 'none', alias: 's' })
    .select(as(col('p.organization_id'), 'organization_id'))
    .join('partners', compare(col('p.id'), '=', col('s.partner_id')), 'p')
    .where('s.user_id', userId).whereNull('s.deleted_at').get();
  return [...seats, ...partners]
    .filter((row) => row.organization_id !== null)
    .map((row) => String(row.organization_id));
}

/**
 * One transaction that holds the companies of an account and then the account
 * itself, before it reads anything. Whoever gives access in one of them takes
 * the same rows in the same order (`core/lasting-access`): what they wrote is
 * seen here, or they find out here what was decided.
 */
export async function withAccountHeld<T>(
  query: Query,
  userId: string,
  company: string | null,
  body: (tx: Query) => Promise<T>,
): Promise<T> {
  const held = new Set([...(await companiesOf(query, userId)), ...(company ? [company] : [])]);
  return query.transaction(async (tx) => {
    // Always in one order, so that two of these cannot each wait for the other.
    for (const id of [...held].sort()) {
      await tx.table('organizations', { scope: 'none' }).where('id', id).update({ updated_at: now() });
    }
    await tx.table('users', { scope: 'none' }).where('id', userId).update({ updated_at: now() });
    const missed = (await companiesOf(tx, userId)).filter((id) => !held.has(id));
    if (missed.length > 0) {
      for (const id of missed) held.add(id);
      throw new CompanyMissedError();
    }
    return body(tx);
  });
}

/** Begun again from the start, as the database asks for it, with the new company held too. */
class CompanyMissedError extends Error {
  readonly code = '40001';
}

/** Thrown to undo the transaction: the same link was used a moment earlier. */
class LinkSpentError extends Error {}

/** What an account opened and holds a seat in: stores, companies left without one, partner accounts. */
async function heldThings(query: Query, userId: string): Promise<HeldThings> {
  const table = (name: string, alias: string) => query.table<Row>(name, { scope: 'none', alias });
  const seats = await table('memberships', 'm')
    .select(
      as(col('o.id'), 'company_id'), as(col('o.name'), 'company'),
      as(col('s.id'), 'store_id'), as(col('s.name'), 'store'), as(col('s.created_at'), 'created_at'),
      as(col('s.deleted_at'), 'gone'),
    )
    .join('organizations', compare(col('o.id'), '=', col('m.organization_id')), 'o')
    .leftJoin('stores', compare(col('s.id'), '=', col('m.store_id')), 's')
    .where('m.user_id', userId)
    .where('m.status', 'active')
    .whereNull('m.deleted_at')
    .orderBy('s.created_at')
    .get();
  const stores = seats.filter((row) => row.store_id !== null && row.gone === null);
  const withStore = new Set(stores.map((row) => row.company_id));
  const people =
    stores.length === 0
      ? []
      : await table('memberships', 'm')
          .select(as(col('m.store_id'), 'store_id'), as(col('m.user_id'), 'user_id'))
          .distinct()
          .whereIn('m.store_id', stores.map((row) => String(row.store_id)))
          .where('m.user_id', '<>', userId)
          .where('m.status', 'active')
          .whereNull('m.deleted_at')
          .get();
  const partners = await table('partner_staff', 's')
    .select(as(col('p.name'), 'name'))
    .join('partners', compare(col('p.id'), '=', col('s.partner_id')), 'p')
    .where('s.user_id', userId)
    .where('s.status', 'active')
    .whereNull('s.deleted_at')
    .whereNull('p.deleted_at')
    .get();
  const companies = seats.filter((row) => !withStore.has(row.company_id)).map((row) => String(row.company ?? ''));
  return {
    stores: stores.map((row) => ({
      name: String(row.store ?? ''),
      createdAt: new Date(row.created_at as string | Date).toISOString(),
      otherPeople: people.filter((seat) => seat.store_id === row.store_id).length,
    })),
    companies: [...new Set([...companies, ...partners.map((row) => String(row.name ?? ''))])],
  };
}

/**
 * Makes the account behind a followed link the mailbox owner's.
 *
 * An `invitation` leaves a confirmed account's own password alone; a `reset`
 * replaces it. Null when there is no such account any more: another link
 * settled it first, and the address has moved on. Refuses when the owner has a
 * choice to make and has not made it, or made it a second time. That is judged
 * here, on the locked row, so that two answers cannot both be carried out.
 */
export async function settleAccount(
  tx: Query,
  userId: string,
  given: NewCredentials | null,
  at: Date,
  by: 'invitation' | 'reset',
  choice: AddressChoice | null,
): Promise<ProvenAccount | null> {
  const users = () => tx.table<Row>('users', { scope: 'none' });
  const theirs = () => users().where('id', userId).whereNull('deleted_at');
  const same = { userId, replaced: false, kept: false, toReview: false };

  // Held by `withAccountHeld`: whoever came second waited there, and reads here
  // what the first one left.
  const row = await theirs().first();
  if (!row || row.status === 'closed') return null;

  const standing = standingFrom(row);
  const holds = !choice && startsAfresh(standing) && holdsSomething(await heldThings(tx, userId));
  const settlement = settlementOf(standing, choice, holds);
  if (settlement === 'confirmed' && standing.hasPassword && standing.emailConfirmed && by === 'invitation') {
    return same;
  }
  if (!given) return null;

  const credentials = {
    password_hash: given.passwordHash,
    email_verified_at: (row.email_verified_at as Date | null) ?? at,
    // Only from `invited`: an account an operator stopped is not reopened by a link.
    status: row.status === 'invited' ? 'active' : String(row.status),
    ...(given.firstName ? { first_name: given.firstName } : {}),
    ...(given.lastName ? { last_name: given.lastName } : {}),
  };
  // A language somebody already chose is theirs. A new account has none yet.
  const locale =
    given.locale && (by === 'invitation' || !standing.emailConfirmed)
      ? given.locale
      : String(row.locale ?? 'en-US');

  if (settlement === 'confirmed') {
    const wrong = afterNewPassword(wrongCodesOf(row), at);
    await theirs().update({
      ...credentials,
      ...wrongCodesColumns(wrong),
      locale,
      updated_at: at,
      version: add(col('version'), 1),
    });
    return same;
  }
  if (settlement === 'keep') {
    await theirs().update({ ...NO_CREDENTIALS, ...credentials, updated_at: at, version: add(col('version'), 1) });
    await endEverything(tx, userId, at);
    return { ...same, kept: true, toReview: await pauseOthers(tx, userId, at) };
  }

  await setAside(tx, userId, String(row.email), at);
  const id = randomUUID();
  await users().insert([
    {
      id,
      email: String(row.email),
      locale,
      time_zone: 'UTC',
      mfa_enabled: 0,
      ...credentials,
    },
  ]);
  await moveInvitations(tx, userId, id, at);
  return { ...same, userId: id, replaced: true };
}

/** Every credential a user row holds, emptied. */
const NO_CREDENTIALS = {
  password_hash: null,
  mfa_enabled: 0,
  mfa_secret: null,
  recovery_code_hashes: JSON.stringify([]),
  mfa_last_step: null,
  ...NO_WRONG_CODES_YET,
  provider_ref: null,
};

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
      ...NO_CREDENTIALS,
      updated_at: at,
      version: add(col('version'), 1),
    });
  await endEverything(tx, userId, at);
}

/** Every way in that does not need the password: sessions, links, tokens, codes. */
async function endEverything(tx: Query, userId: string, at: Date): Promise<void> {
  await endWaysIn(tx, userId, at);
  await tx
    .table('verification_tokens', { scope: 'none' })
    .where('user_id', userId)
    .where('status', 'pending')
    .whereIn('purpose', ['email-verification', 'password-reset'])
    .update({ status: 'revoked' });
  // Apps that act in this person's name.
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
  // What builds and publishes a partner's apps without anybody signing in.
  const partners = await tx
    .table<Row>('partner_staff', { scope: 'none' })
    .select('partner_id')
    .where('user_id', userId)
    .where('role', 'owner')
    .where('status', 'active')
    .get();
  if (partners.length > 0) {
    await tx
      .table('app_automation_tokens', { scope: 'none' })
      .whereIn('partner_id', partners.map((row) => String(row.partner_id)))
      .whereNull('revoked_at')
      .update({ revoked_at: at });
  }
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
