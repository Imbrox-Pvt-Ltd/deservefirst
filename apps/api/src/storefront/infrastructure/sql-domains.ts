/**
 * Storefront · infrastructure/sql-domains.ts
 * Connected hostnames, in the database.
 *
 * Ordinary store-scoped persistence with one deliberate exception, and the
 * exception is the point of the file: `findAnyStoreClaiming` deliberately reads
 * ACROSS stores. Every other query here is scoped by `store_id` because a query
 * that is not is one that can return another tenant's rows — but "has anyone
 * else already proved they own this name" cannot be answered inside one store,
 * and refusing to ask it is how two merchants end up with the same domain.
 *
 * That query is therefore narrow on purpose: it selects the store id and the
 * status and nothing else, so the widest-scoped read in the storefront cannot
 * become a way to enumerate other stores' data.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { Query, caseWhen, col, compare } from '../../core/query';
import { platformContext, requireStoreContext, withRequestContext } from '../../core/tenant-context';
import type { DomainRepository } from '../application/domain-service';
import type { DomainStatus, StoreDomain } from '../domain';

type Row = Record<string, unknown>;

export class SqlDomainRepository implements DomainRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly newId: () => string = () => `dom_${Date.now()}`,
    private readonly now: () => Date = () => new Date(),
    /**
     * `store_domains` is declared store-scoped: the tenant reaches the WHERE of
     * every statement here and the VALUES of the insert, which used to be a
     * hand-written column.
     *
     * `findAnyStoreClaiming` is the one read that must NOT be scoped, and it
     * says so with `scope: 'none'` inside a platform context rather than by
     * being left off this list. That distinction is B31-002's whole lesson.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['store_domains'],
    }),
  ) {}

  private domains() {
    requireStoreContext('storefront.domains');
    return this.query.table<Row>('store_domains');
  }

  private toRecord(row: Row): StoreDomain {
    return {
      id: String(row.id),
      host: String(row.host),
      role: (String(row.role ?? 'alias') === 'primary' ? 'primary' : 'alias'),
      status: String(row.status ?? 'pending') as DomainStatus,
      verificationToken: String(row.verification_token),
      verifiedAt: row.verified_at ? new Date(row.verified_at as string) : null,
    };
  }

  private static readonly COLUMNS = [
    'id',
    'host',
    'role',
    'status',
    'verification_token',
    'verified_at',
  ] as const;

  async all(): Promise<readonly StoreDomain[]> {
    const rows = await this.domains()
      .select(...SqlDomainRepository.COLUMNS)
      .whereNull('deleted_at')
      .orderBy('role', 'ASC')
      .orderBy('host', 'ASC')
      .get();
    return rows.map((row) => this.toRecord(row));
  }

  async byId(id: string): Promise<StoreDomain | null> {
    const row = await this.domains()
      .select(...SqlDomainRepository.COLUMNS)
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? this.toRecord(row) : null;
  }

  /**
   * The one cross-store read, kept as narrow as the question.
   *
   * Two columns and no more. A merchant asking "can I have this domain" gets an
   * answer about their own request; they do not get to learn whose it is, which
   * would make this endpoint a way to ask which competitors are on the platform.
   *
   * Verified claims sort first so a single verified owner always wins over any
   * number of pending claims on the same name.
   */
  async findAnyStoreClaiming(
    host: string,
  ): Promise<{ storeId: string; status: DomainStatus } | null> {
    /**
     * Run in a PLATFORM context, which is the sanctioned way to cross stores.
     *
     * The query guard refused this — correctly — because it reads a
     * store-scoped table without a store predicate. That is not a rule to work
     * around: it is the reason two tenants' rows cannot be confused. But "has
     * anyone else already proved they own this hostname" genuinely spans every
     * store, and asking it inside one store's scope answers a different
     * question.
     *
     * So it takes the escape hatch the guard itself defines (§14.2) rather than
     * an exemption, which keeps the crossing visible and deliberate. Paired
     * with the two-column projection above, the widest read in the storefront
     * returns a store id and a status and nothing that could describe anyone's
     * business.
     */
    const row = await withRequestContext(platformContext(), () =>
      this.query
        .table<Row>('store_domains', { scope: 'none' })
        .select('store_id', 'status')
        .where('host', host)
        .whereNull('deleted_at')
        .orderByExpression(
          caseWhen([{ when: compare(col('status'), '=', 'verified'), then: 0 }], 1),
          'ASC',
        )
        .first(),
    );

    if (!row) return null;

    return { storeId: String(row.store_id), status: String(row.status ?? 'pending') as DomainStatus };
  }

  async create(input: {
    readonly host: string;
    readonly role: 'primary' | 'alias';
    readonly verificationToken: string;
  }): Promise<StoreDomain> {
    const id = this.newId();
    const at = this.now();

    await this.domains().insert([
      {
        id,
        host: input.host,
        role: input.role,
        // Never anything else — see the return value below.
        status: 'pending',
        verification_token: input.verificationToken,
        reaches_us: false,
        created_at: at,
        updated_at: at,
      },
    ]);

    return {
      id,
      host: input.host,
      role: input.role,
      // Never anything else. A row is a claim, and a claim serves nothing.
      status: 'pending',
      verificationToken: input.verificationToken,
      verifiedAt: null,
    };
  }

  async recordCheck(
    id: string,
    result: { readonly status: DomainStatus; readonly reachesUs: boolean; readonly verifiedAt: Date | null },
  ): Promise<void> {
    const at = this.now();
    await this.domains()
      .where('id', id)
      .whereNull('deleted_at')
      .update({
        status: result.status,
        reaches_us: result.reachesUs,
        verified_at: result.verifiedAt,
        last_checked_at: at,
        updated_at: at,
      });
  }

  /**
   * Every role change in ONE statement.
   *
   * The same reasoning as a theme's role change: two statements leave a window
   * where a store has two primary domains or none, and the second is the one
   * where every page redirects to a hostname that is no longer canonical. A
   * `CASE` over an `IN` list applies wholly or not at all.
   */
  async applyRoles(
    changes: readonly { readonly id: string; readonly role: 'primary' | 'alias' }[],
  ): Promise<void> {
    if (changes.length === 0) return;

    /**
     * One `CASE` per change, as an expression rather than assembled text.
     *
     * The comment this replaces was about appending to a single binder so each
     * placeholder consumed the value added beside it — a discipline needed
     * because reusing a placeholder index reads correctly on Postgres and
     * silently shifts every parameter on MySQL. The adapter compiles the whole
     * `CASE` in one pass over one binder, so the discipline is now structural.
     */
    await this.domains()
      .whereIn(
        'id',
        changes.map((change) => change.id),
      )
      .whereNull('deleted_at')
      .update({
        role: caseWhen(
          changes.map((change) => ({
            when: compare(col('id'), '=', change.id),
            then: change.role,
          })),
          col('role'),
        ),
        updated_at: this.now(),
      });
  }

  /**
   * Soft-deleted, like everything else here.
   *
   * It also matters for `findAnyStoreClaiming`: a hard delete would leave no
   * trace that a domain was ever connected, and the audit trail for "who had
   * this hostname and when" is exactly what a dispute over one needs.
   */
  async remove(id: string): Promise<void> {
    const at = this.now();
    await this.domains().where('id', id).update({ deleted_at: at, updated_at: at });
  }
}
