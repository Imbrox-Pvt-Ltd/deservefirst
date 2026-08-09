/**
 * Auth · infrastructure/organization.repository.ts
 * The organisation as its own settings screen reads it.
 *
 * `organizationPaths` has contracted `/organization/{id}/settings/...` since the
 * reference map was written and nothing served any of it, so the scope the
 * reference calls first-class — above the store, owning users, entities and the
 * store list — had no screen at all.
 *
 * Organisation-scoped rather than store-scoped: these tables have no `store_id`
 * and the caller's membership is proved before this runs, which is why the
 * queries filter on the organisation id instead.
 * Layer: infrastructure.
 */

import { Binder } from '../../core/database/bind';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';

interface Row extends Record<string, unknown> {}

export interface OrganizationBusinessEntity {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly companyType: string | null;
  readonly archivedAt: string | null;
}

export interface OrganizationStore {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  readonly type: string | null;
  readonly status: string | null;
  readonly businessEntityId: string | null;
}

export interface OrganizationProfile {
  readonly id: string;
  readonly name: string;
  readonly entities: readonly OrganizationBusinessEntity[];
  readonly stores: readonly OrganizationStore[];
  readonly memberCount: number;
}

export class SqlOrganizationRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private text(value: unknown): string | null {
    return value === null || value === undefined || String(value).trim() === ''
      ? null
      : String(value);
  }

  async profile(organizationId: string): Promise<OrganizationProfile | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('name')} FROM ${this.q('organizations')}
        WHERE ${this.q('id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    const organization = rows[0];
    if (!organization) return null;

    const [entities, stores, memberCount] = await Promise.all([
      this.entities(organizationId),
      this.stores(organizationId),
      this.memberCount(organizationId),
    ]);

    return {
      id: String(organization.id),
      name: String(organization.name ?? ''),
      entities,
      stores,
      memberCount,
    };
  }

  /**
   * The legal entities the organisation trades as.
   *
   * `tax_registration_id` is deliberately not selected. The screen shows which
   * entities exist and where they are registered; the registration number is a
   * value nobody reads off a settings page and every export it lands in is one
   * more place it can leak.
   */
  private async entities(organizationId: string): Promise<readonly OrganizationBusinessEntity[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('name')}, ${this.q('country_code')},
            ${this.q('company_type')}, ${this.q('archived_at')}
        FROM ${this.q('business_entities')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('name')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);

    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      countryCode: String(row.country_code ?? ''),
      companyType: this.text(row.company_type),
      archivedAt: row.archived_at ? new Date(String(row.archived_at)).toISOString() : null,
    }));
  }

  private async stores(organizationId: string): Promise<readonly OrganizationStore[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('handle')}, ${this.q('name')}, ${this.q('type')},
            ${this.q('status')}, ${this.q('business_entity_id')}
        FROM ${this.q('stores')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('name')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);

    return rows.map((row) => ({
      id: String(row.id),
      handle: String(row.handle ?? ''),
      name: String(row.name ?? ''),
      type: this.text(row.type),
      status: this.text(row.status),
      businessEntityId: this.text(row.business_entity_id),
    }));
  }

  /**
   * How many people hold a seat here.
   *
   * A count rather than the list: who they are is the Users screen's question,
   * and answering it here would be a second place that has to agree about it.
   */
  private async memberCount(organizationId: string): Promise<number> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT COUNT(DISTINCT ${this.q('user_id')}) AS total
        FROM ${this.q('memberships')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<{ total: number | string }>(
      statement.sql,
      statement.parameters,
    );
    return Number(rows[0]?.total ?? 0);
  }
}
