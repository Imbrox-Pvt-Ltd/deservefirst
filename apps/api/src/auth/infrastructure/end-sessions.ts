/**
 * Auth · infrastructure/end-sessions.ts
 * The one way to end every session of a person, and what goes with them.
 *
 * An app that somebody opened acts in their name for a day. A reset, a
 * suspension or "sign out the others" that left it alone would leave a way in,
 * so both end in one transaction, which the caller opens.
 *
 * Scope: platform. Sessions belong to a person, not to a store.
 * Layer: infrastructure.
 */

import type { UserId } from '@deservefirst/contracts';

import type { Query } from '../../core/query';
import { SqlSessionRepository } from './session.repository';

/** All of them, or all but one. Says how many sessions that were. */
export async function endSessionsOf(tx: Query, userId: string, at: Date, keep?: string): Promise<number> {
  // Sessions first: a code is only given to one that stands.
  const ended = await new SqlSessionRepository(tx).revokeAllForUser(userId as UserId, at, keep);
  await endAppsActingAs(tx, userId, at);
  return ended;
}

/**
 * A token that acts as the person does not say which device it was asked for
 * on, so all of them end. An app gets another when it is opened again. Tokens
 * of the store itself name nobody, and stay. Codes first: one being exchanged
 * now is a token below, or never.
 */
export async function endAppsActingAs(
  tx: Query,
  userId: string,
  at: Date,
  /** Only the ones in these stores. */
  storeIds?: readonly string[],
): Promise<void> {
  const codes = tx.table('app_authorization_codes', { scope: 'none' }).where('user_id', userId).whereNull('used_at');
  const tokens = tx.table('app_tokens', { scope: 'none' }).where('user_id', userId).whereNull('revoked_at');
  await (storeIds ? codes.whereIn('store_id', [...storeIds]) : codes).update({ used_at: at });
  await (storeIds ? tokens.whereIn('store_id', [...storeIds]) : tokens).update({ revoked_at: at });
}

/** Out of these stores alone, with the apps opened there. The other sessions go on. */
export async function endSessionsIn(tx: Query, userId: string, storeIds: readonly string[], at: Date): Promise<number> {
  if (storeIds.length === 0) return 0;
  const ended = await new SqlSessionRepository(tx).revokeForStores(userId as UserId, storeIds, at);
  await endAppsActingAs(tx, userId, at, storeIds);
  return ended;
}
