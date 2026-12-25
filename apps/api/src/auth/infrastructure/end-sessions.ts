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
import { parseJsonArray } from './json-array';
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

/**
 * Out of one organization on every device. A session of theirs in another
 * company's store is not this one's to end, and could walk back in: it goes on
 * there and opens nothing here. Says how many were ended.
 */
export async function signOutOfOrganization(
  tx: Query,
  of: { readonly organizationId: string; readonly userId: string; readonly storeIds: readonly string[] },
  at: Date,
): Promise<number> {
  const { organizationId, userId, storeIds } = of;
  const open = () => tx.table<{ id: string; organization_id: string | null; signed_out_of: unknown }>('sessions', { scope: 'none' })
    .where('user_id', userId).whereNull('revoked_at');
  // Held first: one that is changing store now is seen where it ends up, or finds the mark there.
  const standing = await open().select('id', 'organization_id', 'signed_out_of').orderBy('id').forUpdate().get();
  let ended = 0;
  for (const session of standing) {
    if (session.organization_id === organizationId) {
      ended += await open().where('id', session.id).update({ revoked_at: at });
      continue;
    }
    const from = new Set(parseJsonArray(session.signed_out_of)).add(organizationId);
    await open().where('id', session.id).update({ signed_out_of: JSON.stringify([...from]) });
  }
  await endAppsActingAs(tx, userId, at, storeIds);
  return ended;
}

/** Out of these stores alone, with the apps opened there. The other sessions go on. */
export async function endSessionsIn(tx: Query, userId: string, storeIds: readonly string[], at: Date): Promise<number> {
  if (storeIds.length === 0) return 0;
  const ended = await new SqlSessionRepository(tx).revokeForStores(userId as UserId, storeIds, at);
  await endAppsActingAs(tx, userId, at, storeIds);
  return ended;
}
