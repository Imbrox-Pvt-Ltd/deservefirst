/**
 * Auth · infrastructure/device.repository.ts
 * Ending sessions from the account page, and the new password that ends them.
 *
 * All of it through `LastingAccess`: it holds the person's row, so two of these
 * come one after the other, and it finds the caller's own session still open. A
 * session that was just ended cannot end the others, or set a password.
 *
 * Scope: platform. A session and a password belong to a person, who may work in
 * several stores, so what ends here ends in all of them. Every statement names
 * the person.
 * Layer: infrastructure.
 */

import type { UserId } from '@deservefirst/contracts';

import type { Allowed, GivesAccess } from '../../core/lasting-access';
import { add, col, compare, type Query } from '../../core/query';
import type { DeviceRecords, NewPassword, PasswordSet, SessionRepository } from '../application';
import { afterNewPassword } from '../domain';
import { wrongCodesColumns, wrongCodesOf } from './wrong-codes';

export class SqlDeviceRecords implements DeviceRecords {
  constructor(
    private readonly access: Pick<GivesAccess, 'give'>,
    private readonly sessions: Pick<SessionRepository, 'listForUser'>,
  ) {}

  listForUser(userId: UserId) {
    return this.sessions.listForUser(userId);
  }

  end(userId: UserId, sessionId: string, at: Date): Promise<boolean> {
    return this.access.give({ account: userId }, async ({ tx }) => {
      const ended = await openSessions(tx, userId).where('id', sessionId).update({ revoked_at: at });
      if (ended > 0) await endAppsActingAs(tx, userId, at);
      return ended > 0;
    });
  }

  endOthers(userId: UserId, keepSessionId: string, at: Date): Promise<number> {
    return this.access.give({ account: userId }, ({ tx }) => endOthers(tx, userId, keepSessionId, at));
  }

  setPassword(change: NewPassword): Promise<PasswordSet> {
    return this.access.give({ account: change.userId }, (allowed) => writePassword(allowed, change));
  }
}

const openSessions = (tx: Query, userId: string) =>
  tx.table('sessions', { scope: 'none' }).where('user_id', userId).whereNull('revoked_at');

/** The other sessions, sign-ins half way to becoming one, and apps in this person's name. */
async function endOthers(tx: Query, userId: string, keep: string, at: Date): Promise<number> {
  // First, so that one becoming a session now is a session below, or never.
  await tx.table('login_flows', { scope: 'none' }).where('user_id', userId).update({ expires_at: at });
  const ended = await openSessions(tx, userId)
    .whereCondition(compare(col('id'), '<>', keep))
    .update({ revoked_at: at });
  await endAppsActingAs(tx, userId, at);
  return ended;
}

/**
 * A token that acts as the person does not say which device it was asked for
 * on, so all of them end. An app gets another when it is opened again. Codes
 * first: one being exchanged now is a token below, or never.
 */
async function endAppsActingAs(tx: Query, userId: string, at: Date): Promise<void> {
  await tx.table('app_authorization_codes', { scope: 'none' })
    .where('user_id', userId).whereNull('used_at').update({ used_at: at });
  await tx.table('app_tokens', { scope: 'none' })
    .where('user_id', userId).whereNull('revoked_at').update({ revoked_at: at });
}

/**
 * The password was checked before this row was held. Whatever could have
 * replaced it since has ended the session it was checked for, and then nothing
 * here is reached.
 */
async function writePassword({ tx }: Allowed, change: NewPassword): Promise<PasswordSet> {
  const { userId, session, at } = change;
  const person = () => tx.table<Record<string, unknown>>('users', { scope: 'none' }).where('id', userId);
  const row = await person().first();
  await person().update({
    password_hash: change.passwordHash,
    ...wrongCodesColumns(afterNewPassword(wrongCodesOf(row ?? {}), at)),
    updated_at: at,
    version: add(col('version'), 1),
  });
  // Letters asked for before it, as after a reset.
  await tx.table('verification_tokens', { scope: 'none' })
    .where('user_id', userId).where('purpose', 'password-reset').where('status', 'pending')
    .update({ status: 'revoked' });
  const revoked = await endOthers(tx, userId, session.id, at);
  const own = () => openSessions(tx, userId).where('id', session.id);
  const { expires_at: expiresAt } = (await own().select('expires_at').first()) as { expires_at: Date | string };
  await own().update({
    id: session.newId,
    handle: session.newId,
    refresh_token_hash: session.refreshTokenHash,
  });
  return { revoked, expiresAt: new Date(expiresAt) };
}
