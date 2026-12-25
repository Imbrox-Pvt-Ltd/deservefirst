/**
 * Auth · infrastructure/session.repository.ts
 * Sessions and in-progress login flows.
 *
 * Both are platform-scoped, not store-scoped, and that is the point: a session
 * belongs to a PERSON, who may be a member of several stores and switches
 * between them without logging in again (§5.1). Scoping the session to a store
 * would make "switch store" mean "sign in again", which is the behaviour the
 * multi-store model exists to avoid.
 *
 * The refresh token is stored only as a hash. A leaked sessions table must not
 * be a set of working credentials, and there is never a reason to read the
 * original back — it is compared, not recovered.
 * Layer: infrastructure.
 */

import type { OrganizationId, StoreId, UserId } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { add, col, compare, now, type Query, type Valued } from '../../core/query';
import type {
  LoginFlowRepository,
  SecondFactorCode,
  SecondFactorOutcome,
  SessionRepository,
} from '../application';
import { parseJsonArray } from './identity.repository';
import { wrongCodesColumns, wrongCodesOf } from './wrong-codes';
import {
  afterRightCode,
  afterWrongCode,
  codesPausedUntil,
  MAX_LOGIN_ATTEMPTS,
  redeemRecoveryCode,
  totpStepOf,
  type LoginFlow,
  type Session,
} from '../domain';

interface SessionRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  store_id: string | null;
  organization_id: string | null;
  refresh_token_hash: string;
  device_label: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: Date | string;
  last_seen_at: Date | string;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  second_step: number | boolean | null;
}

const date = (value: Date | string | null): Date | null => (value ? new Date(value) : null);

export class SqlSessionRepository implements SessionRepository {
  private readonly table = 'sessions';

  constructor(private readonly query: Query) {}

  /**
   * `sessions` is PLATFORM-scoped, and every statement here says so.
   *
   * A session belongs to a person, not to a store: it is created before any
   * store is chosen, it survives switching between them, and revoking one has
   * to work from anywhere. The manifest declares `scope: 'platform'` for
   * exactly that reason.
   *
   * It is written out rather than implied. Until Batch 32 a table the adapter
   * had never heard of was silently unscoped, so "platform-scoped on purpose"
   * and "store-scoped and forgotten" produced identical code — which is how
   * B31-002 reached a running server. `table()` refuses an undeclared table
   * now, and this is what saying so looks like.
   */
  private sessions<TRow extends Record<string, unknown> = Record<string, unknown>>() {
    return this.query.table<TRow>(this.table, { scope: 'none' });
  }

  private toDomain(row: SessionRow): Session {
    return {
      id: row.id,
      userId: row.user_id as UserId,
      storeId: row.store_id as StoreId | null,
      organizationId: row.organization_id as OrganizationId | null,
      refreshTokenHash: row.refresh_token_hash,
      deviceLabel: row.device_label,
      ipAddress: row.ip_address,
      userAgent: row.user_agent,
      createdAt: date(row.created_at)!,
      lastSeenAt: date(row.last_seen_at)!,
      expiresAt: date(row.expires_at)!,
      revokedAt: date(row.revoked_at),
      secondStep: Boolean(Number(row.second_step ?? 0)),
    };
  }

  async findById(id: string): Promise<Session | null> {
    const row = await this.sessions<SessionRow>().where('id', id).first();
    return row ? this.toDomain(row) : null;
  }

  async findByRefreshHash(hash: string): Promise<Session | null> {
    const row = await this.sessions<SessionRow>()
      .where('refresh_token_hash', hash)
      .first();
    return row ? this.toDomain(row) : null;
  }

  async listForUser(userId: UserId): Promise<readonly Session[]> {
    const rows = await this.sessions<SessionRow>()
      .where('user_id', userId)
      .whereNull('revoked_at')
      .orderBy('last_seen_at', 'DESC')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  async rotate(sessionId: string, from: string, to: string, expiresAt: Date): Promise<boolean> {
    const changed = await this.sessions()
      .where('id', sessionId)
      .where('refresh_token_hash', from)
      .whereNull('revoked_at')
      .update({ refresh_token_hash: to, expires_at: expiresAt, last_seen_at: new Date() });
    return changed > 0;
  }

  async rescope(sessionId: string, storeId: StoreId, organizationId: OrganizationId): Promise<void> {
    await this.sessions()
      .where('id', sessionId)
      .update({ store_id: storeId, organization_id: organizationId });
  }

  async revoke(sessionId: string, at: Date): Promise<void> {
    await this.sessions().where('id', sessionId).update({ revoked_at: at });
  }

  /**
   * Revokes every live session for a person, and reports how many it revoked.
   *
   * **One statement, and the count is the UPDATE's own.** This used to be a
   * SELECT followed by an UPDATE, which was wrong twice over.
   *
   * It was wrong in the way B19-002 records: the SELECT shared the UPDATE's
   * parameter array while starting its own placeholders at `p(2)`. On Postgres
   * `$2` names the parameter; on MySQL every placeholder is `?` and binds
   * positionally, so the read became `WHERE user_id = <timestamp>`, matched
   * nothing, returned 0 and skipped the update entirely. Revoking a person's
   * sessions revoked nothing on the database this platform actually runs on —
   * password reset was theatre, and so was removing a colleague.
   *
   * And it was wrong more quietly: the number returned came from the SELECT, so
   * a session revoked by somebody else between the two statements was counted
   * as revoked by this one.
   *
   * The adapter removes both. There is no second statement to disagree with,
   * and no placeholder for anybody to number — `update()` returns what the
   * database actually changed.
   */
  async revokeAllForUser(userId: UserId, at: Date, exceptSessionId?: string): Promise<number> {
    const statement = this.sessions()
      .where('user_id', userId)
      .whereNull('revoked_at');

    if (exceptSessionId) statement.whereCondition(compare(col('id'), '<>', exceptSessionId));

    return statement.update({ revoked_at: at });
  }

  /** Ends the sessions that are in one of these stores now; the others go on. */
  async revokeForStores(userId: UserId, storeIds: readonly string[], at: Date): Promise<number> {
    if (storeIds.length === 0) return 0;
    return this.sessions()
      .where('user_id', userId)
      .whereIn('store_id', [...storeIds])
      .whereNull('revoked_at')
      .update({ revoked_at: at });
  }

  /** Leaves this person signed in, with that store no longer open. */
  async leaveStore(userId: UserId, storeId: StoreId): Promise<void> {
    await this.sessions()
      .where('user_id', userId)
      .where('store_id', storeId)
      .whereNull('revoked_at')
      .update({ store_id: null, organization_id: null });
  }

  async touch(sessionId: string, at: Date): Promise<void> {
    await this.sessions().where('id', sessionId).whereNull('revoked_at').update({ last_seen_at: at });
  }
}

interface FlowRow extends Record<string, unknown> {
  id: string;
  step: string;
  intent: string | null;
  email: string | null;
  user_id: string | null;
  return_path: string | null;
  attempts: number;
  created_at: Date | string;
  expires_at: Date | string;
  second_step: number | boolean | null;
}

/**
 * A login flow is short-lived server state for a login in progress.
 *
 * It exists so the steps — password, MFA, choosing a store — cannot be skipped
 * or reordered by a client that simply posts to the last one. The rid is the
 * only thing the browser holds, and it proves nothing on its own.
 */
export class SqlLoginFlowRepository implements LoginFlowRepository {
  private readonly table = 'login_flows';

  constructor(private readonly query: Query) {}

  /**
   * PLATFORM-scoped, and for a sharper reason than sessions: a login flow
   * exists BEFORE anyone knows who is logging in, let alone which store. There
   * is no tenant to scope it to at the moment it is created.
   */
  private flows<TRow extends Record<string, unknown> = Record<string, unknown>>() {
    return this.query.table<TRow>(this.table, { scope: 'none' });
  }

  async create(flow: LoginFlow): Promise<void> {
    await this.flows().insert([
      {
        id: flow.rid,
        handle: flow.rid,
        rid: flow.rid,
        step: flow.step,
        intent: flow.intent,
        email: flow.email,
        user_id: flow.userId,
        return_path: flow.returnPath,
        attempts: flow.attempts,
        expires_at: flow.expiresAt,
        version: 1,
      },
    ]);
  }

  async find(rid: string): Promise<LoginFlow | null> {
    const row = await this.flows<FlowRow>().where('id', rid).first();
    if (!row) return null;

    return {
      rid: row.id,
      step: row.step as LoginFlow['step'],
      // Older rows predate the column; a store flow is the safe reading.
      intent: (row.intent as LoginFlow['intent']) ?? 'store',
      email: row.email,
      userId: row.user_id as UserId | null,
      returnPath: row.return_path,
      attempts: Number(row.attempts),
      startedAt: new Date(row.created_at),
      expiresAt: new Date(row.expires_at),
      secondStep: Boolean(Number(row.second_step ?? 0)),
    };
  }

  async advance(from: LoginFlow, to: LoginFlow): Promise<boolean> {
    return this.moveOn(this.query, from, to);
  }

  /**
   * The whole move is in the condition, so of two requests that read the same
   * flow one goes on. `expires_at` is compared with what was read rather than
   * with the clock: ending somebody's sign-ins sets it, possibly to this very
   * millisecond, and that has to win.
   */
  private async moveOn(query: Query, from: LoginFlow, to: LoginFlow): Promise<boolean> {
    // The password's attempt was taken before it was checked, perhaps the last
    // one. A right password gives it back.
    const paid = from.step === 'password';
    const waiting = this.waiting(query, from);
    const changed = await (paid ? waiting : waiting.where('attempts', '<', MAX_LOGIN_ATTEMPTS)).update({
      step: to.step,
      email: to.email,
      user_id: to.userId,
      // Never the number that was read: a failure counted meanwhile would be undone.
      ...(paid ? { attempts: add(col('attempts'), -1) } : {}),
      // Written by the move that weighed the code, and by nothing else.
      ...(from.step === 'mfa' && to.step === 'store-select' ? { second_step: 1 } : {}),
    });
    return changed > 0;
  }

  /** The flow, while it still is as it was read. */
  private waiting(query: Query, flow: LoginFlow) {
    return query
      .table<FlowRow>(this.table, { scope: 'none' })
      .where('id', flow.rid)
      .where('step', flow.step)
      .where('expires_at', flow.expiresAt);
  }

  async takeAttempt(flow: LoginFlow): Promise<boolean> {
    return this.countAttempt(this.query, flow);
  }

  /** Counted and compared in one statement: of any number at once, no more than the limit succeed. */
  private async countAttempt(query: Query, flow: LoginFlow): Promise<boolean> {
    const changed = await this.waiting(query, flow)
      .where('attempts', '<', MAX_LOGIN_ATTEMPTS)
      .update({ attempts: add(col('attempts'), 1) });
    return changed > 0;
  }

  /** The person's row first, as below. */
  async passPassword(
    from: LoginFlow,
    to: LoginFlow,
    checked: { readonly hash: string; readonly rehashed: string | null },
  ): Promise<'passed' | 'changed' | 'moved'> {
    return this.query.transaction(async (tx) => {
      const same = await tx
        .table('users', { scope: 'none' })
        .where('id', to.userId as string)
        .where('password_hash', checked.hash)
        .update({ password_hash: checked.rehashed ?? checked.hash });
      if (same === 0) return 'changed';
      return (await this.moveOn(tx, from, to)) ? 'passed' : 'moved';
    });
  }

  /**
   * One code at a time for one person: the person's row is held from before the
   * counts are read until the new ones are written. The person first and the
   * flow second, the order a password reset takes them in as well.
   */
  async weighSecondFactor(
    from: LoginFlow,
    to: LoginFlow,
    given: SecondFactorCode,
    at: Date,
  ): Promise<SecondFactorOutcome> {
    const userId = from.userId as string;
    try {
      return await this.query.transaction(async (tx) => {
        const person = () =>
          tx.table<TwoStepRow>('users', { scope: 'none' }).where('id', userId).where('mfa_enabled', true);
        // Written before it is read: whoever comes second waits here, and then
        // reads what the first one left.
        if ((await person().update({ updated_at: now() })) === 0) return { outcome: 'moved' };
        const flow = await this.waiting(tx, from).where('attempts', '<', MAX_LOGIN_ATTEMPTS).first();
        const row = await person().first();
        if (!flow || row?.status !== 'active') return { outcome: 'moved' };

        const change = given.kind === 'recovery' ? recoveryCode(row, given.code) : authenticatorCode(row, given.code, at);
        if (change.outcome === 'paused') return change;
        if (change.write) await person().update(change.write);
        if (change.outcome !== 'passed') {
          await this.countAttempt(tx, from);
          return change;
        }
        // Undone, so that a code is not spent on a sign-in that went elsewhere.
        if (!(await this.moveOn(tx, from, to))) throw new FlowMovedError();
        return change;
      });
    } catch (error) {
      if (error instanceof FlowMovedError) return { outcome: 'moved' };
      throw error;
    }
  }

  async openSession(from: LoginFlow, session: Session): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      if (!(await this.moveOn(tx, from, { ...from, step: 'complete' }))) return false;
      await tx.table('sessions', { scope: 'none' }).insert([
        {
          id: session.id,
          handle: session.id,
          user_id: session.userId,
          store_id: session.storeId,
          organization_id: session.organizationId,
          refresh_token_hash: session.refreshTokenHash,
          device_label: session.deviceLabel,
          ip_address: session.ipAddress,
          user_agent: session.userAgent,
          last_seen_at: session.lastSeenAt,
          expires_at: session.expiresAt,
          revoked_at: session.revokedAt,
          second_step: session.secondStep ? 1 : 0,
          version: 1,
        },
      ]);
      return true;
    });
  }
}

class FlowMovedError extends Error {}

interface TwoStepRow extends Record<string, unknown> {
  status: string;
  mfa_secret: string | null;
  mfa_last_step: number | string | null;
  recovery_code_hashes: unknown;
}

/** What a code comes to, and what is written on the person's row for it. */
type Weighed = SecondFactorOutcome & { readonly write?: Readonly<Record<string, Valued>> };

function authenticatorCode(row: TwoStepRow, code: string, at: Date): Weighed {
  const before = wrongCodesOf(row);
  // Before the code is looked at, so a right one and a wrong one are answered alike.
  const until = codesPausedUntil(before, at);
  if (until) return { outcome: 'paused', until };

  const step = row.mfa_secret ? totpStepOf(row.mfa_secret, code, at.getTime()) : null;
  const used = step !== null && row.mfa_last_step !== null && step <= Number(row.mfa_last_step);
  if (step === null || used) {
    const wrong = afterWrongCode(before, at);
    return { outcome: used ? 'used' : 'wrong', wrongCodes: wrong.count, write: wrongCodesColumns(wrong) };
  }
  return {
    outcome: 'passed',
    recoveryCodesLeft: null,
    write: { mfa_last_step: step, ...wrongCodesColumns(afterRightCode(before, at)) },
  };
}

function recoveryCode(row: TwoStepRow, code: string): Weighed {
  const { redeemed, remaining } = redeemRecoveryCode(code, parseJsonArray(row.recovery_code_hashes));
  if (!redeemed) return { outcome: 'wrong', wrongCodes: null };
  return {
    outcome: 'passed',
    recoveryCodesLeft: remaining.length,
    write: { recovery_code_hashes: JSON.stringify(remaining) },
  };
}
