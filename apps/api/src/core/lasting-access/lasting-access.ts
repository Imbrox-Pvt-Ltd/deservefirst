/**
 * Core · lasting-access/lasting-access.ts
 * The one door for writes that give access which outlasts the request: an
 * address events are sent to, an app and its codes and tokens, a partner, a
 * seat, a store, a password, two-step sign-in.
 *
 * A request is allowed when it arrives and writes a little later. In between,
 * the owner of an account may have answered "keep" (`auth/domain/address-proof`)
 * and ended everybody else's access; what was written then would stay, and
 * nobody would be shown it. So the write takes the same rows as that answer, in
 * the same order (the company, then the person, then the rest), and asks again
 * whether its caller is still let in. Either it comes first, and the answer
 * finds and pauses it, or it comes second and is refused.
 *
 * `Allowed` can only be had here, and the writers ask for it: a new one that
 * gives access without it does not compile. `tests/lasting-access.test.mjs`
 * holds the list of tables and writers.
 *
 * Nothing may be waited for in here but the database. An event, a letter or
 * another server comes after what this returns.
 * Layer: core.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

import type { RequestContext } from '@deservefirst/contracts';

import { now, type Query } from '../query';
import { credentialOf, getRequestContext } from '../tenant-context';

declare const allowed: unique symbol;

/** The transaction in which the caller was found to be still let in. */
export interface Allowed {
  readonly tx: Query;
  readonly [allowed]: true;
}

/** Where the access is given. An `account` is the caller's own. */
export type Within =
  /** `anySeat`: a seat in the store's company will do. `write` asks what the caller answers for. */
  | { readonly storeId: string; readonly anySeat?: true }
  /** Several companies, all held. A seat in one will do, and `write` asks here as well. */
  | { readonly companies: readonly string[] }
  /** `partnerId`: done from a seat at the partner whose company it is. */
  | { readonly organizationId: string; readonly partnerId?: string }
  | { readonly account: string; readonly partnerId?: string };

const callers = new AsyncLocalStorage<RequestContext>();

/**
 * Says who asks, for a route that runs in no store: a person's own account, a
 * company's staff. Binding the whole request there would send what happens to
 * the webhooks of whichever store they have open.
 */
export const actingAs = <T>(caller: RequestContext, work: () => Promise<T>): Promise<T> =>
  callers.run(caller, work);

/** The caller was let in when they asked and is not any more. */
export class AccessEndedError extends Error {
  readonly status = 401;
  readonly code = 'unauthenticated';
  readonly reason: string | undefined;
  constructor(app = false) {
    super(app ? 'This access token is not valid any more.' : 'You were signed out. Sign in again.');
    // Answered as any other request with a session or a token that has ended.
    this.name = app ? 'InvalidTokenError' : 'AuthenticationError';
    this.reason = app ? undefined : 'error.code.unauthenticated';
  }
}

/** A caller that never gives lasting access, whatever it was let in for. */
export class NoLastingAccessError extends Error {
  readonly status = 403;
  readonly code = 'forbidden';
  readonly reason = 'error.code.forbidden';
  constructor() {
    super('This can only be done by a person who is signed in, or by an app on its own store.');
    this.name = 'NoLastingAccessError';
  }
}

/**
 * For a command somebody runs on the server itself (`tools/platform-cli`). There
 * is no request there, and nobody to ask: who can run it can write the row by
 * hand. Never for anything the API does, and a test holds that.
 */
export const atTheTerminal = (tx: Query): Allowed => ({ tx }) as Allowed;

export type GivesAccess = Pick<LastingAccess, 'give' | 'onProof'>;

export class LastingAccess {
  constructor(private readonly query: Query) {}

  /** Runs `write` if the caller of this request is still let in where it writes. */
  give<T>(within: Within, write: (allowed: Allowed) => Promise<T>): Promise<T> {
    const caller = getRequestContext() ?? callers.getStore();
    return this.locked(within, async (tx, companies) => {
      await assertStillLetIn(tx, caller, within, companies);
      return write({ tx } as Allowed);
    });
  }

  /**
   * The same rows, for a caller who has no session: whoever holds a mailed link
   * or an app's code, and the platform taking back what it began. `write` must
   * itself spend the proof, under a condition, or give nothing.
   */
  onProof<T>(within: Within, write: (allowed: Allowed) => Promise<T>): Promise<T> {
    return this.locked(within, (tx) => write({ tx } as Allowed));
  }

  private async locked<T>(
    within: Within,
    body: (tx: Query, companies: readonly string[]) => Promise<T>,
  ): Promise<T> {
    const companies = 'account' in within ? [] : await this.companiesOf(within);
    return this.query.transaction(async (tx) => {
      // Written before anything is read: a transaction sees the rows as they
      // were at its first read, and that must come after the wait for this one.
      let held = 0;
      // In one order, for the same reason as `withAccountHeld`.
      for (const id of companies) {
        held += await tx.table('organizations', { scope: 'none' }).where('id', id).update({ updated_at: now() });
      }
      if ('account' in within) {
        held = await tx.table('users', { scope: 'none' }).where('id', within.account).update({ updated_at: now() });
      }
      if (held === 0 || held < companies.length) throw new AccessEndedError();
      return body(tx, companies);
    });
  }

  /** Asked outside the transaction. A store never changes its company. */
  private async companiesOf(within: Exclude<Within, { account: string }>): Promise<readonly string[]> {
    if ('companies' in within) return [...new Set(within.companies)].sort();
    if ('organizationId' in within) return [within.organizationId];
    const store = await this.query
      .table<{ organization_id: string }>('stores', { scope: 'none' })
      .select('organization_id')
      .where('id', within.storeId)
      .first();
    if (!store) throw new AccessEndedError();
    return [String(store.organization_id)];
  }
}

/**
 * Who may, kind by kind. What a row holds is written to it again: that reads
 * the present row and not the transaction's older picture of it, and keeps it.
 */
async function assertStillLetIn(
  tx: Query,
  caller: RequestContext | undefined,
  within: Within,
  companies: readonly string[],
): Promise<void> {
  if (!caller) throw new NoLastingAccessError();
  const credential = credentialOf(caller);

  if (caller.actorType === 'app') {
    if (!credential || !('appTokenId' in credential)) throw new AccessEndedError(true);
    // On its own store only, and while both the token and the app stand.
    if (!('storeId' in within) || within.storeId !== caller.storeId) throw new NoLastingAccessError();
    const token = await tx.table('app_tokens', { scope: 'none' })
      .where('id', credential.appTokenId).whereNull('revoked_at').update({ revoked_at: null });
    const app = await tx.table('app_installations', { scope: 'none' })
      .where('app_id', String(caller.appId)).where('store_id', within.storeId)
      .where('status', 'installed').whereNull('deleted_at').update({ status: 'installed' });
    if (token === 0 || app === 0) throw new AccessEndedError(true);
    return;
  }

  if (caller.actorType === 'system') {
    // A job or a start-up step of ours. An automation token is `partner`.
    if (caller.accessType === 'platform' && caller.userId === null) return;
    throw new NoLastingAccessError();
  }

  if (caller.accessType === 'storefront') throw new NoLastingAccessError();
  if (!caller.userId || !credential || !('sessionId' in credential)) throw new AccessEndedError();
  const session = await tx.table('sessions', { scope: 'none' })
    .where('id', credential.sessionId).where('user_id', caller.userId)
    .whereNull('revoked_at').where('expires_at', '>', new Date()).update({ revoked_at: null });
  if (session === 0) throw new AccessEndedError();

  if ('account' in within && within.account !== caller.userId) throw new NoLastingAccessError();
  if ('partnerId' in within && within.partnerId) {
    const seat = await tx.table('partner_staff', { scope: 'none' })
      .where('partner_id', within.partnerId).where('user_id', caller.userId)
      .where('status', 'active').whereNull('deleted_at').update({ status: 'active' });
    if (seat === 0) throw new AccessEndedError();
    return;
  }
  // A partner in a client's store works there, and opens nothing that stays.
  if (!('account' in within) && caller.accessType === 'partner') throw new NoLastingAccessError();
  // An operator, also one helping a store, answers for every store and has no seat in it.
  if ('account' in within || caller.accessType === 'platform') return;
  const seats = tx.table('memberships', { scope: 'none' })
    .where('user_id', caller.userId).where('status', 'active').whereNull('deleted_at');
  if ('storeId' in within && !within.anySeat) seats.where('store_id', within.storeId);
  else seats.whereIn('organization_id', companies);
  if ((await seats.update({ status: 'active' })) === 0) throw new AccessEndedError();
}
