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

import { Binder, writerFor } from '../../core/database/bind';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';

interface Row extends Record<string, unknown> {}

export interface OrganizationBusinessEntity {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly companyType: string | null;
  /** Whether a registration number is stored — never the number itself. */
  readonly hasTaxRegistrationId: boolean;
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

export interface OrganizationMember {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: string;
  /** Roles held anywhere in this organisation, store-level ones included. */
  readonly roles: readonly string[];
  readonly storeCount: number;
}

export interface OrganizationProfile {
  readonly id: string;
  readonly name: string;
  readonly version: number;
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
    const sql = `SELECT ${this.q('id')}, ${this.q('name')}, ${this.q('version')}
        FROM ${this.q('organizations')}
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
      version: Number(organization.version ?? 1),
      entities,
      stores,
      memberCount,
    };
  }

  /**
   * The legal entities the organisation trades as.
   *
   * The registration NUMBER is deliberately not selected — nobody reads one off
   * a settings page, and every export it lands in is one more place it can
   * leak. Whether one is on file is selected, because the form collects it: a
   * merchant who typed a tax id and saw no trace of it afterwards had no way to
   * tell whether it had been stored, which is its own kind of dishonest screen.
   */
  private async entities(organizationId: string): Promise<readonly OrganizationBusinessEntity[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('name')}, ${this.q('country_code')},
            ${this.q('company_type')}, ${this.q('archived_at')},
            CASE WHEN ${this.q('tax_registration_id')} IS NULL
                   OR ${this.q('tax_registration_id')} = '' THEN 0 ELSE 1 END AS ${this.q('has_tax_id')}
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
      hasTaxRegistrationId: Number(row.has_tax_id ?? 0) === 1,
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
   * Renames the organisation.
   *
   * Optimistic like every other write on the platform: the caller says which
   * version it read, and a rename that lost a race is refused rather than
   * quietly overwriting the other one. Returns false when nothing matched, so
   * the caller can tell "gone" from "changed underneath you".
   */
  async rename(organizationId: string, name: string, expectedVersion: number): Promise<boolean> {
    const writer = writerFor(this.executor, 'renaming an organisation');
    const bind = new Binder(this.dialect);

    const sql = `UPDATE ${this.q('organizations')}
        SET ${this.q('name')} = ${bind.add(name)},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
        WHERE ${this.q('id')} = ${bind.add(organizationId)}
          AND ${this.q('version')} = ${bind.add(expectedVersion)}
          AND ${this.q('deleted_at')} IS NULL`;

    const statement = bind.finish(sql);
    // `execute` answers `{ affectedRows }`, not a number — coercing the object
    // gave NaN, so a rename that worked reported a version conflict.
    const { affectedRows } = await writer.execute(statement.sql, statement.parameters);
    return affectedRows > 0;
  }

  /**
   * Records a legal entity.
   *
   * Written here rather than through the identity repository's own creator
   * because that one takes a fully-formed domain object with an organisation
   * already resolved; this screen has an organisation from the session and four
   * fields from a form.
   */
  async addEntity(
    organizationId: string,
    entity: {
      id: string;
      name: string;
      countryCode: string;
      companyType: string | null;
      taxRegistrationId: string | null;
    },
  ): Promise<void> {
    const writer = writerFor(this.executor, 'adding a business entity');
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q('business_entities')}
        (${this.q('id')}, ${this.q('organization_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('name')}, ${this.q('country_code')}, ${this.q('company_type')},
         ${this.q('tax_registration_id')}, ${this.q('archived_at')})
      VALUES (${bind.add(entity.id)}, ${bind.add(organizationId)}, ${bind.add(null)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(entity.name)}, ${bind.add(entity.countryCode)},
              ${bind.add(entity.companyType)}, ${bind.add(entity.taxRegistrationId)}, ${bind.add(null)})`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /**
   * Archives or restores an entity.
   *
   * Archived rather than deleted, and the difference matters here more than
   * most: an entity that invoiced a customer last year has to keep existing for
   * that invoice to mean anything. Archiving takes it out of the list of
   * companies a new store can be assigned to and leaves the history alone.
   */
  async setEntityArchived(
    organizationId: string,
    entityId: string,
    archived: boolean,
  ): Promise<boolean> {
    const writer = writerFor(this.executor, 'archiving a business entity');
    const bind = new Binder(this.dialect);

    const sql = `UPDATE ${this.q('business_entities')}
        SET ${this.q('archived_at')} = ${archived ? 'CURRENT_TIMESTAMP(3)' : 'NULL'},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('id')} = ${bind.add(entityId)}
          AND ${this.q('deleted_at')} IS NULL`;

    const statement = bind.finish(sql);
    const { affectedRows } = await writer.execute(statement.sql, statement.parameters);
    return affectedRows > 0;
  }

  /** How many live stores trade as this entity — asked before archiving one. */
  async storesUsingEntity(organizationId: string, entityId: string): Promise<number> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT COUNT(*) AS total FROM ${this.q('stores')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('business_entity_id')} = ${bind.add(entityId)}
          AND ${this.q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<{ total: number | string }>(
      statement.sql,
      statement.parameters,
    );
    return Number(rows[0]?.total ?? 0);
  }

  /**
   * Who holds a seat in this organisation.
   *
   * Grouped per person rather than per membership: somebody with access to
   * three stores is one colleague, and a list that repeats them three times is
   * a list nobody can count. The store count is what tells two otherwise
   * identical rows apart.
   */
  async members(organizationId: string): Promise<readonly OrganizationMember[]> {
    const bind = new Binder(this.dialect);
    const organization = bind.add(organizationId);
    const forRoles = bind.add(organizationId);

    const sql = `SELECT m.${this.q('user_id')} AS ${this.q('user_id')},
            u.${this.q('email')} AS ${this.q('email')},
            u.${this.q('first_name')} AS ${this.q('first_name')},
            u.${this.q('last_name')} AS ${this.q('last_name')},
            m.${this.q('status')} AS ${this.q('status')},
            m.${this.q('store_id')} AS ${this.q('store_id')},
            r.${this.q('name')} AS ${this.q('role_name')}
        FROM ${this.q('memberships')} m
        JOIN ${this.q('users')} u ON u.${this.q('id')} = m.${this.q('user_id')}
        LEFT JOIN ${this.q('role_assignments')} ra
          ON ra.${this.q('user_id')} = m.${this.q('user_id')}
         AND ra.${this.q('organization_id')} = ${forRoles}
        LEFT JOIN ${this.q('roles')} r ON r.${this.q('id')} = ra.${this.q('role_id')}
        WHERE m.${this.q('organization_id')} = ${organization}
          AND m.${this.q('deleted_at')} IS NULL
          -- Same rule as the count: an invitation is not a seat until accepted.
          AND (m.${this.q('status')} IS NULL OR m.${this.q('status')} = ${bind.add('active')})
        ORDER BY u.${this.q('email')} ASC`;

    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);

    const byUser = new Map<string, { member: OrganizationMember; stores: Set<string>; roles: Set<string> }>();
    for (const row of rows) {
      const userId = String(row.user_id);
      const entry = byUser.get(userId);
      const role = this.text(row.role_name);
      const storeId = this.text(row.store_id);

      if (entry) {
        if (role) entry.roles.add(role);
        if (storeId) entry.stores.add(storeId);
        continue;
      }

      byUser.set(userId, {
        member: {
          userId,
          email: String(row.email ?? ''),
          // Assembled here so a person with only a first name is not "Ada undefined".
          name:
            [row.first_name, row.last_name]
              .map((part) => (part === null || part === undefined ? '' : String(part).trim()))
              .filter((part) => part !== '')
              .join(' ') || null,
          status: String(row.status ?? 'active'),
          roles: [],
          storeCount: 0,
        },
        stores: new Set(storeId ? [storeId] : []),
        roles: new Set(role ? [role] : []),
      });
    }

    return [...byUser.values()].map((entry) => ({
      ...entry.member,
      roles: [...entry.roles].sort(),
      storeCount: entry.stores.size,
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
    /**
     * Seats, not rows.
     *
     * Once invitations existed, a `pending` membership started counting as a
     * colleague — so the screen said "3 people" for an organisation two people
     * could sign into. Somebody invited is on the Invitations list until they
     * accept, and nowhere else.
     */
    const sql = `SELECT COUNT(DISTINCT ${this.q('user_id')}) AS total
        FROM ${this.q('memberships')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL
          AND (${this.q('status')} IS NULL OR ${this.q('status')} = ${bind.add('active')})`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<{ total: number | string }>(
      statement.sql,
      statement.parameters,
    );
    return Number(rows[0]?.total ?? 0);
  }
}
