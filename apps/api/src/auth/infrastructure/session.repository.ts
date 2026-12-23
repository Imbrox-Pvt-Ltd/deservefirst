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
import { add, col, compare, type Query } from '../../core/query';
import type { LoginFlowRepository, SessionRepository } from '../application';
import type { LoginFlow, Session } from '../domain';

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
    };
  }

  async create(session: Session): Promise<Session> {
    await this.sessions().insert([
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
        version: 1,
      },
    ]);
    return session;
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

  async rotate(sessionId: string, refreshTokenHash: string, expiresAt: Date): Promise<void> {
    await this.sessions().where('id', sessionId).update({
      refresh_token_hash: refreshTokenHash,
      expires_at: expiresAt,
      last_seen_at: new Date(),
    });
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

  async touch(sessionId: string, at: Date): Promise<void> {
    await this.sessions().where('id', sessionId).update({ last_seen_at: at });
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
    };
  }

  async update(flow: LoginFlow): Promise<void> {
    await this.flows().where('id', flow.rid).update({
      step: flow.step,
      email: flow.email,
      user_id: flow.userId,
      attempts: flow.attempts,
    });
  }

  async recordAttempt(rid: string): Promise<void> {
    // Incremented in the database rather than read-modify-written, so two
    // simultaneous guesses both count. Counting attempts is the whole defence;
    // losing one to a race is losing the defence.
    await this.flows()
      .where('id', rid)
      .update({ attempts: add(col('attempts'), 1) });
  }
}
