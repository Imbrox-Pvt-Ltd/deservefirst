/**
 * Auth · infrastructure/platform-tenancy.repository.ts
 * Every store and every person, read across tenants for an operator.
 *
 * Scope: platform. Each statement says `scope: 'none'` because the question is
 * "all of them"; the service runs these in a platform context, which is what
 * the tenant guard requires before it lets one through.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { decodeCursor, encodeCursor, serializeSortValue } from '../../core/list-engine/cursor';
import {
  and, as, col, compare, contains, escapeLikeTerm, or, type Condition, type Query, type TableQuery,
} from '../../core/query';
import type {
  OperatorAction,
  PlatformListRequest,
  PlatformPage,
  PlatformStoreRecord,
  PlatformStoreRow,
  PlatformTenancyRepository,
  PlatformUserRow,
  StatusChange,
} from '../application/platform-tenancy-service';
import { USER_MANAGEMENT_PERMISSION, type StoreStatus, type UserStatus } from '../domain/platform-tenancy';
import { endSessionsOf } from './end-sessions';

type Row = Record<string, unknown>;

const text = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);

const personName = (row: Row): string =>
  [row.first_name, row.last_name].filter(Boolean).map(String).join(' ');

const permissionsOf = (value: unknown): readonly string[] => {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  return Array.isArray(parsed) ? parsed.map(String) : [];
};

/** The columns each list may be ordered by. A name outside this is refused earlier. */
const STORE_SORT: Readonly<Record<string, string>> = { createdAt: 'created_at', name: 'name' };
const USER_SORT: Readonly<Record<string, string>> = { createdAt: 'created_at', email: 'email' };

export class SqlPlatformTenancyRepository implements PlatformTenancyRepository {
  constructor(private readonly query: Query) {}

  private from(table: string, alias?: string, query: Query = this.query): TableQuery<Row> {
    return query.table<Row>(table, { scope: 'none', ...(alias ? { alias } : {}) });
  }

  // --- lists ----------------------------------------------------------------

  /** One keyset page, either direction. Reads one extra row to know if more exist. */
  private async page<TStatus extends string>(
    statement: TableQuery<Row>,
    alias: string,
    column: string,
    request: PlatformListRequest<TStatus>,
  ): Promise<PlatformPage<Row>> {
    const backwards = request.after === null && request.before !== null;
    const ascending = (request.sort.direction === 'asc') !== backwards;
    const raw = request.after ?? request.before;
    const decoded = raw ? decodeCursor(raw) : null;
    const isDate = column === 'created_at';
    const value = decoded?.sortValue && (isDate ? new Date(decoded.sortValue) : decoded.sortValue);
    // A cursor made for another ordering is a stale link: start from the top.
    const position =
      decoded && value && !(value instanceof Date && Number.isNaN(value.getTime()))
        ? { value, id: decoded.id }
        : null;

    // Before the position narrows it: the total is of the list, not of what is left.
    const totalCount = await statement.count();
    if (position) {
      const beyond = ascending ? '>' : '<';
      statement.whereCondition(
        or(
          compare(col(`${alias}.${column}`), beyond, position.value),
          and(
            compare(col(`${alias}.${column}`), '=', position.value),
            compare(col(`${alias}.id`), beyond, position.id),
          ),
        ),
      );
    }

    const direction = ascending ? 'ASC' : 'DESC';
    const found = await statement
      .orderBy(`${alias}.${column}`, direction)
      .orderBy(`${alias}.id`, direction)
      .limit(request.limit + 1)
      .get();

    const more = found.length > request.limit;
    const nodes = found.slice(0, request.limit);
    if (backwards) nodes.reverse();

    const cursor = (row: Row | undefined): string | null =>
      row ? encodeCursor({ sortValue: serializeSortValue(row[column]), id: String(row.id) }) : null;

    return {
      nodes,
      totalCount,
      pageInfo: {
        hasNextPage: backwards ? position !== null : more,
        hasPreviousPage: backwards ? more : position !== null,
        startCursor: cursor(nodes[0]),
        endCursor: cursor(nodes[nodes.length - 1]),
      },
    };
  }

  private matching(term: string, columns: readonly string[], idColumn: string): Condition | null {
    if (term === '') return null;
    const literal = escapeLikeTerm(term);
    return or(
      ...columns.map((column) => contains(column, literal)),
      compare(col(idColumn), '=', term),
    );
  }

  async listStores(request: PlatformListRequest<StoreStatus>): Promise<PlatformPage<PlatformStoreRow>> {
    const statement = this.stores();
    if (request.status) statement.where('s.status', request.status);
    const search = this.matching(request.text, ['s.name', 's.handle', 'o.name'], 's.id');
    if (search) statement.whereCondition(search);

    const page = await this.page(statement, 's', STORE_SORT[request.sort.field] ?? 'created_at', request);
    return { ...page, nodes: page.nodes.map(toStoreRow) };
  }

  private stores(): TableQuery<Row> {
    return this.from('stores', 's')
      .select(
        as(col('s.id'), 'id'),
        as(col('s.name'), 'name'),
        as(col('s.handle'), 'handle'),
        as(col('s.type'), 'type'),
        as(col('s.status'), 'status'),
        as(col('s.created_at'), 'created_at'),
        as(col('s.organization_id'), 'organization_id'),
        as(col('o.name'), 'organization_name'),
      )
      .leftJoin('organizations', compare(col('o.id'), '=', col('s.organization_id')), 'o')
      .whereNull('s.deleted_at');
  }

  async listUsers(request: PlatformListRequest<UserStatus>): Promise<PlatformPage<PlatformUserRow>> {
    const statement = this.from('users', 'u')
      .select(
        // Named one by one: this table also holds password hashes and secrets.
        as(col('u.id'), 'id'),
        as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
        as(col('u.status'), 'status'),
        as(col('u.created_at'), 'created_at'),
      )
      .whereNull('u.deleted_at');
    if (request.status) statement.where('u.status', request.status);
    const search = this.matching(request.text, ['u.email', 'u.first_name', 'u.last_name'], 'u.id');
    if (search) statement.whereCondition(search);

    const page = await this.page(statement, 'u', USER_SORT[request.sort.field] ?? 'created_at', request);
    const ids = page.nodes.map((row) => String(row.id));
    if (ids.length === 0) return { ...page, nodes: [] };

    const [memberships, operators, reasons] = await Promise.all([
      this.from('memberships', 'm')
        .select(
          as(col('m.user_id'), 'user_id'),
          as(col('m.status'), 'status'),
          as(col('s.id'), 'store_id'),
          as(col('s.name'), 'store_name'),
          as(col('s.handle'), 'store_handle'),
        )
        .join('stores', compare(col('s.id'), '=', col('m.store_id')), 's')
        .whereIn('m.user_id', ids)
        .whereNull('m.deleted_at')
        .whereNull('s.deleted_at')
        .orderBy('s.name')
        .get(),
      this.operatorGrants(ids),
      this.from('operator_actions')
        .select('subject_id', 'reason')
        .where('subject_type', 'user')
        .where('action', 'user.suspended')
        .whereIn('subject_id', ids)
        .orderBy('created_at', 'DESC')
        .get(),
    ]);

    return {
      ...page,
      nodes: page.nodes.map((row) => ({
        id: String(row.id),
        email: String(row.email),
        name: personName(row),
        status: String(row.status ?? 'active') as UserStatus,
        isOperator: operators.some((grant) => grant.userId === row.id),
        suspendedReason:
          row.status === 'suspended'
            ? text(reasons.find((entry) => entry.subject_id === row.id)?.reason)
            : null,
        createdAt: new Date(row.created_at as Date),
        memberships: memberships
          .filter((entry) => entry.user_id === row.id)
          .map((entry) => ({
            storeId: String(entry.store_id),
            storeName: String(entry.store_name),
            storeHandle: String(entry.store_handle),
            status: String(entry.status ?? 'active'),
          })),
      })),
    };
  }

  // --- one store ------------------------------------------------------------

  async findStore(id: string): Promise<PlatformStoreRecord | null> {
    const row = await this.stores().where('s.id', id).first();
    if (!row) return null;

    const [owner, domains, storeDecisions] = await Promise.all([
      this.ownerOf(id),
      this.from('store_domains')
        .select('host', 'role', 'status')
        .where('store_id', id)
        .whereNull('deleted_at')
        .orderBy('role', 'DESC')
        .orderBy('host')
        .get(),
      this.from('store_module_states')
        .select('module_id')
        .where('store_id', id)
        .whereNull('deleted_at')
        .get(),
    ]);

    return {
      ...toStoreRow(row),
      type: String(row.type ?? 'live'),
      organizationId: String(row.organization_id),
      owner,
      domains: domains.map((entry) => ({
        host: String(entry.host),
        role: String(entry.role ?? 'alias'),
        status: String(entry.status ?? 'pending'),
      })),
      organizationRules: await this.rulesOf(String(row.organization_id)),
      storeDecisions: new Set(storeDecisions.map((entry) => String(entry.module_id))),
    };
  }

  /** Whether its organization has a security rule switched on, which an operator can lift. */
  private async rulesOf(organizationId: string): Promise<boolean> {
    const [required, policies] = await Promise.all([
      this.from('organizations').where('id', organizationId).where('require_secure_sign_in', 1).count(),
      this.from('network_policies').where('organization_id', organizationId).where('enabled', 1).count(),
    ]);
    return required + policies > 0;
  }

  /**
   * The store keeps no owner column. Whoever holds it without having been
   * invited is the person it was created for, and the earliest wins. When that
   * person has left, or came back by invitation, whoever holds the built-in
   * role over the whole organisation answers for it.
   */
  private async ownerOf(storeId: string): Promise<PlatformStoreRecord['owner']> {
    const seats = () =>
      this.from('memberships', 'm')
      .select(
        as(col('u.id'), 'id'),
        as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      .where('m.store_id', storeId)
      .where('m.status', 'active')
      .whereNull('m.deleted_at')
      .whereNull('u.deleted_at')
      .orderBy('m.created_at')
      .orderBy('m.id');
    const row =
      (await seats().whereNull('m.invited_by').first()) ??
      (await seats()
        .join(
          'role_assignments',
          and(
            compare(col('ra.user_id'), '=', col('m.user_id')),
            compare(col('ra.organization_id'), '=', col('m.organization_id')),
          ),
          'ra',
        )
        .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
        .whereNull('ra.store_id')
        .where('r.system', 1)
        .where('r.category', 'organization')
        .whereNull('r.deleted_at')
        .first());
    return row ? { id: String(row.id), email: String(row.email), name: personName(row) } : null;
  }

  async storeStatus(id: string): Promise<StoreStatus | null> {
    const row = await this.from('stores').select('status').where('id', id).whereNull('deleted_at').first();
    return row ? (String(row.status ?? 'active') as StoreStatus) : null;
  }

  async storeHandle(id: string): Promise<string | null> {
    const row = await this.from('stores').select('handle').where('id', id).first();
    return row ? String(row.handle) : null;
  }

  async userStatus(id: string): Promise<UserStatus | null> {
    const row = await this.from('users').select('status').where('id', id).whereNull('deleted_at').first();
    return row ? (String(row.status ?? 'active') as UserStatus) : null;
  }

  async history(subjectType: 'store' | 'user', subjectId: string): Promise<readonly OperatorAction[]> {
    const rows = await this.from('operator_actions', 'a')
      .select(
        as(col('a.id'), 'id'),
        as(col('a.action'), 'action'),
        as(col('a.actor_id'), 'actor_id'),
        as(col('a.reason'), 'reason'),
        as(col('a.created_at'), 'created_at'),
        as(col('u.email'), 'actor_email'),
      )
      .leftJoin('users', compare(col('u.id'), '=', col('a.actor_id')), 'u')
      .where('a.subject_type', subjectType)
      .where('a.subject_id', subjectId)
      .orderBy('a.created_at', 'DESC')
      .orderBy('a.id', 'DESC')
      .limit(50)
      .get();
    return rows.map((row) => ({
      id: String(row.id),
      action: String(row.action),
      actorId: String(row.actor_id),
      actorLabel: text(row.actor_email) ?? String(row.actor_id),
      reason: String(row.reason),
      at: new Date(row.created_at as Date),
    }));
  }

  // --- decisions ------------------------------------------------------------

  changeStoreStatus(change: StatusChange<StoreStatus>): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      if (!(await this.moveStatus(tx, 'stores', change))) return false;
      await this.record(tx, 'store', change);
      return true;
    });
  }

  async changeUserStatus(
    change: StatusChange<UserStatus>,
    allow: (facts: { targetIsOperator: boolean; othersWhoCanManageUsers: number }) => void,
  ): Promise<{ sessionsRevoked: number } | null> {
    const roles = await this.from('roles').select('id').where('category', 'platform').get();

    return this.query.transaction(async (tx) => {
      /**
       * Take the operator roles' row locks before reading who holds them.
       *
       * Two operators suspending each other would otherwise each count the
       * other as the one who remains, and leave nobody. This write changes
       * nothing; it makes the second wait and then read what the first did.
       */
      if (roles.length > 0) {
        await this.from('roles', undefined, tx)
          .whereIn('id', roles.map((role) => String(role.id)))
          .update({ category: 'platform' });
      }

      /**
       * Every write comes before the read that may refuse them all.
       *
       * The first read fixes what this transaction can see, and MariaDB then
       * rejects a write to any row changed since. Revoking walks the whole
       * sessions table, so with the read first, one stranger's click was enough
       * to fail the suspension. A refusal throws, and the writes roll back.
       */
      if (!(await this.moveStatus(tx, 'users', change))) return null;
      await this.record(tx, 'user', change);
      const sessionsRevoked =
        change.to === 'active'
          ? 0
          : await endSessionsOf(tx, change.id, change.at);

      const grants = await this.operatorGrants(null, tx);
      allow({
        targetIsOperator: grants.some((grant) => grant.userId === change.id),
        othersWhoCanManageUsers: new Set(
          grants
            .filter((grant) => grant.active && grant.userId !== change.id)
            .filter((grant) => grant.permissions.includes(USER_MANAGEMENT_PERMISSION))
            .map((grant) => grant.userId),
        ).size,
      });
      return { sessionsRevoked };
    });
  }

  private async operatorGrants(
    userIds: readonly string[] | null,
    query: Query = this.query,
  ): Promise<readonly { userId: string; active: boolean; permissions: readonly string[] }[]> {
    const statement = this.from('role_assignments', 'ra', query)
      .select(
        as(col('ra.user_id'), 'user_id'),
        as(col('u.status'), 'status'),
        as(col('r.permissions'), 'permissions'),
      )
      .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .join('users', compare(col('u.id'), '=', col('ra.user_id')), 'u')
      .where('r.category', 'platform')
      .whereNull('r.deleted_at')
      .whereNull('u.deleted_at');
    if (userIds) statement.whereIn('ra.user_id', userIds);
    return (await statement.get())
      .map((row) => ({
        userId: String(row.user_id),
        active: row.status === 'active',
        permissions: permissionsOf(row.permissions),
      }))
      // An empty platform role grants nothing; the session agrees it is no operator.
      .filter((grant) => grant.permissions.length > 0);
  }

  /** Conditional on the status the operator was looking at, so one of two wins. */
  private async moveStatus(
    tx: Query,
    table: 'stores' | 'users',
    change: StatusChange<string>,
  ): Promise<boolean> {
    const moved = await this.from(table, undefined, tx)
      .where('id', change.id)
      .where('status', change.from)
      .whereNull('deleted_at')
      .update({ status: change.to, updated_at: change.at });
    return moved > 0;
  }

  /** Something an operator did on a store's record that leaves its status as it is. */
  async recordStoreAction(
    tx: Query,
    entry: { storeId: string; actorId: string; action: string; reason: string; at: Date },
  ): Promise<void> {
    await this.from('operator_actions', undefined, tx).insert([
      {
        id: randomUUID(), actor_id: entry.actorId, action: entry.action, subject_type: 'store',
        subject_id: entry.storeId, reason: entry.reason, created_at: entry.at, version: 1,
      },
    ]);
  }

  private async record(tx: Query, subjectType: 'store' | 'user', change: StatusChange<string>): Promise<void> {
    await this.from('operator_actions', undefined, tx).insert([
      {
        id: randomUUID(),
        actor_id: change.actorId,
        action: change.action,
        subject_type: subjectType,
        subject_id: change.id,
        reason: change.reason,
        from_status: change.from,
        to_status: change.to,
        created_at: change.at,
        version: 1,
      },
    ]);
  }
}

function toStoreRow(row: Row): PlatformStoreRow {
  return {
    id: String(row.id),
    name: String(row.name),
    handle: String(row.handle ?? ''),
    organizationName: text(row.organization_name),
    status: String(row.status ?? 'active') as StoreStatus,
    createdAt: new Date(row.created_at as Date),
  };
}
